"use server";

import { redirect } from "next/navigation";
import { updateTag } from "next/cache";
import { db } from "@/db";
import { fixtures } from "@/db/schema";
import { requireAdmin } from "@/lib/auth/session";
import { getAdminLeagues } from "@/lib/admin";
import { seasonTag } from "@/lib/data";
import { readFixtureForm, type FixtureFormState } from "@/lib/fixtures";

export async function createFixture(
  _prev: FixtureFormState,
  formData: FormData,
): Promise<FixtureFormState> {
  // Server actions can be called directly, so check the login and the league every time
  const admin = await requireAdmin();

  const league = (await getAdminLeagues(admin)).find(
    (l) => l.slug === String(formData.get("league") ?? ""),
  );
  if (!league) return { error: "You can't add fixtures to that league" };

  const result = await readFixtureForm(formData, {
    leagueId: league.leagueId,
    seasonId: league.seasonId,
  });
  if ("error" in result) return { error: result.error };

  await db.insert(fixtures).values({
    seasonId: league.seasonId,
    ...result.fields,
  });

  // The public Fixtures and team pages show it on the next visit
  updateTag(seasonTag(league.seasonId));
  redirect(`/admin?league=${league.slug}`);
}
