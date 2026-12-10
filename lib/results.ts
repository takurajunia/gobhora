// The ONLY way results get into the database. The admin form and scripts both use this,
// so every result is checked the same way and stats can never be double counted.
import { and, eq, inArray, sql } from "drizzle-orm";
import { db } from "../db";
import { appearances, cards, fixtures, goals, players } from "../db/schema";

// Player ids below are real ids, or a NewPlayerInput's negative tempId
export type GoalInput = {
  teamId: number; // the team that gets the goal on the scoreboard
  playerId: number | null; // null = unknown scorer
  minute?: number | null;
  isOwnGoal?: boolean;
  isPenalty?: boolean;
};

export type CardInput = {
  teamId: number;
  playerId: number;
  type: "yellow" | "red";
  minute?: number | null;
};

export type AppearanceInput = { teamId: number; playerId: number };

// A player the admin added while entering the result ("+ Add 'Tafadzwa' to Muzo").
// Goals, cards and the lineup refer to him by tempId until he has a real id.
export type NewPlayerInput = { tempId: number; teamId: number; name: string };

export type ResultInput = {
  homeScore: number;
  awayScore: number;
  goals: GoalInput[];
  cards: CardInput[];
  appearances: AppearanceInput[];
  motmPlayerId?: number | null;
  sheetPhotoUrl?: string | null; // leave out to keep the existing photo
  newPlayers?: NewPlayerInput[];
};

export type SaveOptions = { enteredBy?: number }; // the admin saving it; scripts leave it out

// Errors meant to be shown to the admin as-is
export class ResultError extends Error {}

const validMinute = (minute: number | null | undefined) =>
  minute == null || (Number.isInteger(minute) && minute >= 1 && minute <= 130);

