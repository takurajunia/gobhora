"use client";

import { startTransition, useActionState, useRef, useState } from "react";
import { ChevronDown, Star, X } from "lucide-react";
import { TeamBadge } from "@/components/team-badge";
import type { FormPlayer, FormSide, SavedResult } from "@/lib/admin";
import {
  saveResult,
  type ResultPayload,
  type SaveResultState,
} from "./actions";
import { PlayerPicker, type PickerGroup } from "./player-picker";

type Props = {
  fixtureId: number;
  home: FormSide;
  away: FormSide;
  saved: SavedResult | null;
};

type Side = "home" | "away";
const SIDES: Side[] = ["home", "away"];
const other = (side: Side): Side => (side === "home" ? "away" : "home");

// "none" = not chosen yet; saved as an unknown scorer, like "unknown"
type Choice = "none" | "unknown" | number;
type GoalRow = {
  choice: Choice;
  minute: string;
  isOwnGoal: boolean;
  isPenalty: boolean;
};
type CardRow = {
  key: number;
  side: Side;
  playerId: number;
  type: "yellow" | "red";
  minute: string;
};
type NewPlayer = FormPlayer & { side: Side }; // id is a negative temporary id
type PickerTarget =
  | { kind: "goal"; side: Side; index: number }
  | { kind: "card"; side: Side; type: "yellow" | "red" }
  | { kind: "motm" };

const blankGoal: GoalRow = {
  choice: "none",
  minute: "",
  isOwnGoal: false,
  isPenalty: false,
};
const isFilled = (r: GoalRow) =>
  r.choice !== "none" || r.minute !== "" || r.isOwnGoal || r.isPenalty;
const digits = (text: string, max: number) =>
  text.replace(/\D/g, "").slice(0, max);
const toMinute = (text: string) => (text === "" ? null : Number(text));
const byName = (a: FormPlayer, b: FormPlayer) => a.name.localeCompare(b.name);
const initialState: SaveResultState = { error: null };

