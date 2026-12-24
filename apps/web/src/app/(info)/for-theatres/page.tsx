import type { Metadata } from "next";
import Link from "next/link";
import { BUSINESS } from "@/lib/business";

export const metadata: Metadata = {
  title: "For theatres: sell tickets online, free",
  description:
    "List your cinema on Book It for free. No commission, no setup or monthly fee: you keep 100% of the ticket price, paid weekly. Live seat maps, counter sales software and QR ticket scanning included.",
  alternates: { canonical: "/for-theatres" },
  openGraph: {
    title: "Sell your theatre’s tickets online, free | Book It",
    description: "You keep 100% of the ticket price, paid weekly. No commission, no setup fee, no monthly fee.",
  },
};

const phoneDigits = BUSINESS.supportPhone.replace(/\D/g, "");
const whatsapp = `https://wa.me/${phoneDigits}?text=${encodeURIComponent("Hi, I run a theatre and want to know more about selling tickets on Book It.")}`;

const PROMISES = [
  { big: "100%", small: "of the ticket price is yours" },
  { big: "₹0", small: "setup, monthly or commission" },
  { big: "Weekly", small: "payouts to your bank account" },
];

const FEATURES: { title: string; body: string }[] = [
  {
    title: "Your seats, exactly as they are",
    body: "Draw each screen’s seat layout once: rows, gaps, seat types (Classic, Premium, Recliner, Sofa) and their prices.",
  },
  {
    title: "Live seat map, no double booking",
    body: "Every seat is held for the customer while they pay. Online and counter sales share one seat map, so a seat can only be sold once.",
  },
  {
    title: "Free software for your ticket window",
    body: "Sell walk-in tickets from any phone or computer: cash, UPI or card, with an on-screen QR ticket. No convenience fee for counter customers.",
  },
  {
    title: "QR ticket scanning at the gate",
    body: "Your staff scan tickets with their phone camera. Each ticket gets in only once.",
  },
  {
    title: "Prices that rise as seats fill (optional)",
    body: "For big releases, set prices to go up automatically after a share of seats is sold, with a maximum you choose.",
  },
  {
    title: "Sales reports and a daily email",
    body: "See every booking, online and counter, by show and by day. A summary reaches your inbox at 8 AM every morning.",
  },
  {
    title: "Staff accounts",
    body: "Add up to 20 staff by email. They can sell at the counter and scan tickets, but can’t see your money or change prices.",
  },
  {
    title: "Cancellations handled for you",
    body: "If you cancel a show, every online customer is refunded automatically and told by email.",
  },
];

const STEPS: { title: string; body: string }[] = [
  {
    title: "Apply in 5 minutes",
    body: "Sign in with your email or Google and tell us your theatre’s name, address and phone number. GST number is optional.",
  },
  {
    title: "We check and approve",
    body: "We review every theatre, usually within 2 working days. Meanwhile, set up your screens. We can help you do it.",
  },
  {
    title: "Add shows and start selling",
    body: "Pick the movie, times and prices. Your shows appear to customers in your city straight away.",
  },
];

const FAQ: { q: string; a: string }[] = [
  {
    q: "How does Book It make money if it’s free for me?",
    a: "The customer pays a small convenience fee per ticket on online bookings. That fee is Book It’s income, and it also pays the payment gateway charges. You get the full ticket price.",
  },
  {
    q: "When and how do I get paid?",
    a: "Online payments are collected through Razorpay, an RBI-regulated payment gateway. Every week we transfer the full ticket amount for the previous week’s shows (Monday to Sunday) to your bank account. Your Partner Panel shows each payout, the bookings in it and the bank reference number.",
  },
  {
    q: "Do I have to stop selling at my counter or on other apps?",
    a: "No. Keep selling the way you do today. You decide which shows to put on Book It. If you use our counter software, walk-in and online sales can never clash.",
  },
  {
    q: "What do I need to get started?",
    a: "A phone or computer with internet, an email address, and a bank account for payouts. No special hardware: scanning works with any smartphone camera.",
  },
  {
    q: "Can I change prices or cancel a show?",
    a: "Yes, any time before the show. Tickets already sold keep the price the customer paid. If you cancel, online customers are refunded automatically.",
  },
  {
    q: "Is there a contract or lock-in?",
    a: "No. You can pause your shows or leave whenever you want. Money for tickets already sold is still paid to you.",
  },
];

