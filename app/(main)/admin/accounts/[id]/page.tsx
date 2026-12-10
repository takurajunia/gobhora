import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/page-header";
import { PageSkeleton } from "@/components/page-skeleton";
import { requireMaster } from "@/lib/auth/session";
import { getAdminAccount, getAllLeagues } from "@/lib/accounts";
import { ActionButton } from "../../action-button";
import { removeAdmin, resetAdminPassword, unlockAdmin } from "../actions";
import { EditAdminForm } from "./edit-admin-form";
import { ResetPassword } from "./reset-password";

type Props = { params: Promise<{ id: string }> };

export const metadata: Metadata = {
  title: "Manage admin",
  robots: { index: false, follow: false },
};

export default function ManageAdminPage({ params }: Props) {
  return (
    <main className="space-y-4 px-4 pt-4">
      <Suspense fallback={<PageSkeleton />}>
        <ManageAdminContent params={params} />
      </Suspense>
    </main>
  );
}

async function ManageAdminContent({ params }: Props) {
  const me = await requireMaster();
  const { id } = await params;
  const adminId = Number(id);
  if (!Number.isInteger(adminId) || adminId < 1) notFound();

  const [target, leagues] = await Promise.all([
    getAdminAccount(adminId),
    getAllLeagues(),
  ]);
  if (!target) notFound();
  const isMe = target.id === me.id;

  return (
    <>
      <PageHeader
        title={target.name}
        subtitle={
          target.role === "master"
            ? "Master Admin"
            : `League Admin • ${target.leagueName ?? "no league"}`
        }
        backHref="/admin/accounts"
      />

      {target.isLocked && (
        <section className="space-y-3 rounded-2xl bg-loss/10 p-4">
          <p className="text-sm font-semibold text-loss">
            Locked out after 5 wrong passwords. It unlocks by itself after 15
            minutes, or you can unlock it now.
          </p>
          <ActionButton
            action={unlockAdmin.bind(null, target.id)}
            label="Unlock now"
            pendingLabel="Unlocking…"
          />
        </section>
      )}
      {target.mustChangePassword && (
        <p className="rounded-2xl bg-surface p-4 text-sm text-muted">
          They haven&apos;t logged in to choose their own password yet.
        </p>
      )}

      <EditAdminForm
        adminId={target.id}
        leagues={leagues}
        defaults={{
          name: target.name,
          phone: target.phone,
          role: target.role,
          leagueId: target.leagueId,
        }}
        roleLocked={isMe}
      />

      <section className="space-y-2 pt-2">
        {isMe ? (
          <p className="text-center text-sm text-muted">
            To change your own password, use{" "}
            <Link href="/admin/password" className="font-semibold text-brand underline">
              Change password
            </Link>
            .
          </p>
        ) : (
          <>
            <ResetPassword
              action={resetAdminPassword.bind(null, target.id)}
              name={target.name}
            />
            <ActionButton
              action={removeAdmin.bind(null, target.id)}
              label="Remove admin"
              pendingLabel="Removing…"
              confirmQuestion={`Remove ${target.name}? They'll be logged out everywhere and won't be able to log in again.`}
              danger
            />
          </>
        )}
      </section>
    </>
  );
}