export function ResultForm({ fixtureId, home, away, saved }: Props) {
  const teams: Record<Side, FormSide> = { home, away };
  const sideOfTeam = (teamId: number): Side =>
    teamId === home.id ? "home" : "away";

  const [scores, setScores] = useState<Record<Side, string>>({
    home: saved ? String(saved.homeScore) : "",
    away: saved ? String(saved.awayScore) : "",
  });
  const [goalRows, setGoalRows] = useState<Record<Side, GoalRow[]>>(() => {
    const rows: Record<Side, GoalRow[]> = { home: [], away: [] };
    for (const g of saved?.goals ?? []) {
      rows[sideOfTeam(g.teamId)].push({
        choice: g.playerId ?? "unknown",
        minute: g.minute ? String(g.minute) : "",
        isOwnGoal: g.isOwnGoal,
        isPenalty: g.isPenalty,
      });
    }
    return rows;
  });
  const [cardRows, setCardRows] = useState<CardRow[]>(() =>
    (saved?.cards ?? []).map((c, i) => ({
      key: i + 1,
      side: sideOfTeam(c.teamId),
      playerId: c.playerId,
      type: c.type,
      minute: c.minute ? String(c.minute) : "",
    })),
  );
  const [played, setPlayed] = useState(
    () => new Set<number>(saved?.appearances ?? []),
  );
  const [motm, setMotm] = useState<number | null>(saved?.motmPlayerId ?? null);
  const [newPlayers, setNewPlayers] = useState<NewPlayer[]>([]);
  const [picker, setPicker] = useState<PickerTarget | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const nextCardKey = useRef((saved?.cards.length ?? 0) + 1);
  const nextTempId = useRef(-1);
  const [state, action, pending] = useActionState(saveResult, initialState);

  // Squads, including players added in this form
  const squads: Record<Side, FormPlayer[]> = {
    home: [...home.squad, ...newPlayers.filter((p) => p.side === "home")].sort(byName),
    away: [...away.squad, ...newPlayers.filter((p) => p.side === "away")].sort(byName),
  };
  const players = new Map(
    [...squads.home, ...squads.away].map((p) => [p.id, p] as const),
  );
  const nameOf = (id: number) => players.get(id)?.name ?? "Unknown player";

  // Scorers, booked players and the Man of the Match obviously played
  const mentioned = new Set<number>(motm === null ? [] : [motm]);
  for (const side of SIDES)
    for (const r of goalRows[side])
      if (typeof r.choice === "number") mentioned.add(r.choice);
  for (const c of cardRows) mentioned.add(c.playerId);

  const scoresEntered = scores.home !== "" && scores.away !== "";
  const unknownGoals = SIDES.reduce(
    (n, side) =>
      n + goalRows[side].filter((r) => typeof r.choice !== "number").length,
    0,
  );

  // Typing 2 gives two scorer rows; lowering the score removes rows from the end
  function changeScore(side: Side, text: string) {
    const value = digits(text, 2);
    if (value === "") {
      // Keep the rows while the admin retypes the number
      setScores((s) => ({ ...s, [side]: "" }));
      return;
    }
    const goals = Math.min(Number(value), 30);
    const rows = goalRows[side];
    if (goals < rows.length) {
      const filled = rows.slice(goals).filter(isFilled).length;
      const question =
        filled === 1
          ? "Remove the last scorer?"
          : `Remove the last ${filled} scorers?`;
      if (filled > 0 && !window.confirm(question)) return;
      setGoalRows((g) => ({ ...g, [side]: rows.slice(0, goals) }));
    } else if (goals > rows.length) {
      const extra = Array.from({ length: goals - rows.length }, () => blankGoal);
      setGoalRows((g) => ({ ...g, [side]: [...rows, ...extra] }));
    }
    setScores((s) => ({ ...s, [side]: String(goals) }));
  }

  function updateGoal(side: Side, index: number, change: Partial<GoalRow>) {
    setGoalRows((g) => ({
      ...g,
      [side]: g[side].map((r, i) => (i === index ? { ...r, ...change } : r)),
    }));
  }

  // An own goal's scorer comes from the other squad, so the chosen player is cleared
  function toggleOwnGoal(side: Side, index: number) {
    const r = goalRows[side][index];
    updateGoal(side, index, {
      isOwnGoal: !r.isOwnGoal,
      isPenalty: false,
      choice: "none",
    });
  }

  function togglePenalty(side: Side, index: number) {
    const r = goalRows[side][index];
    updateGoal(side, index, {
      isPenalty: !r.isPenalty,
      isOwnGoal: false,
      choice: r.isOwnGoal ? "none" : r.choice,
    });
  }

  function pick(playerId: number | null) {
    if (!picker) return;
    if (picker.kind === "goal") {
      updateGoal(picker.side, picker.index, { choice: playerId ?? "unknown" });
    } else if (picker.kind === "card" && playerId !== null) {
      const card: CardRow = {
        key: nextCardKey.current,
        side: picker.side,
        playerId,
        type: picker.type,
        minute: "",
      };
      nextCardKey.current += 1;
      setCardRows((rows) => [...rows, card]);
    } else if (picker.kind === "motm") {
      setMotm(playerId);
    }
    setPicker(null);
  }

  function addPlayer(teamId: number, name: string) {
    const id = nextTempId.current;
    nextTempId.current -= 1;
    setNewPlayers((list) => [
      ...list,
      { id, name, nickname: null, jerseyNumber: null, side: sideOfTeam(teamId) },
    ]);
    pick(id);
  }

  function togglePlayed(playerId: number) {
    setPlayed((prev) => {
      const next = new Set(prev);
      if (next.has(playerId)) next.delete(playerId);
      else next.add(playerId);
      return next;
    });
  }

  function clearPlayed(side: Side) {
    const ids = new Set(squads[side].map((p) => p.id));
    setPlayed((prev) => new Set([...prev].filter((id) => !ids.has(id))));
  }

  function submit() {
    for (const side of SIDES) {
      const i = goalRows[side].findIndex(
        (r) => r.isOwnGoal && typeof r.choice !== "number",
      );
      if (i !== -1) {
        setFormError(
          `${teams[side].name} goal ${i + 1} is an own goal: choose the ${teams[other(side)].name} player who scored it.`,
        );
        return;
      }
    }
    const minutes = [
      ...SIDES.flatMap((side) => goalRows[side].map((r) => r.minute)),
      ...cardRows.map((c) => c.minute),
    ];
    if (minutes.some((m) => m !== "" && (Number(m) < 1 || Number(m) > 130))) {
      setFormError("Minutes must be from 1 to 130.");
      return;
    }
    setFormError(null);

    const goals = SIDES.flatMap((side) =>
      goalRows[side].map((r) => ({
        teamId: teams[side].id,
        playerId: typeof r.choice === "number" ? r.choice : null,
        minute: toMinute(r.minute),
        isOwnGoal: r.isOwnGoal,
        isPenalty: r.isPenalty,
      })),
    );
    const cards = cardRows.map((c) => ({
      teamId: teams[c.side].id,
      playerId: c.playerId,
      type: c.type,
      minute: toMinute(c.minute),
    }));
    const appearances = SIDES.flatMap((side) =>
      squads[side]
        .filter((p) => played.has(p.id))
        .map((p) => ({ teamId: teams[side].id, playerId: p.id })),
    );
    // Only create the new players the result actually uses
    const used = new Set<number | null>([
      ...goals.map((g) => g.playerId),
      ...cards.map((c) => c.playerId),
      ...appearances.map((a) => a.playerId),
      motm,
    ]);
    const payload: ResultPayload = {
      fixtureId,
      homeScore: Number(scores.home),
      awayScore: Number(scores.away),
      goals,
      cards,
      appearances,
      motmPlayerId: motm,
      newPlayers: newPlayers
        .filter((p) => used.has(p.id))
        .map((p) => ({ tempId: p.id, teamId: teams[p.side].id, name: p.name })),
    };
    startTransition(() => action(payload));
  }

  // The picker's title and lists depend on what it was opened for
  let pickerProps: {
    title: string;
    groups: PickerGroup[];
    selectedId?: number | null;
    unknownLabel?: string;
    unknownNote?: string;
  } | null = null;
  const group = (side: Side): PickerGroup => ({
    teamId: teams[side].id,
    teamName: teams[side].name,
    players: squads[side],
  });
  if (picker?.kind === "goal") {
    const row = goalRows[picker.side][picker.index];
    const selectedId =
      row.choice === "none" ? undefined : row.choice === "unknown" ? null : row.choice;
    pickerProps = row.isOwnGoal
      ? {
          title: `Own goal: ${teams[other(picker.side)].name} player`,
          groups: [group(other(picker.side))],
          selectedId,
        }
      : {
          title: `${teams[picker.side].name} goal ${picker.index + 1}`,
          groups: [group(picker.side)],
          selectedId,
          unknownLabel: "Unknown scorer",
          unknownNote: "Counts for the team, not for any player",
        };
  } else if (picker?.kind === "card") {
    pickerProps = {
      title: `${picker.type === "yellow" ? "Yellow" : "Red"} card: ${teams[picker.side].name}`,
      groups: [group(picker.side)],
    };
  } else if (picker?.kind === "motm") {
    pickerProps = {
      title: "Man of the Match",
      groups: [group("home"), group("away")],
      selectedId: motm,
      unknownLabel: "No Man of the Match",
    };
  }

  const error = formError ?? state.error;

  return (
    <div className="space-y-6">
      {/* Score */}
      <section className="rounded-2xl bg-white p-4 shadow-sm">
        <div className="grid grid-cols-[1fr_auto_1fr] items-start gap-2">
          <TeamHead team={home} />
          <div className="flex items-center gap-2">
            <ScoreInput
              label={`${home.name} goals`}
              value={scores.home}
              onChange={(v) => changeScore("home", v)}
            />
            <span aria-hidden className="font-display text-3xl font-bold text-muted">
              –
            </span>
            <ScoreInput
              label={`${away.name} goals`}
              value={scores.away}
              onChange={(v) => changeScore("away", v)}
            />
          </div>
          <TeamHead team={away} />
        </div>
        <p className="mt-3 text-center text-xs text-muted">
          Enter the score, then the scorers and cards below
        </p>
      </section>

      {/* Scorers: one row per goal */}
      <FormSection title="Scorers">
        {SIDES.map((side) => {
          const rows = goalRows[side];
          return (
            <div key={side} className="space-y-2">
              <h3 className="flex items-center gap-2 text-sm font-bold">
                <TeamBadge
                  name={teams[side].name}
                  shortName={teams[side].shortName}
                  logoUrl={teams[side].logoUrl}
                  size={22}
                />
                {teams[side].name}
                {rows.length > 0 && (
                  <span className="font-normal text-muted">
                    ({rows.length} {rows.length === 1 ? "goal" : "goals"})
                  </span>
                )}
              </h3>
              {rows.length === 0 && (
                <p className="text-sm text-muted">
                  {scores[side] === "" ? "Enter the score first" : "No goals"}
                </p>
              )}
              {rows.map((r, i) => {
                const label =
                  typeof r.choice === "number"
                    ? nameOf(r.choice)
                    : r.choice === "unknown"
                      ? "Unknown scorer"
                      : r.isOwnGoal
                        ? `Choose the ${teams[other(side)].name} player`
                        : "Choose scorer";
                return (
                  // Rows only change at the end, so the position is a stable key
                  <div key={i} className="space-y-2 rounded-2xl bg-white p-3 shadow-sm">
                    <button
                      type="button"
                      onClick={() => setPicker({ kind: "goal", side, index: i })}
                      className="flex h-12 w-full items-center gap-2 rounded-xl border border-line px-3 text-left"
                    >
                      <span className="w-5 font-display font-bold text-muted">
                        {i + 1}
                      </span>
                      <span
                        className={`min-w-0 flex-1 truncate ${typeof r.choice === "number" ? "font-semibold" : "text-muted"}`}
                      >
                        {label}
                      </span>
                      <ChevronDown aria-hidden className="size-4 shrink-0 text-muted" />
                    </button>
                    <div className="flex items-center gap-2">
                      <MinuteInput
                        label={`Minute of ${teams[side].name} goal ${i + 1}`}
                        value={r.minute}
                        onChange={(v) => updateGoal(side, i, { minute: v })}
                      />
                      <Toggle on={r.isOwnGoal} onClick={() => toggleOwnGoal(side, i)}>
                        Own goal
                      </Toggle>
                      <Toggle on={r.isPenalty} onClick={() => togglePenalty(side, i)}>
                        Penalty
                      </Toggle>
                    </div>
                    {r.isOwnGoal && (
                      <p className="text-xs text-muted">
                        Counts for {teams[side].name}, but not in the player&apos;s goals.
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          );
        })}
      </FormSection>

      {/* Cards */}
      <FormSection title="Cards">
        {SIDES.map((side) => {
          const rows = cardRows.filter((c) => c.side === side);
          return (
            <div key={side} className="space-y-2 rounded-2xl bg-white p-3 shadow-sm">
              <div className="flex items-center gap-2">
                <h3 className="min-w-0 flex-1 truncate text-sm font-bold">
                  {teams[side].name}
                </h3>
                {(["yellow", "red"] as const).map((type) => (
                  <button
                    key={type}
                    type="button"
                    onClick={() => setPicker({ kind: "card", side, type })}
                    className="flex h-10 items-center gap-2 rounded-full bg-surface px-3 text-sm font-semibold"
                  >
                    <CardIcon type={type} />+ {type === "yellow" ? "Yellow" : "Red"}
                  </button>
                ))}
              </div>
              {rows.length === 0 && <p className="text-xs text-muted">No cards</p>}
              {rows.map((c) => (
                <div key={c.key} className="flex items-center gap-2">
                  <CardIcon type={c.type} />
                  <span className="min-w-0 flex-1 truncate text-sm font-semibold">
                    {nameOf(c.playerId)}
                  </span>
                  <MinuteInput
                    label={`Minute of ${nameOf(c.playerId)}'s ${c.type} card`}
                    value={c.minute}
                    onChange={(v) =>
                      setCardRows((list) =>
                        list.map((x) => (x.key === c.key ? { ...x, minute: v } : x)),
                      )
                    }
                  />
                  <button
                    type="button"
                    aria-label={`Remove ${nameOf(c.playerId)}'s ${c.type} card`}
                    onClick={() =>
                      setCardRows((list) => list.filter((x) => x.key !== c.key))
                    }
                    className="grid size-10 shrink-0 place-items-center rounded-full bg-surface"
                  >
                    <X aria-hidden className="size-4" />
                  </button>
                </div>
              ))}
            </div>
          );
        })}
      </FormSection>

      {/* Man of the Match */}
      <FormSection title="Man of the Match" note="Optional">
        <button
          type="button"
          onClick={() => setPicker({ kind: "motm" })}
          className="flex h-14 w-full items-center gap-3 rounded-2xl bg-white px-4 text-left shadow-sm"
        >
          <Star aria-hidden className="size-5 shrink-0 text-brand" />
          <span
            className={`min-w-0 flex-1 truncate ${motm === null ? "text-muted" : "font-semibold"}`}
          >
            {motm === null ? "Choose Man of the Match" : nameOf(motm)}
          </span>
          <ChevronDown aria-hidden className="size-4 shrink-0 text-muted" />
        </button>
      </FormSection>

      {/* Who played */}
      <FormSection
        title="Who played"
        note="Optional. Scorers, booked players and the Man of the Match are ticked for you."
      >
        {SIDES.map((side) => {
          const squad = squads[side];
          const ticked = squad.filter((p) => played.has(p.id) || mentioned.has(p.id)).length;
          const hasLast = teams[side].lastLineup.length > 0;
          return (
            <details key={side} className="group rounded-2xl bg-white shadow-sm">
              <summary className="flex h-14 cursor-pointer list-none items-center gap-2 px-4 [&::-webkit-details-marker]:hidden">
                <span className="min-w-0 flex-1 truncate font-bold">
                  {teams[side].name}
                </span>
                <span className="text-sm text-muted">{ticked} ticked</span>
                <ChevronDown
                  aria-hidden
                  className="size-5 text-muted transition-transform group-open:rotate-180"
                />
              </summary>
              <div className="space-y-2 border-t border-line p-3">
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    disabled={!hasLast}
                    onClick={() =>
                      setPlayed((prev) => new Set([...prev, ...teams[side].lastLineup]))
                    }
                    className="h-10 rounded-full bg-brand/10 text-sm font-semibold text-brand disabled:opacity-50"
                  >
                    {hasLast ? "Same as last match" : "No earlier lineup"}
                  </button>
                  <button
                    type="button"
                    onClick={() => clearPlayed(side)}
                    className="h-10 rounded-full bg-surface text-sm font-semibold"
                  >
                    Clear
                  </button>
                </div>
                {squad.length === 0 ? (
                  <p className="py-2 text-sm text-muted">No players in this squad yet.</p>
                ) : (
                  <ul className="divide-y divide-line">
                    {squad.map((p) => {
                      const auto = mentioned.has(p.id);
                      return (
                        <li key={p.id}>
                          <label className="flex min-h-12 items-center gap-3">
                            <input
                              type="checkbox"
                              checked={auto || played.has(p.id)}
                              disabled={auto}
                              onChange={() => togglePlayed(p.id)}
                              className="size-5 shrink-0 accent-brand"
                            />
                            <span className="min-w-0 flex-1 truncate">
                              {p.name}
                              {p.jerseyNumber ? (
                                <span className="text-muted"> #{p.jerseyNumber}</span>
                              ) : null}
                            </span>
                            {auto && <span className="text-xs text-muted">auto</span>}
                          </label>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            </details>
          );
        })}
      </FormSection>

      {/* Save: stays above the bottom navigation */}
      <div className="sticky bottom-[calc(4.25rem+env(safe-area-inset-bottom))] z-10 -mx-4 space-y-2 border-t border-line bg-surface/95 px-4 py-3 backdrop-blur">
        {error && (
          <p
            role="alert"
            className="rounded-xl bg-loss/10 px-3 py-2 text-sm font-semibold text-loss"
          >
            {error}
          </p>
        )}
        {scoresEntered && unknownGoals > 0 && !error && (
          <p className="text-center text-xs text-muted">
            {unknownGoals === 1
              ? "1 goal has no scorer: it will be saved as Unknown."
              : `${unknownGoals} goals have no scorer: they will be saved as Unknown.`}
          </p>
        )}
        <button
          type="button"
          onClick={submit}
          disabled={!scoresEntered || pending}
          className="h-14 w-full rounded-full bg-brand text-lg font-bold text-white disabled:opacity-60"
        >
          {pending ? "Saving…" : saved ? "Save changes" : "Save result"}
        </button>
      </div>

      {pickerProps && (
        <PlayerPicker
          {...pickerProps}
          onPick={pick}
          onCreate={addPlayer}
          onClose={() => setPicker(null)}
        />
      )}
    </div>
  );
}

function TeamHead({ team }: { team: FormSide }) {
  return (
    <div className="flex min-w-0 flex-col items-center gap-1 text-center">
      <TeamBadge
        name={team.name}
        shortName={team.shortName}
        logoUrl={team.logoUrl}
        size={48}
      />
      <span className="line-clamp-2 text-sm leading-tight font-semibold">
        {team.name}
      </span>
    </div>
  );
}

function ScoreInput({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <input
      aria-label={label}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      onFocus={(e) => e.currentTarget.select()}
      inputMode="numeric"
      pattern="[0-9]*"
      autoComplete="off"
      placeholder="–"
      className="h-20 w-16 rounded-2xl border-2 border-line text-center font-display text-5xl font-bold outline-none placeholder:text-line focus:border-brand"
    />
  );
}

function MinuteInput({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <input
      aria-label={label}
      value={value}
      onChange={(e) => onChange(digits(e.target.value, 3))}
      inputMode="numeric"
      pattern="[0-9]*"
      autoComplete="off"
      placeholder="Min"
      className="h-10 w-16 shrink-0 rounded-full border border-line text-center text-sm outline-none focus:border-brand"
    />
  );
}

function Toggle({
  on,
  onClick,
  children,
}: {
  on: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={`h-10 rounded-full px-3 text-sm font-semibold ${on ? "bg-ink text-white" : "bg-surface text-ink"}`}
    >
      {children}
    </button>
  );
}

function CardIcon({ type }: { type: "yellow" | "red" }) {
  return (
    <span
      aria-hidden
      className={`inline-block h-4 w-3 shrink-0 rounded-[2px] ${type === "yellow" ? "bg-yellow-400" : "bg-loss"}`}
    />
  );
}

function FormSection({
  title,
  note,
  children,
}: {
  title: string;
  note?: string;
  children: React.ReactNode;
}) {
  return (
    <section className="space-y-3">
      <div>
        <h2 className="font-display text-2xl font-bold">{title}</h2>
        {note && <p className="text-xs text-muted">{note}</p>}
      </div>
      {children}
    </section>
  );
}
