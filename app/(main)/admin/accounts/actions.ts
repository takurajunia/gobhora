"use server";

import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { admins, sessions } from "@/db/schema";
import { requireAdmin } from "@/lib/auth/session";
import { hashPassword } from "@/lib/auth/password";
import {
  AccountError,
  assertMasterRemains,
  getAdminAccount,
  isUniqueViolation,
  phoneTaken,
  readAdminForm,
  temporaryPassword,
  type AdminAccount,
} from "@/lib/accounts";

export type AccountFormState = { error: string | null };

// A temporary password, shown once to the Master Admin to send privately
export type Handoff = { name: string; phone: string; password: string };
export type PasswordState = { error: string | null; handoff: Handoff | null };

const NOT_MASTER = "Only Master Admins can manage admins";
const PHONE_TAKEN = "Another admin already uses that number";

// Server actions can be called directly, so check the login and the role every time
async function masterOrNull() {
  const admin = await requireAdmin();
  return admin.role === "master" ? admin : null;
}

async function loadTarget(adminId: unknown): Promise<AdminAccount | null> {
  if (typeof adminId !== "number" || !Number.isInteger(adminId) || adminId < 1)
    return null;
  return getAdminAccount(adminId);
}

export async function createAdmin(
  _prev: PasswordState,
  formData: FormData,
): Promise<PasswordState> {
  if (!(await masterOrNull())) return { error: NOT_MASTER, handoff: null };

  const read = await readAdminForm(formData);
  if ("error" in read) return { error: read.error, handoff: null };
  if (await phoneTaken(read.fields.phone))
    return { error: PHONE_TAKEN, handoff: null };

  const password = temporaryPassword();
  try {
    await db.insert(admins).values({
      ...read.fields,
      passwordHash: await hashPassword(password),
      mustChangePassword: true,
    });
  } catch (error) {
    if (isUniqueViolation(error)) return { error: PHONE_TAKEN, handoff: null };
    throw error;
  }
  return {
    error: null,
    handoff: { name: read.fields.name, phone: read.fields.phone, password },
  };
}

export async function updateAdmin(
  _prev: AccountFormState,
  formData: FormData,
): Promise<AccountFormState> {
  const me = await masterOrNull();
  if (!me) return { error: NOT_MASTER };
  const target = await loadTarget(Number(formData.get("admin")));
  if (!target) return { error: "That admin no longer exists" };

  // Nobody can change their own role, so there's always the Master Admin doing this
  const read = await readAdminForm(formData, {
    keepRole:
      target.id === me.id
        ? { role: target.role, leagueId: target.leagueId }
        : undefined,
  });
  if ("error" in read) return { error: read.error };
  if (await phoneTaken(read.fields.phone, target.id))
    return { error: PHONE_TAKEN };

  try {
    await db.transaction(async (tx) => {
      await tx.update(admins).set(read.fields).where(eq(admins.id, target.id));
      await assertMasterRemains(tx);
    });
  } catch (error) {
    if (error instanceof AccountError) return { error: error.message };
    if (isUniqueViolation(error)) return { error: PHONE_TAKEN };
    throw error;
  }
  redirect("/admin/accounts?notice=updated");
}

// New temporary password: unlocks the account and logs them out everywhere.
// Used with useActionState, which also passes the previous state (not needed here).
export async function resetAdminPassword(
  adminId: number,
): Promise<PasswordState> {
  const me = await masterOrNull();
  if (!me) return { error: NOT_MASTER, handoff: null };
  const target = await loadTarget(adminId);
  if (!target) return { error: "That admin no longer exists", handoff: null };
  if (target.id === me.id) {
    return {
      error: "To change your own password, use Change password",
      handoff: null,
    };
  }

  const password = temporaryPassword();
  await db
    .update(admins)
    .set({
      passwordHash: await hashPassword(password),
      mustChangePassword: true,
      failedLogins: 0,
      lockedUntil: null,
    })
    .where(eq(admins.id, target.id));
  await db.delete(sessions).where(eq(sessions.adminId, target.id));

  return {
    error: null,
    handoff: { name: target.name, phone: target.phone, password },
  };
}

export async function unlockAdmin(
  adminId: number,
): Promise<AccountFormState> {
  if (!(await masterOrNull())) return { error: NOT_MASTER };
  const target = await loadTarget(adminId);
  if (!target) return { error: "That admin no longer exists" };

  await db
    .update(admins)
    .set({ failedLogins: 0, lockedUntil: null })
    .where(eq(admins.id, target.id));
  redirect("/admin/accounts?notice=unlocked");
}

// Their logins go with them; results they entered keep their scores
export async function removeAdmin(
  adminId: number,
): Promise<AccountFormState> {
  const me = await masterOrNull();
  if (!me) return { error: NOT_MASTER };
  const target = await loadTarget(adminId);
  if (!target) return { error: "That admin no longer exists" };
  if (target.id === me.id)
    return { error: "You can't remove your own account" };

  try {
    await db.transaction(async (tx) => {
      await tx.delete(admins).where(eq(admins.id, target.id));
      await assertMasterRemains(tx);
    });
  } catch (error) {
    if (error instanceof AccountError) return { error: error.message };
    throw error;
  }
  redirect("/admin/accounts?notice=removed");
}
