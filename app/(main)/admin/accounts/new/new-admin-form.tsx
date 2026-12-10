"use client";

import { useActionState } from "react";
import { createAdmin, type PasswordState } from "../actions";
import { AdminFields } from "../admin-fields";
import { PasswordHandoff } from "../password-handoff";

const initialState: PasswordState = { error: null, handoff: null };

export function NewAdminForm({
  leagues,
}: {
  leagues: { id: number; name: string }[];
}) {
  const [state, formAction, pending] = useActionState(
    createAdmin,
    initialState,
  );

  if (state.handoff) return <PasswordHandoff handoff={state.handoff} isNew />;

  return (
    <form
      action={formAction}
      className="space-y-4 rounded-2xl bg-white p-4 shadow-sm"
    >
      <AdminFields leagues={leagues} />
      <p className="text-xs text-muted">
        The app makes a temporary password for them. You&apos;ll see it once,
        on the next screen, to send to them privately.
      </p>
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
        {pending ? "Creating…" : "Create admin"}
      </button>
    </form>
  );
}
