import { Suspense } from "react";
import type { Metadata } from "next";
import { PageHeader } from "@/components/page-header";
import { PageSkeleton } from "@/components/page-skeleton";
import { requireAdmin } from "@/lib/auth/session";
import { logout } from "../actions";
import { PasswordForm } from "./password-form";

export const metadata: Metadata = {
  title: "Change password",
  robots: { index: false, follow: false },
};

export default function PasswordPage() {
  return (
    <main className="space-y-4 px-4 pt-4">
      <Suspense fallback={<PageSkeleton />}>
        <PasswordContent />
      </Suspense>
    </main>
  );
}

async function PasswordContent() {
  const admin = await requireAdmin({ allowTemporaryPassword: true });
  const temporary = admin.mustChangePassword;

  return (
    <>
      <PageHeader
        title={temporary ? "Choose your password" : "Change password"}
        subtitle={admin.name}
        backHref="/admin"
      />
      {temporary && (
        <p className="rounded-2xl bg-brand/10 p-4 text-sm">
          Welcome, {admin.name}. You logged in with a temporary password.
          Choose your own to continue: only you will know it.
        </p>
      )}
      <section className="rounded-2xl bg-white p-4 shadow-sm">
        <PasswordForm temporary={temporary} />
      </section>
      <p className="text-center text-xs text-muted">
        Saving logs you out on every other phone.
      </p>
      {temporary && (
        <form action={logout}>
          <button className="h-12 w-full rounded-full bg-white text-sm font-semibold shadow-sm">
            Log out
          </button>
        </form>
      )}
    </>
  );
}
