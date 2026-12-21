import type { ReactNode } from "react";

/**
 * A row that scrolls sideways on small screens (date picker, filter chips): edge to edge on
 * phones, no scroll bar drawn over the items, and a fade on the right hinting there's more.
 */
export function ScrollRow({
  as: Tag = "div",
  label,
  role,
  children,
}: {
  as?: "div" | "nav";
  label: string;
  role?: string;
  children: ReactNode;
}) {
  return (
    <div className="relative -mx-4 sm:mx-0">
      <Tag aria-label={label} role={role} className="no-scrollbar flex gap-2 overflow-x-auto px-4 py-1 sm:px-0">
        {children}
      </Tag>
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-y-0 right-0 w-10 bg-gradient-to-l from-ink sm:hidden"
      />
    </div>
  );
}
