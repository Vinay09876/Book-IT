import type { Metadata } from "next";
import { Suspense } from "react";
import { ScheduleForm } from "./ScheduleForm";

export const metadata: Metadata = { title: "Schedule shows" };

export default function NewShowsPage() {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-col gap-6 px-4 py-8 sm:px-6 sm:py-10">
      <Suspense fallback={<div className="h-96 animate-pulse rounded-2xl bg-panel" />}>
        <ScheduleForm />
      </Suspense>
    </main>
  );
}
