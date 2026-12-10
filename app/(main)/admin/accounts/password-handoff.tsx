"use client";

import { useState } from "react";
import Link from "next/link";
import { KeyRound } from "lucide-react";
import { displayPhone } from "@/lib/auth/phone";
import type { Handoff } from "./actions";

// Shown once, right after the account is created or the password reset. Nothing stores it.
export function PasswordHandoff({ handoff, isNew }: { handoff: Handoff; isNew: boolean }) {
  const [copy, setCopy] = useState<"idle" | "copied" | "failed">("idle");
  const phone = displayPhone(handoff.phone);

  // Built when tapped, so it uses whichever address the site is open on
  const message = () =>
    [
      `Hi ${handoff.name}, ${isNew ? "here's your GoBhora admin login" : "your GoBhora admin password has been reset"}.`,
      `Log in at: ${window.location.origin}/admin/login`,
      `Phone: ${phone}`,
      `Temporary password: ${handoff.password}`,
      "You'll choose your own password when you log in.",
    ].join("\n");

  // Copying needs https, so it can fail on the dev server opened from a phone
  function copyMessage() {
    if (!navigator.clipboard) {
      setCopy("failed");
      return;
    }
    navigator.clipboard
      .writeText(message())
      .then(() => setCopy("copied"))
      .catch(() => setCopy("failed"));
  }

  return (
    <section className="space-y-4 rounded-2xl bg-white p-4 shadow-sm">
      <div className="flex items-center gap-2 text-win">
        <KeyRound aria-hidden className="size-5" />
        <h2 className="font-bold">
          {isNew ? `${handoff.name} can now log in` : `New password for ${handoff.name}`}
        </h2>
      </div>
      <p className="text-sm text-muted">
        Send these to {handoff.name} privately. This is the only time the
        password is shown. It works once: they&apos;ll choose their own when
        they log in.
      </p>

      <dl className="space-y-2 rounded-xl bg-surface p-3">
        <div>
          <dt className="text-xs text-muted">Phone</dt>
          <dd className="font-semibold">{phone}</dd>
        </div>
        <div>
          <dt className="text-xs text-muted">Temporary password</dt>
          <dd className="font-mono text-2xl font-bold tracking-wider select-all">
            {handoff.password}
          </dd>
        </div>
      </dl>

      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={() =>
            window.open(
              `https://wa.me/${handoff.phone}?text=${encodeURIComponent(message())}`,
              "_blank",
              "noopener",
            )
          }
          className="h-12 rounded-full bg-win text-sm font-bold text-white"
        >
          Send on WhatsApp
        </button>
        <button
          type="button"
          onClick={copyMessage}
          className="h-12 rounded-full bg-surface text-sm font-bold"
        >
          {copy === "copied" ? "Copied ✓" : "Copy message"}
        </button>
      </div>
      {copy === "failed" && (
        <p className="text-xs text-loss">
          This browser won&apos;t copy here. Press and hold the password to copy it.
        </p>
      )}

      <Link
        href="/admin/accounts"
        className="flex h-12 items-center justify-center rounded-full bg-brand text-sm font-bold text-white"
      >
        Done
      </Link>
    </section>
  );
}
