// Admin accounts, managed by Master Admins from the Admins pages. Never cached.
import { randomInt } from "node:crypto";
import { and, asc, eq, ne, sql } from "drizzle-orm";
import { db } from "@/db";
import { admins, leagues } from "@/db/schema";
import { normalizePhone } from "./auth/phone";

export type AdminAccount = {
  id: number;
  name: string;
  phone: string; // 2637XXXXXXXX
  role: "master" | "league";
  leagueId: number | null;
  leagueName: string | null;
  isLocked: boolean; // too many wrong passwords, still within the 15 minutes
  mustChangePassword: boolean; // hasn't replaced the temporary password yet
};

const accountFields = {
  id: admins.id,
  name: admins.name,
  phone: admins.phone,
  role: admins.role,
  leagueId: admins.leagueId,
  leagueName: leagues.name,
  // Postgres's clock decides, so pages never read the time while rendering
  isLocked: sql<boolean>`coalesce(${admins.lockedUntil} > now(), false)`,
  mustChangePassword: admins.mustChangePassword,
};

// Master Admins first, then A to Z
export async function listAdmins(): Promise<AdminAccount[]> {
  return db
    .select(accountFields)
    .from(admins)
    .leftJoin(leagues, eq(leagues.id, admins.leagueId))
    .orderBy(asc(admins.role), asc(admins.name));
}

export async function getAdminAccount(
  adminId: number,
): Promise<AdminAccount | null> {
  const [row] = await db
    .select(accountFields)
    .from(admins)
    .leftJoin(leagues, eq(leagues.id, admins.leagueId))
    .where(eq(admins.id, adminId));
  return row ?? null;
}

// Every league, not just those with a current season: an admin can be set up before it starts
export async function getAllLeagues() {
  return db
    .select({ id: leagues.id, name: leagues.name })
    .from(leagues)
    .orderBy(asc(leagues.name));
}

// No i, l, o, 0 or 1, so it's easy to read out and type. 12 characters: "k7mp-2xq9-hrta"
const ALPHABET = "abcdefghjkmnpqrstuvwxyz23456789";
export function temporaryPassword() {
  const group = () =>
    Array.from({ length: 4 }, () => ALPHABET[randomInt(ALPHABET.length)]).join("");
  return [group(), group(), group()].join("-");
}

export type AdminFields = {
  name: string;
  phone: string;
  role: "master" | "league";
  leagueId: number | null;
};

// The Add admin and Edit admin forms. keepRole: editing yourself, so role and league can't change.
export async function readAdminForm(
  formData: FormData,
  { keepRole }: { keepRole?: Pick<AdminFields, "role" | "leagueId"> } = {},
): Promise<{ error: string } | { fields: AdminFields }> {
  const name = String(formData.get("name") ?? "")
    .trim()
    .replace(/\s+/g, " ");
  if (name.length < 1 || name.length > 60)
    return { error: "Enter their name (up to 60 characters)" };

  const phone = normalizePhone(String(formData.get("phone") ?? ""));
  if (!phone)
    return { error: "Enter a Zimbabwe mobile number, like 0771 234 567" };

  if (keepRole) return { fields: { name, phone, ...keepRole } };

  const role = formData.get("role");
  if (role !== "master" && role !== "league") return { error: "Choose a role" };
  if (role === "master")
    return { fields: { name, phone, role, leagueId: null } };

  const leagueId = Number(formData.get("league"));
  const [league] =
    Number.isInteger(leagueId) && leagueId > 0
      ? await db
          .select({ id: leagues.id })
          .from(leagues)
          .where(eq(leagues.id, leagueId))
      : [];
  if (!league) return { error: "Choose the league this admin looks after" };
  return { fields: { name, phone, role, leagueId } };
}

export async function phoneTaken(phone: string, exceptAdminId?: number) {
  const [row] = await db
    .select({ id: admins.id })
    .from(admins)
    .where(
      and(
        eq(admins.phone, phone),
        exceptAdminId ? ne(admins.id, exceptAdminId) : undefined,
      ),
    );
  return Boolean(row);
}

// Two people saving the same number at the same moment: the database's unique rule catches it
export function isUniqueViolation(error: unknown) {
  const code = (e: unknown) =>
    typeof e === "object" && e !== null && "code" in e ? e.code : undefined;
  const cause =
    typeof error === "object" && error !== null && "cause" in error
      ? error.cause
      : undefined;
  return code(error) === "23505" || code(cause) === "23505";
}

// Errors meant to be shown to the Master Admin as-is
export class AccountError extends Error {}

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

// Run inside the same transaction as a demotion or removal: never leave nobody in charge
export async function assertMasterRemains(tx: Tx) {
  const [{ masters }] = await tx
    .select({ masters: sql<number>`count(*)::int` })
    .from(admins)
    .where(eq(admins.role, "master"));
  if (masters < 1)
    throw new AccountError("There must always be at least one Master Admin");
}
