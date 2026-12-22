import type { TheatreStatus } from "@bookit/shared";

const STYLE: Record<TheatreStatus, [string, string]> = {
  pending: ["Waiting for approval", "border-warn/40 text-warn-fg"],
  active: ["Live", "border-emerald-400/40 text-emerald-300"],
  suspended: ["Paused", "border-red-400/40 text-red-300"],
};

export function StatusBadge({ status }: { status: TheatreStatus }) {
  const [label, cls] = STYLE[status];
  return <span className={`shrink-0 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${cls}`}>{label}</span>;
}
