import type { Metadata } from "next";
import { Suspense } from "react";
import { ScreenEditor } from "./ScreenEditor";

export const metadata: Metadata = { title: "Screen seats" };

export default function ScreenPage() {
  return (
    <main className="mx-auto flex w-full max-w-5xl flex-col gap-6 px-4 py-8 sm:px-6 sm:py-10">
      <Suspense fallback={<div className="h-96 animate-pulse rounded-2xl bg-panel" />}>
        <ScreenEditor />
      </Suspense>
    </main>
  );
}
