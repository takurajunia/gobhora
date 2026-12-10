import { Suspense } from "react";
import type { Metadata } from "next";
import { PageHeader } from "@/components/page-header";
import { PageSkeleton } from "@/components/page-skeleton";
import { requireMaster } from "@/lib/auth/session";
import { getAllLeagues } from "@/lib/accounts";
import { NewAdminForm } from "./new-admin-form";

export const metadata: Metadata = {
  title: "Add admin",
  robots: { index: false, follow: false },
};

export default function NewAdminPage() {
  return (
    <main className="space-y-4 px-4 pt-4">
      <Suspense fallback={<PageSkeleton />}>
        <NewAdminContent />
      </Suspense>
    </main>
  );
}

async function NewAdminContent() {
  await requireMaster();
  const leagues = await getAllLeagues();
  return (
    <>
      <PageHeader title="Add admin" backHref="/admin/accounts" />
      <NewAdminForm leagues={leagues} />
    </>
  );
}
