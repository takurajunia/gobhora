import { CircleCheck } from "lucide-react";

// The green message after an admin action redirects back to a list
export function SuccessNotice({ children }: { children: React.ReactNode }) {
  return (
    <p
      role="status"
      className="flex items-center gap-2 rounded-2xl bg-win/10 p-4 text-sm font-semibold text-win"
    >
      <CircleCheck aria-hidden className="size-5 shrink-0" />
      {children}
    </p>
  );
}
