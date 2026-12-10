"use client";

import { useState } from "react";
import { Check, Plus, Search, X } from "lucide-react";
import type { FormPlayer } from "@/lib/admin";

export type PickerGroup = {
  teamId: number;
  teamName: string;
  players: FormPlayer[];
};

type Props = {
  title: string;
  groups: PickerGroup[];
  selectedId?: number | null; // null = the "unknown" option, undefined = nothing chosen yet
  unknownLabel?: string; // e.g. "Unknown scorer": picking it sends null
  unknownNote?: string;
  onPick: (playerId: number | null) => void;
  onCreate: (teamId: number, name: string) => void;
  onClose: () => void;
};

// Lower case, no accents or punctuation, single spaces
const normalize = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

// How many single-letter changes turn a into b
function editDistance(a: string, b: string) {
  const row = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    let diagonal = row[0];
    row[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const above = row[j];
      row[j] = Math.min(
        row[j] + 1,
        row[j - 1] + 1,
        diagonal + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
      diagonal = above;
    }
  }
  return row[b.length];
}

// 0 = starts with what was typed, 1 = contains it, 2 = spelt nearly the same, null = no match
function matchRank(player: FormPlayer, query: string): number | null {
  if (!query) return 0;
  const texts = [player.name, player.nickname ?? ""].map(normalize).filter(Boolean);
  const words = texts.flatMap((t) => t.split(" "));
  if (String(player.jerseyNumber) === query) return 0;
  if (words.some((w) => w.startsWith(query)) || texts.some((t) => t.startsWith(query)))
    return 0;
  if (texts.some((t) => t.includes(query))) return 1;

  // "Bobina" finds "Bhobhina", "Aturo" finds "Arturo"
  const allowed = query.length >= 4 ? 2 : query.length === 3 ? 1 : 0;
  if (allowed === 0) return null;
  const close =
    [...texts, ...words].some((t) => editDistance(t, query) <= allowed) ||
    words.some(
      (w) =>
        w.length > query.length &&
        editDistance(w.slice(0, query.length), query) <= 1,
    );
  return close ? 2 : null;
}

// "tafadzwa moyo" -> "Tafadzwa Moyo"; anything typed with capitals is kept as typed
function tidyName(typed: string) {
  const name = typed.trim().replace(/\s+/g, " ");
  return name === name.toLowerCase()
    ? name.replace(/(^|\s)\S/g, (c) => c.toUpperCase())
    : name;
}

export function PlayerPicker({
  title,
  groups,
  selectedId,
  unknownLabel,
  unknownNote,
  onPick,
  onCreate,
  onClose,
}: Props) {
  const [typed, setTyped] = useState("");
  const query = normalize(typed);
  const newName = tidyName(typed);

  const results = groups.map((group) => {
    const players = group.players
      .map((player) => ({ player, rank: matchRank(player, query) }))
      .filter((m): m is { player: FormPlayer; rank: number } => m.rank !== null)
      .sort((a, b) => a.rank - b.rank || a.player.name.localeCompare(b.player.name))
      .map((m) => m.player);
    const exists = group.players.some(
      (p) => normalize(p.name) === query || normalize(p.nickname ?? "") === query,
    );
    return { ...group, players, canAdd: query.length >= 2 && !exists };
  });
  const showTeamNames = groups.length > 1;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="picker-title"
      className="fixed inset-0 z-30 flex flex-col justify-end"
      onKeyDown={(e) => e.key === "Escape" && onClose()}
    >
      <button
        type="button"
        aria-label="Close"
        tabIndex={-1}
        onClick={onClose}
        className="absolute inset-0 bg-ink/50"
      />
      <div className="relative mx-auto flex max-h-[85dvh] w-full max-w-md flex-col rounded-t-3xl bg-white pb-[env(safe-area-inset-bottom)]">
        <div className="flex items-center gap-2 px-4 pt-4">
          <h2
            id="picker-title"
            className="min-w-0 flex-1 truncate font-display text-2xl font-bold"
          >
            {title}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="grid size-10 place-items-center rounded-full bg-surface"
          >
            <X aria-hidden className="size-5" />
          </button>
        </div>

        <label className="relative mx-4 my-3 block">
          <span className="sr-only">Search players</span>
          <Search
            aria-hidden
            className="absolute top-1/2 left-4 size-5 -translate-y-1/2 text-brand"
          />
          <input
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
            placeholder="Search or type a new name"
            autoComplete="off"
            autoCapitalize="words"
            enterKeyHint="search"
            className="h-[52px] w-full rounded-[14px] border border-line pr-4 pl-12 text-base outline-none focus:border-brand"
          />
        </label>

        <ul className="flex-1 overflow-y-auto overscroll-contain px-4 pb-4">
          {unknownLabel && !query && (
            <li>
              <Option
                selected={selectedId === null}
                onClick={() => onPick(null)}
                main={unknownLabel}
                sub={unknownNote}
              />
            </li>
          )}
          {results.map((group) => (
            <li key={group.teamId}>
              {showTeamNames && (
                <p className="pt-3 pb-1 text-xs font-bold tracking-wide text-muted uppercase">
                  {group.teamName}
                </p>
              )}
              <ul>
                {group.players.map((p) => (
                  <li key={p.id}>
                    <Option
                      selected={p.id === selectedId}
                      onClick={() => onPick(p.id)}
                      main={p.name}
                      sub={[
                        p.jerseyNumber ? `#${p.jerseyNumber}` : null,
                        p.nickname,
                        p.id < 0 ? "New player" : null,
                      ]
                        .filter(Boolean)
                        .join(" • ")}
                    />
                  </li>
                ))}
                {group.players.length === 0 && !group.canAdd && (
                  <li className="py-3 text-sm text-muted">
                    {query
                      ? "No players match."
                      : "No players in this squad yet. Type a name to add one."}
                  </li>
                )}
                {group.canAdd && (
                  <li>
                    <button
                      type="button"
                      onClick={() => onCreate(group.teamId, newName)}
                      className="mt-1 flex min-h-12 w-full items-center gap-3 rounded-xl bg-brand/10 px-3 py-2 text-left text-brand"
                    >
                      <Plus aria-hidden className="size-5 shrink-0" />
                      <span className="min-w-0">
                        <span className="block truncate font-semibold">
                          Add “{newName}” to {group.teamName}
                        </span>
                        <span className="block text-xs">
                          {group.players.length > 0
                            ? "Only if he isn't one of the players above"
                            : "New player: joins the squad when you save"}
                        </span>
                      </span>
                    </button>
                  </li>
                )}
              </ul>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

function Option({
  selected,
  onClick,
  main,
  sub,
}: {
  selected: boolean;
  onClick: () => void;
  main: string;
  sub?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex min-h-12 w-full items-center gap-3 border-b border-line py-2 text-left"
    >
      <span className="min-w-0 flex-1">
        <span className="block truncate font-semibold">{main}</span>
        {sub && <span className="block truncate text-xs text-muted">{sub}</span>}
      </span>
      {selected && <Check aria-hidden className="size-5 shrink-0 text-brand" />}
    </button>
  );
}
