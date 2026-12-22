import type { Metadata } from "next";
import { Suspense } from "react";
import { ApplyForm } from "./ApplyForm";

export const metadata: Metadata = { title: "Register your theatre" };

export default function ApplyPage() {
  return (
    <main className="mx-auto flex w-full max-w-2xl flex-col gap-6 px-4 py-8 sm:px-6 sm:py-10">
      <div className="flex flex-col gap-2">
        <h1 className="font-display text-3xl font-semibold text-white">Register your theatre</h1>
        <p className="text-fg2">
          We review every theatre before its shows go on sale, usually within 2 working days. You can set up your screens
          while you wait.
        </p>
      </div>
      <Suspense fallback={<div className="h-96 animate-pulse rounded-2xl bg-panel" />}>
        <ApplyForm />
      </Suspense>
    </main>
  );
}
