// Live queries for the admin side. Never cached: admins must always see the current state.
import { and, asc, eq, inArray, lt, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { db } from "@/db";
import {
  appearances,
  cards,
  fixtures,
  goals,
  leagues,
  seasons,
  teams,
  venues,
} from "@/db/schema";
import { DEFAULT_LEAGUE } from "./config";
import type { CurrentAdmin } from "./auth/session";

export type AdminLeague = {
  leagueId: number;
  slug: string;
  name: string;
  seasonId: number;
};

// The leagues this admin may manage, each with its current season
export async function getAdminLeagues(
  admin: CurrentAdmin,
): Promise<AdminLeague[]> {
  const rows = await db
    .select({
      leagueId: leagues.id,
      slug: leagues.slug,
      name: leagues.name,
      seasonId: seasons.id,
    })
    .from(leagues)
    .innerJoin(
      seasons,
      and(eq(seasons.leagueId, leagues.id), eq(seasons.isCurrent, true)),
    )
    .orderBy(asc(leagues.name));
  return admin.role === "master"
    ? rows
    : rows.filter((l) => l.leagueId === admin.leagueId);
}

export async function canManageLeague(admin: CurrentAdmin, leagueId: number) {
  return (await getAdminLeagues(admin)).some((l) => l.leagueId === leagueId);
}

// The league from ?league=, if this admin may manage it; otherwise the default or their only league
export function pickLeague(list: AdminLeague[], requested?: string) {
  return (
    list.find((l) => l.slug === requested) ??
    list.find((l) => l.slug === DEFAULT_LEAGUE) ??
    list[0] ??
    null
  );
}

export async function getLeagueTeams(leagueId: number) {
  return db
    .select({ id: teams.id, name: teams.name })
    .from(teams)
    .where(eq(teams.leagueId, leagueId))
    .orderBy(asc(teams.name));
}

export async function getVenues() {
  return db
    .select({ id: venues.id, name: venues.name })
    .from(venues)
    .orderBy(asc(venues.name));
}

// Scheduled matches whose kick-off has passed. Postgres's clock decides,
// so pages never read the time while rendering.
export async function getDueFixtureIds(seasonId: number) {
  const rows = await db
    .select({ id: fixtures.id })
    .from(fixtures)
    .where(
      and(
        eq(fixtures.seasonId, seasonId),
        eq(fixtures.status, "scheduled"),
        lt(fixtures.kickoffAt, sql`now()`),
      ),
    );
  return new Set(rows.map((r) => r.id));
}

// Which league a fixture belongs to, to check an admin may enter its result
export async function getFixtureLeague(fixtureId: number) {
  const [row] = await db
    .select({ leagueId: leagues.id, leagueSlug: leagues.slug })
    .from(fixtures)
    .innerJoin(seasons, eq(seasons.id, fixtures.seasonId))
    .innerJoin(leagues, eq(leagues.id, seasons.leagueId))
    .where(eq(fixtures.id, fixtureId));
  return row ?? null;
}

// One fixture with its league, for the Edit fixture page and its actions
export type FixtureDetails = NonNullable<
  Awaited<ReturnType<typeof getFixtureDetails>>
>;

export async function getFixtureDetails(fixtureId: number) {
  const home = alias(teams, "home");
  const away = alias(teams, "away");
  const [row] = await db
    .select({
      id: fixtures.id,
      seasonId: fixtures.seasonId,
      leagueId: leagues.id,
      leagueSlug: leagues.slug,
      leagueName: leagues.name,
      homeTeamId: fixtures.homeTeamId,
      awayTeamId: fixtures.awayTeamId,
      homeName: home.name,
      awayName: away.name,
      kickoffAt: fixtures.kickoffAt,
      matchweek: fixtures.matchweek,
      venueId: fixtures.venueId,
      status: fixtures.status,
      homeScore: fixtures.homeScore,
      awayScore: fixtures.awayScore,
    })
    .from(fixtures)
    .innerJoin(seasons, eq(seasons.id, fixtures.seasonId))
    .innerJoin(leagues, eq(leagues.id, seasons.leagueId))
    .innerJoin(home, eq(home.id, fixtures.homeTeamId))
    .innerJoin(away, eq(away.id, fixtures.awayTeamId))
    .where(eq(fixtures.id, fixtureId));
  return row ?? null;
}

// Everything the match result form needs
export type FormPlayer = {
  id: number;
  name: string;
  nickname: string | null;
  jerseyNumber: number | null;
};

export type FormSide = {
  id: number;
  name: string;
  shortName: string | null;
  logoUrl: string | null;
  squad: FormPlayer[]; // A to Z
  lastLineup: number[]; // who played in the team's previous match, for "Same as last match"
};

export type SavedResult = {
  homeScore: number;
  awayScore: number;
  motmPlayerId: number | null;
  goals: {
    teamId: number;
    playerId: number | null;
    minute: number | null;
    isOwnGoal: boolean;
    isPenalty: boolean;
  }[];
  cards: {
    teamId: number;
    playerId: number;
    type: "yellow" | "red";
    minute: number | null;
  }[];
  appearances: number[]; // player ids
};

export type ResultFormData = {
  fixtureId: number;
  leagueId: number;
  leagueSlug: string;
  leagueName: string;
  matchweek: number | null;
  kickoffAt: Date | null;
  home: FormSide;
  away: FormSide;
  saved: SavedResult | null; // null = no result entered yet
};

export async function getResultForm(
  fixtureId: number,
): Promise<ResultFormData | null> {
  const [f] = await db
    .select({
      seasonId: fixtures.seasonId,
      matchweek: fixtures.matchweek,
      kickoffAt: fixtures.kickoffAt,
      status: fixtures.status,
      homeScore: fixtures.homeScore,
      awayScore: fixtures.awayScore,
      motmPlayerId: fixtures.motmPlayerId,
      homeTeamId: fixtures.homeTeamId,
      awayTeamId: fixtures.awayTeamId,
      leagueId: leagues.id,
      leagueSlug: leagues.slug,
      leagueName: leagues.name,
    })
    .from(fixtures)
    .innerJoin(seasons, eq(seasons.id, fixtures.seasonId))
    .innerJoin(leagues, eq(leagues.id, seasons.leagueId))
    .where(eq(fixtures.id, fixtureId));
  if (!f) return null;

  const [teamRows, squadRows, homeLast, awayLast, saved] = await Promise.all([
    db
      .select({
        id: teams.id,
        name: teams.name,
        shortName: teams.shortName,
        logoUrl: teams.logoUrl,
      })
      .from(teams)
      .where(inArray(teams.id, [f.homeTeamId, f.awayTeamId])),
    // Both current squads, plus anyone who played in this match and has since moved on.
    // Each player is listed on the side he played for here, otherwise his current team.
    db.execute<FormPlayer & { side: number }>(sql`
      select p.id, p.name, p.nickname, p.jersey_number as "jerseyNumber",
             coalesce(a.team_id, p.team_id) as side
      from players p
      left join appearances a on a.player_id = p.id and a.fixture_id = ${fixtureId}
      where (p.team_id in (${f.homeTeamId}, ${f.awayTeamId}) and p.status = 'active')
         or a.fixture_id is not null
      order by lower(p.name), p.id
    `),
    getLastLineup(fixtureId, f.homeTeamId),
    getLastLineup(fixtureId, f.awayTeamId),
    f.status === "finished" ? getSavedEvents(fixtureId) : null,
  ]);

  const side = (
    teamId: number,
    lastLineup: number[],
  ): FormSide | null => {
    const team = teamRows.find((t) => t.id === teamId);
    if (!team) return null;
    const squad = squadRows.rows
      .filter((p) => p.side === teamId)
      .map(({ id, name, nickname, jerseyNumber }) => ({
        id,
        name,
        nickname,
        jerseyNumber,
      }));
    const inSquad = new Set(squad.map((p) => p.id));
    return {
      ...team,
      squad,
      lastLineup: lastLineup.filter((id) => inSquad.has(id)),
    };
  };
  const home = side(f.homeTeamId, homeLast);
  const away = side(f.awayTeamId, awayLast);
  if (!home || !away) return null;

  return {
    fixtureId,
    leagueId: f.leagueId,
    leagueSlug: f.leagueSlug,
    leagueName: f.leagueName,
    matchweek: f.matchweek,
    kickoffAt: f.kickoffAt,
    home,
    away,
    saved:
      saved && f.homeScore !== null && f.awayScore !== null
        ? {
            homeScore: f.homeScore,
            awayScore: f.awayScore,
            motmPlayerId: f.motmPlayerId,
            ...saved,
          }
        : null,
  };
}

// The team's lineup from its last finished match before this one (empty if none was recorded)
async function getLastLineup(fixtureId: number, teamId: number) {
  const { rows } = await db.execute<{ playerId: number }>(sql`
    select a.player_id as "playerId"
    from appearances a
    where a.team_id = ${teamId} and a.fixture_id = (
      select f.id
      from fixtures f
      join fixtures cur on cur.id = ${fixtureId}
      where f.season_id = cur.season_id and f.id <> cur.id and f.status = 'finished'
        and ${teamId} in (f.home_team_id, f.away_team_id)
        and (cur.kickoff_at is null or f.kickoff_at < cur.kickoff_at)
      order by f.kickoff_at desc nulls last, f.id desc
      limit 1
    )
  `);
  return rows.map((r) => r.playerId);
}

// The goals, cards and lineup already saved for this match, to fill the form when editing
async function getSavedEvents(fixtureId: number) {
  const [goalRows, cardRows, appearanceRows] = await Promise.all([
    db
      .select({
        teamId: goals.teamId,
        playerId: goals.playerId,
        minute: goals.minute,
        isOwnGoal: goals.isOwnGoal,
        isPenalty: goals.isPenalty,
      })
      .from(goals)
      .where(eq(goals.fixtureId, fixtureId))
      .orderBy(sql`${goals.minute} nulls last`, asc(goals.id)),
    db
      .select({
        teamId: cards.teamId,
        playerId: cards.playerId,
        type: cards.type,
        minute: cards.minute,
      })
      .from(cards)
      .where(eq(cards.fixtureId, fixtureId))
      .orderBy(sql`${cards.minute} nulls last`, asc(cards.id)),
    db
      .select({ playerId: appearances.playerId })
      .from(appearances)
      .where(eq(appearances.fixtureId, fixtureId)),
  ]);
  return {
    goals: goalRows,
    cards: cardRows,
    appearances: appearanceRows.map((a) => a.playerId),
  };
}
