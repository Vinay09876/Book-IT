import type { ReactNode } from "react";
import { BUSINESS, isPlaceholder } from "@/lib/business";

/** A business detail; placeholders not filled in yet are highlighted so they're easy to spot. */
export function Fill({ value }: { value: string }) {
  if (!isPlaceholder(value)) return <>{value}</>;
  return (
    <mark className="rounded bg-warn/15 px-1 text-warn-fg" title="Placeholder: fill in apps/web/src/lib/business.ts">
      {value}
    </mark>
  );
}

/** Page frame for the policies and company pages. */
export function InfoPage({
  title,
  intro,
  updated = false,
  children,
}: {
  title: string;
  intro?: ReactNode;
  /** Show "Last updated" (for policies). */
  updated?: boolean;
  children: ReactNode;
}) {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-8 px-4 py-10 sm:px-6 sm:py-14">
      <header className="flex flex-col gap-3">
        <h1 className="font-display text-3xl font-semibold text-white sm:text-4xl">{title}</h1>
        {updated && <p className="text-sm text-muted">Last updated: {BUSINESS.policiesUpdated}</p>}
        {intro && <p className="leading-relaxed text-fg2">{intro}</p>}
      </header>
      <div className="flex flex-col gap-8">{children}</div>
    </main>
  );
}

/** A numbered or titled section of a policy. */
export function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-3">
      <h2 className="font-display text-xl font-semibold text-white">{title}</h2>
      <div className="flex flex-col gap-3 leading-relaxed text-fg2 [&_a]:text-accent-soft [&_a]:underline [&_li]:ml-5 [&_li]:list-disc [&_strong]:text-fg">
        {children}
      </div>
    </section>
  );
}
