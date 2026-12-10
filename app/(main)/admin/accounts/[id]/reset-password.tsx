"use client";

import { startTransition, useActionState } from "react";
import type { PasswordState } from "../actions";
import { PasswordHandoff } from "../password-handoff";

const initialState: PasswordState = { error: null, handoff: null };

export function ResetPassword({
  action,
  name,
}: {
  action: (prev: PasswordState) => Promise<PasswordState>; // resetAdminPassword with the admin bound
  name: string;
}) {
  const [state, run, pending] = useActionState(action, initialState);

  if (state.handoff)
    return <PasswordHandoff handoff={state.handoff} isNew={false} />;

  return (
    <div className="space-y-2">
      <button
        type="button"
        disabled={pending}
        onClick={() => {
          const question = `Reset ${name}'s password? They'll be logged out everywhere and get a new temporary password.`;
          if (window.confirm(question)) startTransition(() => run());
        }}
        className="h-12 w-full rounded-full bg-white text-sm font-bold shadow-sm disabled:opacity-60"
      >
        {pending ? "Resetting…" : "Reset password"}
      </button>
      {state.error && (
        <p
          role="alert"
          className="rounded-xl bg-loss/10 px-3 py-2 text-sm font-semibold text-loss"
        >
          {state.error}
        </p>
      )}
    </div>
  );
}
