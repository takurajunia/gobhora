"use client";

import { useActionState } from "react";
import { updateAdmin, type AccountFormState } from "../actions";
import { AdminFields } from "../admin-fields";

const initialState: AccountFormState = { error: null };

export function EditAdminForm({
  adminId,
  leagues,
  defaults,
  roleLocked,
}: {
  adminId: number;
  leagues: { id: number; name: string }[];
  defaults: {
    name: string;
    phone: string;
    role: "master" | "league";
    leagueId: number | null;
  };
  roleLocked: boolean;
}) {
  const [state, formAction, pending] = useActionState(
    updateAdmin,
    initialState,
  );

  return (
    <form
      action={formAction}
      className="space-y-4 rounded-2xl bg-white p-4 shadow-sm"
    >
      <input type="hidden" name="admin" value={adminId} />
      <AdminFields
        leagues={leagues}
        defaults={defaults}
        roleLocked={roleLocked}
      />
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
        {pending ? "Saving…" : "Save changes"}
      </button>
    </form>
  );
}