export async function saveMatchResult(
  fixtureId: number,
  input: ResultInput,
  options: SaveOptions = {},
) {
  return db.transaction(async (tx) => {
    const [fixture] = await tx
      .select()
      .from(fixtures)
      .where(eq(fixtures.id, fixtureId))
      .for("update");
    if (!fixture) throw new ResultError(`Fixture ${fixtureId} does not exist`);

    const { homeTeamId, awayTeamId } = fixture;
    const playingTeams = new Set([homeTeamId, awayTeamId]);
    const opponentOf = (teamId: number) =>
      teamId === homeTeamId ? awayTeamId : homeTeamId;

    // 1. Scores
    for (const score of [input.homeScore, input.awayScore]) {
      if (!Number.isInteger(score) || score < 0 || score > 30) {
        throw new ResultError("Scores must be whole numbers from 0 to 30");
      }
    }

    // 2. Players added from the form join their team first. Inside this transaction,
    //    so if anything below fails they're never created.
    const createdIds = new Map<number, number>(); // tempId -> real id
    for (const np of input.newPlayers ?? []) {
      const name = np.name.trim().replace(/\s+/g, " ");
      if (!(np.tempId < 0) || createdIds.has(np.tempId)) {
        throw new ResultError("Each new player needs his own temporary id");
      }
      if (!playingTeams.has(np.teamId)) {
        throw new ResultError(`New player "${name}" isn't on either team`);
      }
      if (name.length < 1 || name.length > 60) {
        throw new ResultError("New player names must be 1 to 60 characters");
      }
      const [clash] = await tx
        .select({ id: players.id })
        .from(players)
        .where(
          and(
            eq(players.teamId, np.teamId),
            eq(players.status, "active"),
            sql`lower(${players.name}) = lower(${name})`,
          ),
        );
      if (clash) {
        throw new ResultError(
          `"${name}" is already in that squad: choose him from the list instead`,
        );
      }
      const [created] = await tx
        .insert(players)
        .values({ teamId: np.teamId, name })
        .returning({ id: players.id });
      createdIds.set(np.tempId, created.id);
    }
    const realId = (id: number) => {
      if (id > 0) return id;
      const created = createdIds.get(id);
      if (created === undefined)
        throw new ResultError("A new player in the form has no name");
      return created;
    };
    const goalList = input.goals.map((g) => ({
      ...g,
      playerId: g.playerId === null ? null : realId(g.playerId),
    }));
    const cardList = input.cards.map((c) => ({
      ...c,
      playerId: realId(c.playerId),
    }));
    const lineupList = input.appearances.map((a) => ({
      ...a,
      playerId: realId(a.playerId),
    }));
    const motmPlayerId =
      input.motmPlayerId == null ? null : realId(input.motmPlayerId);

    // 3. Which side is every mentioned player on in THIS match?
    //    The lineup if they're in it, otherwise their current team.
    const mentioned = [
      ...goalList.map((g) => g.playerId),
      ...cardList.map((c) => c.playerId),
      ...lineupList.map((a) => a.playerId),
      motmPlayerId,
    ].filter((id): id is number => typeof id === "number");
    const playerIds = [...new Set(mentioned)];

    const found = playerIds.length
      ? await tx
          .select({ id: players.id, teamId: players.teamId })
          .from(players)
          .where(inArray(players.id, playerIds))
      : [];
    const currentTeam = new Map(found.map((p) => [p.id, p.teamId] as const));
    const missing = playerIds.find((id) => !currentTeam.has(id));
    if (missing !== undefined)
      throw new ResultError(`Player ${missing} does not exist`);

    const lineup = new Map<number, number>(); // playerId -> teamId
    for (const a of lineupList) {
      if (!playingTeams.has(a.teamId)) {
        throw new ResultError("A player in the lineup is not on either team");
      }
      lineup.set(a.playerId, a.teamId);
    }
    const sideOf = (playerId: number) =>
      lineup.get(playerId) ?? currentTeam.get(playerId) ?? null;

    // 4. Goals must add up to the score and belong to the right players
    for (const g of goalList) {
      if (!playingTeams.has(g.teamId)) {
        throw new ResultError(
          "A goal is credited to a team that isn't playing",
        );
      }
      if (g.isOwnGoal && g.isPenalty) {
        throw new ResultError("A goal can't be both an own goal and a penalty");
      }
      if (g.isOwnGoal && g.playerId === null) {
        throw new ResultError("An own goal needs the player who scored it");
      }
      if (!validMinute(g.minute)) {
        throw new ResultError("Goal minutes must be whole numbers from 1 to 130");
      }
      if (g.playerId !== null) {
        const expectedSide = g.isOwnGoal ? opponentOf(g.teamId) : g.teamId;
        if (sideOf(g.playerId) !== expectedSide) {
          throw new ResultError(
            `Player ${g.playerId} is on the wrong side for one of the goals`,
          );
        }
      }
    }
    const homeGoals = goalList.filter((g) => g.teamId === homeTeamId).length;
    const awayGoals = goalList.filter((g) => g.teamId === awayTeamId).length;
    if (homeGoals !== input.homeScore || awayGoals !== input.awayScore) {
      throw new ResultError(
        `Goals entered (${homeGoals}-${awayGoals}) don't match the score (${input.homeScore}-${input.awayScore})`,
      );
    }

    // 5. Cards
    for (const c of cardList) {
      if (!playingTeams.has(c.teamId) || sideOf(c.playerId) !== c.teamId) {
        throw new ResultError(
          `Player ${c.playerId} is on the wrong side for one of the cards`,
        );
      }
      if (!validMinute(c.minute)) {
        throw new ResultError("Card minutes must be whole numbers from 1 to 130");
      }
    }

    // 6. Anyone who scored, was booked or won Man of the Match obviously played
    for (const playerId of mentioned) {
      if (lineup.has(playerId)) continue;
      const side = sideOf(playerId);
      if (side === null || !playingTeams.has(side)) {
        throw new ResultError(
          `Player ${playerId} doesn't play for either team`,
        );
      }
      lineup.set(playerId, side);
    }

    // 7. Save: replace this match's events completely, so an edit never double counts
    const update: Partial<typeof fixtures.$inferInsert> = {
      homeScore: input.homeScore,
      awayScore: input.awayScore,
      status: "finished",
      motmPlayerId,
      resultEnteredAt: new Date(),
      resultEnteredBy: options.enteredBy ?? null,
    };
    if (input.sheetPhotoUrl !== undefined)
      update.sheetPhotoUrl = input.sheetPhotoUrl;
    await tx.update(fixtures).set(update).where(eq(fixtures.id, fixtureId));

    await tx.delete(goals).where(eq(goals.fixtureId, fixtureId));
    await tx.delete(cards).where(eq(cards.fixtureId, fixtureId));
    await tx.delete(appearances).where(eq(appearances.fixtureId, fixtureId));

    if (goalList.length > 0) {
      await tx.insert(goals).values(
        goalList.map((g) => ({
          fixtureId,
          teamId: g.teamId,
          playerId: g.playerId,
          minute: g.minute ?? null,
          isOwnGoal: g.isOwnGoal ?? false,
          isPenalty: g.isPenalty ?? false,
        })),
      );
    }
    if (cardList.length > 0) {
      await tx.insert(cards).values(
        cardList.map((c) => ({
          fixtureId,
          teamId: c.teamId,
          playerId: c.playerId,
          type: c.type,
          minute: c.minute ?? null,
        })),
      );
    }
    if (lineup.size > 0) {
      await tx
        .insert(appearances)
        .values(
          [...lineup].map(([playerId, teamId]) => ({
            fixtureId,
            playerId,
            teamId,
          })),
        );
    }

    return {
      fixtureId,
      seasonId: fixture.seasonId,
      homeTeamId,
      awayTeamId,
      newPlayerIds: [...createdIds.values()],
    };
  });
}

// Turns a result back into an unplayed fixture: the score, goals, cards, lineup and MOTM go.
// Players created while entering it stay in their squads.
export async function clearMatchResult(fixtureId: number) {
  return db.transaction(async (tx) => {
    const [fixture] = await tx
      .select({ seasonId: fixtures.seasonId, status: fixtures.status })
      .from(fixtures)
      .where(eq(fixtures.id, fixtureId))
      .for("update");
    if (!fixture) throw new ResultError("This match no longer exists");
    if (fixture.status !== "finished")
      throw new ResultError("This match has no result to clear");

    await tx.delete(goals).where(eq(goals.fixtureId, fixtureId));
    await tx.delete(cards).where(eq(cards.fixtureId, fixtureId));
    await tx.delete(appearances).where(eq(appearances.fixtureId, fixtureId));
    await tx
      .update(fixtures)
      .set({
        status: "scheduled",
        homeScore: null,
        awayScore: null,
        motmPlayerId: null,
        sheetPhotoUrl: null,
        resultEnteredAt: null,
        resultEnteredBy: null,
      })
      .where(eq(fixtures.id, fixtureId));

    return { seasonId: fixture.seasonId };
  });
}
