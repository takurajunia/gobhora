import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/page-header";
import { PageSkeleton } from "@/components/page-skeleton";
import { requireAdmin } from "@/lib/auth/session";
import {
  canManageLeague,
  getFixtureDetails,
  getLeagueTeams,
  getVenues,
} from "@/lib/admin";
import { toDateTimeInputs } from "@/lib/format";
import { FixtureForm } from "../../fixture-form";
import { ActionButton } from "../../../action-button";
import { deleteFixture, postponeFixture, updateFixture } from "./actions";

type Props = { params: Promise<{ id: string }> };

export const metadata: Metadata = {
  title: "Edit fixture",
  robots: { index: false, follow: false },
};

export default function EditFixturePage({ params }: Props) {
  return (
    <main className="space-y-4 px-4 pt-4">
      <Suspense fallback={<PageSkeleton />}>
        <EditFixtureContent params={params} />
      </Suspense>
    </main>
  );
}

async function EditFixtureContent({ params }: Props) {
  const admin = await requireAdmin();
  const { id } = await params;
  const fixtureId = Number(id);
  if (!Number.isInteger(fixtureId) || fixtureId < 1) notFound();

  const f = await getFixtureDetails(fixtureId);
  // A league admin can't open another league's matches, even by typing the address
  if (!f || !(await canManageLeague(admin, f.leagueId))) notFound();

  const [teamList, venueList] = await Promise.all([
    getLeagueTeams(f.leagueId),
    getVenues(),
  ]);
  const when = f.kickoffAt ? toDateTimeInputs(f.kickoffAt) : null;
  const match = `${f.homeName} vs ${f.awayName}`;
  const hasResult = f.status === "finished";

  return (
    <>
      <PageHeader
        title="Edit fixture"
        subtitle={`${match} • ${f.leagueName}`}
        backHref={`/admin?league=${f.leagueSlug}`}
      />

      {f.status === "postponed" && (
        <Notice>
          This match is <strong>postponed</strong>. Set the new date and save
          to put it back on the fixture list.
        </Notice>
      )}
      {hasResult && (
        <Notice>
          This match has a result ({f.homeName} {f.homeScore}–{f.awayScore}{" "}
          {f.awayName}), so the teams can&apos;t be changed. To change the
          score,{" "}
          <Link
            href={`/admin/fixtures/${f.id}/result`}
            className="font-semibold text-brand underline"
          >
            edit the result
          </Link>
          .
        </Notice>
      )}

      <section className="rounded-2xl bg-white p-4 shadow-sm">
        <FixtureForm
          action={updateFixture}
          hidden={{ fixture: String(f.id) }}
          teams={teamList}
          venues={venueList}
          defaults={{
            home: f.homeTeamId,
            away: f.awayTeamId,
            date: when?.date ?? "",
            time: when?.time ?? "15:00",
            matchweek: f.matchweek,
            venue: f.venueId,
          }}
          teamsLocked={hasResult}
          submitLabel={
            f.status === "postponed" ? "Save and reschedule" : "Save changes"
          }
        />
      </section>

      <section className="space-y-2 pt-2">
        {f.status === "scheduled" && (
          <ActionButton
            action={postponeFixture.bind(null, f.id)}
            label="Postpone match"
            pendingLabel="Postponing…"
          />
        )}
        {hasResult ? (
          <p className="text-center text-xs text-muted">
            To delete this match, clear its result first.
          </p>
        ) : (
          <ActionButton
            action={deleteFixture.bind(null, f.id)}
            label="Delete fixture"
            pendingLabel="Deleting…"
            confirmQuestion={`Delete ${match}? This can't be undone.`}
            danger
          />
        )}
      </section>
    </>
  );
}

function Notice({ children }: { children: React.ReactNode }) {
  return (
    <p className="rounded-2xl bg-brand/10 p-4 text-sm text-ink">{children}</p>
  );
}
