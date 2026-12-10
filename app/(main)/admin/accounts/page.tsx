import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { ChevronRight, Plus } from "lucide-react";
import { PageHeader } from "@/components/page-header";
import { PageSkeleton } from "@/components/page-skeleton";
import { requireMaster } from "@/lib/auth/session";
import { displayPhone } from "@/lib/auth/phone";
import { listAdmins } from "@/lib/accounts";
import { SuccessNotice } from "../success-notice";

type Props = { searchParams: Promise<{ notice?: string }> };

export const metadata: Metadata = {
  title: "Admins",
  robots: { index: false, follow: false },
};

const NOTICES: Record<string, string> = {
  updated: "Admin updated.",
  unlocked: "Account unlocked. They can log in again now.",
  removed: "Admin removed. They've been logged out everywhere.",
};

export default function AccountsPage({ searchParams }: Props) {
  return (
    <main className="space-y-4 px-4 pt-4">
      <Suspense fallback={<PageSkeleton />}>
        <AccountsContent searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function AccountsContent({ searchParams }: Props) {
  const me = await requireMaster();
  const { notice } = await searchParams;
  const list = await listAdmins();
  const message = notice ? NOTICES[notice] : undefined;

  return (
    <>
      <PageHeader
        title="Admins"
        subtitle={`${list.length} ${list.length === 1 ? "account" : "accounts"}`}
        backHref="/admin"
      />
      {message && <SuccessNotice>{message}</SuccessNotice>}

      <Link
        href="/admin/accounts/new"
        className="flex h-12 items-center justify-center gap-1 rounded-full bg-brand font-bold text-white"
      >
        <Plus aria-hidden className="size-5" /> Add admin
      </Link>

      <ul className="divide-y divide-line rounded-2xl bg-white px-3 shadow-sm">
        {list.map((a) => (
          <li key={a.id}>
            <Link
              href={`/admin/accounts/${a.id}`}
              className="flex items-center gap-3 py-3"
            >
              <div className="min-w-0 flex-1">
                <p className="truncate font-semibold">
                  {a.name}
                  {a.id === me.id && (
                    <span className="font-normal text-muted"> (you)</span>
                  )}
                </p>
                <p className="truncate text-xs text-muted">
                  {a.role === "master"
                    ? "Master Admin"
                    : `League Admin • ${a.leagueName ?? "no league"}`}{" "}
                  • {displayPhone(a.phone)}
                </p>
                {(a.isLocked || a.mustChangePassword) && (
                  <p className="mt-1 flex flex-wrap gap-1">
                    {a.isLocked && <Badge tone="loss">Locked out</Badge>}
                    {a.mustChangePassword && (
                      <Badge tone="muted">Temporary password</Badge>
                    )}
                  </p>
                )}
              </div>
              <ChevronRight aria-hidden className="size-5 shrink-0 text-muted" />
            </Link>
          </li>
        ))}
      </ul>
    </>
  );
}

function Badge({
  tone,
  children,
}: {
  tone: "loss" | "muted";
  children: React.ReactNode;
}) {
  return (
    <span
      className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${
        tone === "loss" ? "bg-loss/10 text-loss" : "bg-surface text-muted"
      }`}
    >
      {children}
    </span>
  );
}