export default function ForTheatresPage() {
  return (
    <main className="flex flex-1 flex-col">
      {/* hero */}
      <section className="border-b border-line bg-gradient-to-b from-panel to-ink">
        <div className="mx-auto flex max-w-5xl flex-col gap-6 px-4 py-14 sm:px-6 sm:py-20">
          <p className="text-sm font-semibold tracking-wider text-accent-soft uppercase">Book It for theatres</p>
          <h1 className="max-w-3xl font-display text-4xl leading-tight font-semibold text-white sm:text-5xl">
            Sell your tickets online. Keep every rupee of the ticket price.
          </h1>
          <p className="max-w-2xl text-lg leading-relaxed text-fg2">
            List your cinema on Book It for free. Customers in your city book seats from their phone and pay by UPI or card.
            You get 100% of the ticket price in your bank account every week, plus free software for your ticket window.
          </p>
          <div className="flex flex-wrap gap-3">
            <Link
              href="/partner/apply"
              className="flex min-h-12 items-center rounded-xl bg-accent px-6 font-semibold text-on-accent hover:bg-accent-soft"
            >
              Register your theatre
            </Link>
            <a
              href={whatsapp}
              target="_blank"
              rel="noopener noreferrer"
              className="flex min-h-12 items-center rounded-xl border border-edge px-6 font-semibold text-fg hover:border-accent hover:text-white"
            >
              Talk to us on WhatsApp
            </a>
          </div>
          <dl className="mt-4 grid gap-3 sm:grid-cols-3">
            {PROMISES.map((p) => (
              <div key={p.big} className="flex flex-col gap-1 rounded-2xl border border-edge bg-panel/70 p-5">
                <dt className="sr-only">{p.small}</dt>
                <dd className="font-display text-3xl font-semibold text-white">{p.big}</dd>
                <dd className="text-sm text-fg2">{p.small}</dd>
              </div>
            ))}
          </dl>
        </div>
      </section>

      {/* features */}
      <section aria-labelledby="features-h" className="mx-auto flex w-full max-w-5xl flex-col gap-6 px-4 py-14 sm:px-6">
        <h2 id="features-h" className="font-display text-2xl font-semibold text-white sm:text-3xl">
          Everything you need to sell seats
        </h2>
        <ul className="grid gap-4 sm:grid-cols-2">
          {FEATURES.map((f) => (
            <li key={f.title} className="flex flex-col gap-2 rounded-2xl border border-edge bg-panel p-5">
              <h3 className="font-semibold text-white">{f.title}</h3>
              <p className="text-sm leading-relaxed text-fg2">{f.body}</p>
            </li>
          ))}
        </ul>
      </section>

      {/* steps */}
      <section aria-labelledby="steps-h" className="border-y border-line bg-panel/60">
        <div className="mx-auto flex max-w-5xl flex-col gap-6 px-4 py-14 sm:px-6">
          <h2 id="steps-h" className="font-display text-2xl font-semibold text-white sm:text-3xl">
            Start selling in 3 steps
          </h2>
          <ol className="grid gap-4 sm:grid-cols-3">
            {STEPS.map((s, i) => (
              <li key={s.title} className="flex flex-col gap-2 rounded-2xl border border-edge bg-ink p-5">
                <span
                  aria-hidden="true"
                  className="flex h-9 w-9 items-center justify-center rounded-full bg-accent/15 font-display font-semibold text-accent-soft"
                >
                  {i + 1}
                </span>
                <h3 className="font-semibold text-white">{s.title}</h3>
                <p className="text-sm leading-relaxed text-fg2">{s.body}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {/* faq */}
      <section aria-labelledby="faq-h" className="mx-auto flex w-full max-w-3xl flex-col gap-4 px-4 py-14 sm:px-6">
        <h2 id="faq-h" className="font-display text-2xl font-semibold text-white sm:text-3xl">
          Questions theatre owners ask
        </h2>
        {FAQ.map((f) => (
          <details key={f.q} className="group rounded-2xl border border-edge bg-panel p-5 open:border-accent/50">
            <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-4 font-semibold text-white">
              {f.q}
              <span aria-hidden="true" className="text-accent-soft transition-transform group-open:rotate-45">
                +
              </span>
            </summary>
            <p className="pt-2 leading-relaxed text-fg2">{f.a}</p>
          </details>
        ))}
      </section>

      {/* final call */}
      <section className="mx-auto mb-14 flex w-full max-w-5xl flex-col items-start gap-4 rounded-3xl border border-accent/40 bg-gradient-to-br from-raised to-panel px-6 py-10 sm:px-10">
        <h2 className="font-display text-2xl font-semibold text-white sm:text-3xl">Ready to fill more seats?</h2>
        <p className="max-w-2xl text-fg2">
          Register in 5 minutes, or call or WhatsApp us on{" "}
          <a href={`tel:+${phoneDigits}`} className="font-semibold text-fg underline">
            {BUSINESS.supportPhone}
          </a>{" "}
          and we’ll help you set up, free. Email:{" "}
          <a href={`mailto:${BUSINESS.supportEmail}`} className="font-semibold text-fg underline">
            {BUSINESS.supportEmail}
          </a>
          .
        </p>
        <Link
          href="/partner/apply"
          className="flex min-h-12 items-center rounded-xl bg-accent px-6 font-semibold text-on-accent hover:bg-accent-soft"
        >
          Register your theatre
        </Link>
      </section>
    </main>
  );
}
