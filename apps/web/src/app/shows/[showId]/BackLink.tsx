"use client";

import Link from "next/link";
import { seatBackHandled } from "./seat-back";

/** Header back arrow: returns to seat selection while seats are held, otherwise to showtimes. */
export function BackLink({ href }: { href: string }) {
  return (
    <Link
      href={href}
      onClick={(e) => {
        if (seatBackHandled()) e.preventDefault();
      }}
      aria-label="Back"
      className="flex size-11 shrink-0 items-center justify-center rounded-full text-white hover:bg-raised"
    >
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
        <path d="m15 18-6-6 6-6" />
      </svg>
    </Link>
  );
}
