import type { Metadata } from "next";
import { Suspense } from "react";
import { Scanner } from "./Scanner";

export const metadata: Metadata = { title: "Scan tickets" };

export default function ScanPage() {
  return (
    <main className="mx-auto flex w-full max-w-xl flex-col gap-5 px-4 py-6 sm:px-6 sm:py-10">
      <Suspense fallback={<div className="h-96 animate-pulse rounded-2xl bg-panel" />}>
        <Scanner />
      </Suspense>
    </main>
  );
}
