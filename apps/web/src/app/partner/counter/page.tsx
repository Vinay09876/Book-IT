import type { Metadata } from "next";
import { Suspense } from "react";
import { CounterView } from "./CounterView";

export const metadata: Metadata = { title: "Sell tickets" };

export default function CounterPage() {
  return (
    <main className="mx-auto flex w-full max-w-6xl flex-col gap-5 px-4 py-6 sm:px-6 sm:py-10">
      <Suspense fallback={<div className="h-96 animate-pulse rounded-2xl bg-panel" />}>
        <CounterView />
      </Suspense>
    </main>
  );
}
