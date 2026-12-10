"use server";

import { redirect } from "next/navigation";
import { updateTag } from "next/cache";
import { requireAdmin } from "@/lib/auth/session";
import { getAdminLeagues, getFixtureLeague } from "@/lib/admin";
import { seasonTag, searchTag } from "@/lib/data";
import {
  ResultError,
  saveMatchResult,
  type CardInput,
  type ResultInput,
} from "@/lib/results";

export type SaveResultState = { error: string | null };

// What the form sends. Negative player ids are players added in the form (see newPlayers).
export type ResultPayload = {
  fixtureId: number;
  homeScore: number;
  awayScore: number;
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
  appearances: { teamId: number; playerId: number }[];
  motmPlayerId: number | null;
  newPlayers: { tempId: number; teamId: number; name: string }[];
};

export async function saveResult(
  _prev: SaveResultState,
  payload: ResultPayload,
): Promise<SaveResultState> {
  // Server actions can be called directly, so check the login and the league every time
  const admin = await requireAdmin();

  const parsed = parsePayload(payload);
  if (!parsed) {
    return { error: "Something in the form didn't add up. Reload the page and try again." };
  }
  const { fixtureId, input } = parsed;

  const fixture = await getFixtureLeague(fixtureId);
  if (!fixture) return { error: "This match no longer exists" };
  const mine = await getAdminLeagues(admin);
  if (!mine.some((l) => l.leagueId === fixture.leagueId)) {
    return { error: "You can't enter results for this league" };
  }

  let saved;
  try {
    saved = await saveMatchResult(fixtureId, input, { enteredBy: admin.id });
  } catch (error) {
    if (error instanceof ResultError) return { error: error.message };
    throw error;
  }

  // Table, results, scorers, squads and player stats all carry the season tag
  updateTag(seasonTag(saved.seasonId));
  // New players need to be findable in search
  if (saved.newPlayerIds.length > 0) updateTag(searchTag(fixture.leagueId));

  redirect(`/admin?league=${fixture.leagueSlug}&saved=${fixtureId}`);
}

// Anyone can send anything to a server action, so check every field's type before using it
type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null;
const isInt = (v: unknown): v is number =>
  typeof v === "number" && Number.isInteger(v);
const isTeamId = (v: unknown): v is number => isInt(v) && v > 0;
const isPlayerId = (v: unknown): v is number => isInt(v) && v !== 0;
const isMinute = (v: unknown): v is number | null => v === null || isInt(v);

function listOf<T>(v: unknown, max: number, item: (x: Obj) => T | null) {
  if (!Array.isArray(v) || v.length > max) return null;
  const out: T[] = [];
  for (const x of v) {
    const parsed = isObj(x) ? item(x) : null;
    if (parsed === null) return null;
    out.push(parsed);
  }
  return out;
}

function parsePayload(
  p: unknown,
): { fixtureId: number; input: ResultInput } | null {
  if (!isObj(p)) return null;
  if (!isTeamId(p.fixtureId) || !isInt(p.homeScore) || !isInt(p.awayScore))
    return null;
  if (!(p.motmPlayerId === null || isPlayerId(p.motmPlayerId))) return null;

  const goals = listOf(p.goals, 60, (g) =>
    isTeamId(g.teamId) &&
    (g.playerId === null || isPlayerId(g.playerId)) &&
    isMinute(g.minute) &&
    typeof g.isOwnGoal === "boolean" &&
    typeof g.isPenalty === "boolean"
      ? {
          teamId: g.teamId,
          playerId: g.playerId,
          minute: g.minute,
          isOwnGoal: g.isOwnGoal,
          isPenalty: g.isPenalty,
        }
      : null,
  );
  const cards = listOf<CardInput>(p.cards, 60, (c) => {
    const type = c.type === "yellow" || c.type === "red" ? c.type : null;
    return isTeamId(c.teamId) &&
      isPlayerId(c.playerId) &&
      type !== null &&
      isMinute(c.minute)
      ? { teamId: c.teamId, playerId: c.playerId, type, minute: c.minute }
      : null;
  });
  const appearances = listOf(p.appearances, 100, (a) =>
    isTeamId(a.teamId) && isPlayerId(a.playerId)
      ? { teamId: a.teamId, playerId: a.playerId }
      : null,
  );
  const newPlayers = listOf(p.newPlayers, 30, (n) =>
    isInt(n.tempId) && isTeamId(n.teamId) && typeof n.name === "string"
      ? { tempId: n.tempId, teamId: n.teamId, name: n.name }
      : null,
  );
  if (!goals || !cards || !appearances || !newPlayers) return null;

  return {
    fixtureId: p.fixtureId,
    input: {
      homeScore: p.homeScore,
      awayScore: p.awayScore,
      goals,
      cards,
      appearances,
      motmPlayerId: p.motmPlayerId,
      newPlayers,
    },
  };
}
