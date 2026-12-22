import type { Metadata } from "next";
import { Suspense } from "react";
import { SalesView } from "./SalesView";

export const metadata: Metadata = { title: "Sales" };

export default function SalesPage() {
  return (
    <main className="mx-auto flex w-full max-w-4xl flex-col gap-6 px-4 py-8 sm:px-6 sm:py-10">
      <Suspense fallback={<div className="h-96 animate-pulse rounded-2xl bg-panel" />}>
        <SalesView />
      </Suspense>
    </main>
  );
}
