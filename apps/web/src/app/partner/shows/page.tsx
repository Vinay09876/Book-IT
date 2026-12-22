import type { Metadata } from "next";
import { Suspense } from "react";
import { ShowsView } from "./ShowsView";

export const metadata: Metadata = { title: "Shows" };

export default function ShowsPage() {
  return (
    <main className="mx-auto flex w-full max-w-4xl flex-col gap-6 px-4 py-8 sm:px-6 sm:py-10">
      <Suspense fallback={<div className="h-96 animate-pulse rounded-2xl bg-panel" />}>
        <ShowsView />
      </Suspense>
    </main>
  );
}
