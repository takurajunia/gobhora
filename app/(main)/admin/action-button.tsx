"use client";

import { useState, useTransition } from "react";

type Props = {
  action: () => Promise<{ error: string | null } | undefined>; // a server action with its arguments bound
  label: string;
  pendingLabel: string;
  confirmQuestion?: string; // asked first; Cancel does nothing
  danger?: boolean;
};

// A one-tap admin action (postpone, delete, clear result). On success the action redirects.
export function ActionButton({
  action,
  label,
  pendingLabel,
  confirmQuestion,
  danger = false,
}: Props) {
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  return (
    <div className="space-y-2">
      <button
        type="button"
        disabled={pending}
        onClick={() => {
          if (confirmQuestion && !window.confirm(confirmQuestion)) return;
          startTransition(async () => {
            const result = await action();
            setError(result?.error ?? null);
          });
        }}
        className={`h-12 w-full rounded-full bg-white text-sm font-bold shadow-sm disabled:opacity-60 ${danger ? "text-loss" : "text-ink"}`}
      >
        {pending ? pendingLabel : label}
      </button>
      {error && (
        <p
          role="alert"
          className="rounded-xl bg-loss/10 px-3 py-2 text-sm font-semibold text-loss"
        >
          {error}
        </p>
      )}
    </div>
  );
}
