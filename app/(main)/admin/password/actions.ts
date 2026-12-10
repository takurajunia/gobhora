"use server";

import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { admins } from "@/db/schema";
import { hashPassword, verifyPassword } from "@/lib/auth/password";
import { destroyOtherSessions, requireAdmin } from "@/lib/auth/session";

export type ChangePasswordState = { error: string | null };

export async function changePassword(
  _prev: ChangePasswordState,
  formData: FormData,
): Promise<ChangePasswordState> {
  // The one admin action allowed while still on a temporary password
  const admin = await requireAdmin({ allowTemporaryPassword: true });
  const current = String(formData.get("current") ?? "");
  const next = String(formData.get("next") ?? "");
  const repeat = String(formData.get("repeat") ?? "");

  if (next.length < 8)
    return { error: "Your new password needs at least 8 characters" };
  if (next.length > 128) return { error: "That password is too long" };
  if (next !== repeat)
    return { error: "The two new passwords don't match" };
  if (next === current)
    return { error: "Choose a different password from the one you have now" };

  const [row] = await db
    .select({ passwordHash: admins.passwordHash })
    .from(admins)
    .where(eq(admins.id, admin.id));
  if (!row || !(await verifyPassword(current, row.passwordHash))) {
    return {
      error: admin.mustChangePassword
        ? "That temporary password is wrong"
        : "Your current password is wrong",
    };
  }

  await db
    .update(admins)
    .set({ passwordHash: await hashPassword(next), mustChangePassword: false })
    .where(eq(admins.id, admin.id));
  // A lost or shared phone loses access; this one stays logged in
  await destroyOtherSessions(admin.id);
  redirect("/admin?notice=password");
}
