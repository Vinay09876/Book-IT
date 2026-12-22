import { Suspense } from "react";
import { PartnerHome } from "./PartnerHome";

export default function PartnerPage() {
  return (
    <main className="mx-auto flex w-full max-w-4xl flex-col gap-8 px-4 py-8 sm:px-6 sm:py-10">
      <Suspense fallback={<div className="h-48 animate-pulse rounded-2xl bg-panel" />}>
        <PartnerHome />
      </Suspense>
    </main>
  );
}
