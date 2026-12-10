"use client";

import { useState } from "react";
import { displayPhone } from "@/lib/auth/phone";

type League = { id: number; name: string };
type Defaults = {
  name: string;
  phone: string; // 2637XXXXXXXX
  role: "master" | "league";
  leagueId: number | null;
};

const field =
  "mt-1 h-[52px] w-full rounded-[14px] border border-line bg-white px-4 text-base outline-none focus:border-brand disabled:bg-surface disabled:text-muted";

const ROLES = [
  {
    value: "league",
    label: "League Admin",
    note: "Enters results and fixtures for one league.",
  },
  {
    value: "master",
    label: "Master Admin",
    note: "Everything, in every league, including managing admins.",
  },
] as const;

// Used by Add admin and Edit admin. roleLocked: editing yourself.
export function AdminFields({
  leagues,
  defaults,
  roleLocked = false,
}: {
  leagues: League[];
  defaults?: Defaults;
  roleLocked?: boolean;
}) {
  const [role, setRole] = useState<"master" | "league">(
    defaults?.role ?? "league",
  );

  return (
    <>
      <label className="block">
        <span className="text-sm font-semibold">Name</span>
        <input
          name="name"
          required
          maxLength={60}
          autoComplete="off"
          defaultValue={defaults?.name}
          className={field}
        />
      </label>

      <label className="block">
        <span className="text-sm font-semibold">Phone number</span>
        <input
          name="phone"
          type="tel"
          inputMode="tel"
          required
          autoComplete="off"
          placeholder="077 123 4567"
          defaultValue={defaults ? displayPhone(defaults.phone) : undefined}
          className={field}
        />
        <span className="mt-1 block text-xs text-muted">
          They log in with this number.
        </span>
      </label>

      <fieldset disabled={roleLocked} className="space-y-2">
        <legend className="text-sm font-semibold">Role</legend>
        {ROLES.map((r) => (
          <label
            key={r.value}
            className={`flex items-start gap-3 rounded-[14px] border p-3 ${
              role === r.value ? "border-brand bg-brand/5" : "border-line"
            } ${roleLocked ? "opacity-60" : ""}`}
          >
            <input
              type="radio"
              name="role"
              value={r.value}
              checked={role === r.value}
              onChange={() => setRole(r.value)}
              className="mt-1 size-5 shrink-0 accent-brand"
            />
            <span>
              <span className="block font-semibold">{r.label}</span>
              <span className="block text-xs text-muted">{r.note}</span>
            </span>
          </label>
        ))}
        {roleLocked && (
          <p className="text-xs text-muted">
            You can&apos;t change your own role. Another Master Admin can.
          </p>
        )}
      </fieldset>

      {role === "league" && (
        <label className="block">
          <span className="text-sm font-semibold">League</span>
          <select
            name="league"
            required
            disabled={roleLocked}
            defaultValue={defaults?.leagueId ?? ""}
            className={field}
          >
            <option value="" disabled>
              Choose…
            </option>
            {leagues.map((l) => (
              <option key={l.id} value={l.id}>
                {l.name}
              </option>
            ))}
          </select>
        </label>
      )}
    </>
  );
}
