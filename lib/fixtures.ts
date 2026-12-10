// Checks shared by the Add fixture and Edit fixture forms
import { and, eq, gte, lt, ne, or } from "drizzle-orm";
import { db } from "@/db";
import { fixtures, teams, venues } from "@/db/schema";

export type FixtureFormState = { error: string | null };

export type FixtureFields = {
  homeTeamId: number;
  awayTeamId: number;
  kickoffAt: Date;
  matchweek: number | null;
  venueId: number | null;
};

const ZIMBABWE = "+02:00";

type Options = {
  leagueId: number;
  seasonId: number;
  editingFixtureId?: number; // so a fixture doesn't clash with itself
  lockedTeams?: { homeTeamId: number; awayTeamId: number }; // a result exists: teams can't change
};

export async function readFixtureForm(
  formData: FormData,
  { leagueId, seasonId, editingFixtureId, lockedTeams }: Options,
): Promise<{ error: string } | { fields: FixtureFields }> {
  const get = (name: string) => String(formData.get(name) ?? "").trim();

  const homeId = lockedTeams?.homeTeamId ?? Number(get("home"));
  const awayId = lockedTeams?.awayTeamId ?? Number(get("away"));
  if (!homeId || !awayId) return { error: "Choose both teams" };
  if (homeId === awayId) return { error: "A team can't play itself" };

  const date = get("date");
  const time = get("time");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\d{2}:\d{2}$/.test(time)) {
    return { error: "Choose a date and a kick-off time" };
  }
  const kickoffAt = new Date(`${date}T${time}:00${ZIMBABWE}`);
  if (Number.isNaN(kickoffAt.getTime()))
    return { error: "That date doesn't exist" };

  const matchweekText = get("matchweek");
  const matchweek = matchweekText ? Number(matchweekText) : null;
  if (
    matchweek !== null &&
    !(Number.isInteger(matchweek) && matchweek >= 1 && matchweek <= 99)
  ) {
    return { error: "Matchweek must be a number from 1 to 99" };
  }

  const venueText = get("venue");
  const venueId = venueText ? Number(venueText) : null;
  if (venueId !== null) {
    const [venue] = await db
      .select({ id: venues.id })
      .from(venues)
      .where(eq(venues.id, venueId));
    if (!venue) return { error: "That venue doesn't exist" };
  }

  const playing = await db
    .select({ id: teams.id })
    .from(teams)
    .where(
      and(
        eq(teams.leagueId, leagueId),
        or(eq(teams.id, homeId), eq(teams.id, awayId)),
      ),
    );
  if (playing.length !== 2)
    return { error: "Both teams must be in this league" };

  // A team playing twice on the same day is almost always a double entry
  const dayStart = new Date(`${date}T00:00:00${ZIMBABWE}`);
  const dayEnd = new Date(dayStart.getTime() + 24 * 60 * 60 * 1000);
  const [clash] = await db
    .select({ id: fixtures.id })
    .from(fixtures)
    .where(
      and(
        eq(fixtures.seasonId, seasonId),
        editingFixtureId ? ne(fixtures.id, editingFixtureId) : undefined,
        gte(fixtures.kickoffAt, dayStart),
        lt(fixtures.kickoffAt, dayEnd),
        or(
          eq(fixtures.homeTeamId, homeId),
          eq(fixtures.awayTeamId, homeId),
          eq(fixtures.homeTeamId, awayId),
          eq(fixtures.awayTeamId, awayId),
        ),
      ),
    );
  if (clash)
    return { error: "One of these teams already has a match that day" };

  return {
    fields: { homeTeamId: homeId, awayTeamId: awayId, kickoffAt, matchweek, venueId },
  };
}
