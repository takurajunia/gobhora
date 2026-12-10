"use client";

import { useActionState } from "react";
import { changePassword, type ChangePasswordState } from "./actions";

const initialState: ChangePasswordState = { error: null };
const field =
  "mt-1 h-[52px] w-full rounded-[14px] border border-line bg-white px-4 text-base outline-none focus:border-brand";

export function PasswordForm({ temporary }: { temporary: boolean }) {
  const [state, formAction, pending] = useActionState(
    changePassword,
    initialState,
  );

  return (
    <form action={formAction} className="space-y-4">
      <label className="block">
        <span className="text-sm font-semibold">
          {temporary ? "Temporary password" : "Current password"}
        </span>
        <input
          name="current"
          type="password"
          required
          autoComplete="current-password"
          className={field}
        />
      </label>
      <label className="block">
        <span className="text-sm font-semibold">New password</span>
        <input
          name="next"
          type="password"
          required
          minLength={8}
          maxLength={128}
          autoComplete="new-password"
          className={field}
        />
        <span className="mt-1 block text-xs text-muted">
          At least 8 characters. A short sentence is easy to remember and hard
          to guess.
        </span>
      </label>
      <label className="block">
        <span className="text-sm font-semibold">New password again</span>
        <input
          name="repeat"
          type="password"
          required
          minLength={8}
          maxLength={128}
          autoComplete="new-password"
          className={field}
        />
      </label>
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
        {pending ? "Saving…" : "Save password"}
      </button>
    </form>
  );
}
