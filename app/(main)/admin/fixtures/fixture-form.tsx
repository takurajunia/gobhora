"use client";

import { useActionState } from "react";
import type { FixtureFormState } from "@/lib/fixtures";

type Option = { id: number; name: string };
type Defaults = {
  home: number;
  away: number;
  date: string; // "2026-11-28"
  time: string; // "15:00"
  matchweek: number | null;
  venue: number | null;
};
type Props = {
  action: (
    prev: FixtureFormState,
    formData: FormData,
  ) => Promise<FixtureFormState>;
  hidden: Record<string, string>; // which league or fixture this form is for
  teams: Option[];
  venues: Option[];
  defaults?: Defaults;
  teamsLocked?: boolean; // the match has a result
  submitLabel: string;
};

const initialState: FixtureFormState = { error: null };
const field =
  "mt-1 h-[52px] w-full rounded-[14px] border border-line bg-white px-4 text-base outline-none focus:border-brand disabled:bg-surface disabled:text-muted";

// Used by Add fixture and Edit fixture
export function FixtureForm({
  action,
  hidden,
  teams,
  venues,
  defaults,
  teamsLocked = false,
  submitLabel,
}: Props) {
  const [state, formAction, pending] = useActionState(action, initialState);

  return (
    <form action={formAction} className="space-y-4">
      {Object.entries(hidden).map(([name, value]) => (
        <input key={name} type="hidden" name={name} value={value} />
      ))}

      {(["home", "away"] as const).map((side) => (
        <label key={side} className="block">
          <span className="text-sm font-semibold">
            {side === "home" ? "Home team" : "Away team"}
          </span>
          <select
            name={side}
            required
            disabled={teamsLocked}
            defaultValue={defaults?.[side] ?? ""}
            className={field}
          >
            <option value="" disabled>
              Choose…
            </option>
            {teams.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
        </label>
      ))}

      <div className="grid grid-cols-2 gap-3">
        <label className="block">
          <span className="text-sm font-semibold">Date</span>
          <input
            name="date"
            type="date"
            required
            defaultValue={defaults?.date}
            className={field}
          />
        </label>
        <label className="block">
          <span className="text-sm font-semibold">Kick-off</span>
          <input
            name="time"
            type="time"
            required
            defaultValue={defaults?.time ?? "15:00"}
            className={field}
          />
        </label>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <label className="block">
          <span className="text-sm font-semibold">Matchweek</span>
          <input
            name="matchweek"
            type="number"
            inputMode="numeric"
            min={1}
            max={99}
            defaultValue={defaults?.matchweek ?? undefined}
            className={field}
          />
        </label>
        <label className="block">
          <span className="text-sm font-semibold">Venue</span>
          <select
            name="venue"
            defaultValue={defaults?.venue ?? ""}
            className={field}
          >
            <option value="">Not set</option>
            {venues.map((v) => (
              <option key={v.id} value={v.id}>
                {v.name}
              </option>
            ))}
          </select>
        </label>
      </div>

      {state.error && (
        <p
          role="alert"
          className="rounded-xl bg-loss/10 px-3 py-2 text-sm font-semibold text-loss"
        >
          {state.error}
        </p>
      )}

      <button
        type="submit"
        disabled={pending}
        className="h-14 w-full rounded-full bg-brand text-lg font-bold text-white disabled:opacity-60"
      >
        {pending ? "Saving…" : submitLabel}
      </button>
    </form>
  );
}
