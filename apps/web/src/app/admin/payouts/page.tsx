import type { Metadata } from "next";
import { Suspense } from "react";
import { AdminPayouts } from "./AdminPayouts";

export const metadata: Metadata = { title: "Payouts" };

export default function Page() {
  return (
    <main className="mx-auto flex w-full max-w-4xl flex-col gap-6 px-4 py-6 sm:px-6 sm:py-8">
      <Suspense fallback={<div className="h-96 animate-pulse rounded-2xl bg-panel" />}>
        <AdminPayouts />
      </Suspense>
    </main>
  );
}
