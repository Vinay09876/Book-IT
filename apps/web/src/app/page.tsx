import { SEAT_HOLD_MINUTES } from "@bookit/shared";

export default function Home() {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col items-center justify-center gap-4 px-6 py-24 text-center">
      <p className="rounded-full border border-current/15 px-3 py-1 text-xs uppercase tracking-widest opacity-70">
        Coming soon
      </p>
      <h1 className="text-4xl font-semibold tracking-tight sm:text-5xl">Book movie tickets near you</h1>
      <p className="max-w-xl text-lg opacity-70">
        Pick your seats, pay securely and get your ticket instantly. Seats are held for{" "}
        {SEAT_HOLD_MINUTES} minutes while you pay.
      </p>
    </main>
  );
}
