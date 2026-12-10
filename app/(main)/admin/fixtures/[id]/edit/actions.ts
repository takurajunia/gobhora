"use server";

import { redirect } from "next/navigation";
import { updateTag } from "next/cache";
import { and, eq, ne } from "drizzle-orm";
import { db } from "@/db";
import { fixtures } from "@/db/schema";
import { requireAdmin } from "@/lib/auth/session";
import {
  canManageLeague,
  getFixtureDetails,
  type FixtureDetails,
} from "@/lib/admin";
import { seasonTag } from "@/lib/data";
import { readFixtureForm, type FixtureFormState } from "@/lib/fixtures";

type Loaded =
  | { error: string; fixture: null }
  | { error: null; fixture: FixtureDetails };

// Server actions can be called directly, so check the login and the league every time
async function loadFixture(fixtureId: unknown): Promise<Loaded> {
  const admin = await requireAdmin();
  const fail = (error: string): Loaded => ({ error, fixture: null });
  if (
    typeof fixtureId !== "number" ||
    !Number.isInteger(fixtureId) ||
    fixtureId < 1
  ) {
    return fail("That match doesn't exist");
  }
  const fixture = await getFixtureDetails(fixtureId);
  if (!fixture) return fail("This match no longer exists");
  if (!(await canManageLeague(admin, fixture.leagueId))) {
    return fail("You can't change fixtures in this league");
  }
  return { error: null, fixture };
}

const CHANGED = "This match changed while you were editing it. Reload and try again.";

// Saving a postponed match puts it back on the fixture list
export async function updateFixture(
  _prev: FixtureFormState,
  formData: FormData,
): Promise<FixtureFormState> {
  const loaded = await loadFixture(Number(formData.get("fixture")));
  if (loaded.error !== null) return { error: loaded.error };
  const f = loaded.fixture;

  const hasResult = f.status === "finished";
  const result = await readFixtureForm(formData, {
    leagueId: f.leagueId,
    seasonId: f.seasonId,
    editingFixtureId: f.id,
    lockedTeams: hasResult
      ? { homeTeamId: f.homeTeamId, awayTeamId: f.awayTeamId }
      : undefined,
  });
  if ("error" in result) return { error: result.error };

  const [updated] = await db
    .update(fixtures)
    .set({
      ...result.fields,
      ...(f.status === "postponed" ? { status: "scheduled" as const } : {}),
    })
    // Same status as when we checked, so teams never change under a fresh result
    .where(and(eq(fixtures.id, f.id), eq(fixtures.status, f.status)))
    .returning({ id: fixtures.id });
  if (!updated) return { error: CHANGED };

  updateTag(seasonTag(f.seasonId));
  const notice = f.status === "postponed" ? "rescheduled" : "updated";
  redirect(`/admin?league=${f.leagueSlug}&notice=${notice}`);
}

export async function postponeFixture(
  fixtureId: number,
): Promise<FixtureFormState> {
  const loaded = await loadFixture(fixtureId);
  if (loaded.error !== null) return { error: loaded.error };
  const f = loaded.fixture;
  if (f.status !== "scheduled") {
    return {
      error:
        f.status === "postponed"
          ? "This match is already postponed"
          : "This match has a result, so it can't be postponed",
    };
  }

  const [updated] = await db
    .update(fixtures)
    .set({ status: "postponed" })
    .where(and(eq(fixtures.id, f.id), eq(fixtures.status, "scheduled")))
    .returning({ id: fixtures.id });
  if (!updated) return { error: CHANGED };

  updateTag(seasonTag(f.seasonId));
  redirect(`/admin?league=${f.leagueSlug}&notice=postponed`);
}

// Only matches without a result: a result has to be cleared first
export async function deleteFixture(
  fixtureId: number,
): Promise<FixtureFormState> {
  const loaded = await loadFixture(fixtureId);
  if (loaded.error !== null) return { error: loaded.error };
  const f = loaded.fixture;
  const hasResult =
    "This match has a result. Clear the result first, then delete the match.";
  if (f.status === "finished") return { error: hasResult };

  const [deleted] = await db
    .delete(fixtures)
    .where(and(eq(fixtures.id, f.id), ne(fixtures.status, "finished")))
    .returning({ id: fixtures.id });
  if (!deleted) return { error: hasResult };

  updateTag(seasonTag(f.seasonId));
  redirect(`/admin?league=${f.leagueSlug}&notice=deleted`);
}
