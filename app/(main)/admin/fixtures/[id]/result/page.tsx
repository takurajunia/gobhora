import { Suspense } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/page-header";
import { PageSkeleton } from "@/components/page-skeleton";
import { requireAdmin } from "@/lib/auth/session";
import { getAdminLeagues, getResultForm } from "@/lib/admin";
import { formatDay, formatTime } from "@/lib/format";
import { ResultForm } from "./result-form";

type Props = { params: Promise<{ id: string }> };

export const metadata: Metadata = {
  title: "Match result",
  robots: { index: false, follow: false },
};

export default function MatchResultPage({ params }: Props) {
  return (
    <main className="space-y-4 px-4 pt-4">
      <Suspense fallback={<PageSkeleton />}>
        <MatchResultContent params={params} />
      </Suspense>
    </main>
  );
}

async function MatchResultContent({ params }: Props) {
  const admin = await requireAdmin();
  const { id } = await params;
  const fixtureId = Number(id);
  if (!Number.isInteger(fixtureId) || fixtureId < 1) notFound();

  const [data, myLeagues] = await Promise.all([
    getResultForm(fixtureId),
    getAdminLeagues(admin),
  ]);
  // A league admin can't open another league's matches, even by typing the address
  if (!data || !myLeagues.some((l) => l.leagueId === data.leagueId))
    notFound();

  const when = data.kickoffAt
    ? `${formatDay(data.kickoffAt)} • ${formatTime(data.kickoffAt)}`
    : "Date TBC";

  return (
    <>
      <PageHeader
        title={data.saved ? "Edit result" : "Enter result"}
        subtitle={[
          data.matchweek ? `MW${data.matchweek}` : null,
          when,
          data.leagueName,
        ]
          .filter(Boolean)
          .join(" • ")}
        backHref={`/admin?league=${data.leagueSlug}`}
      />
      <ResultForm
        fixtureId={data.fixtureId}
        home={data.home}
        away={data.away}
        saved={data.saved}
      />
    </>
  );
}
