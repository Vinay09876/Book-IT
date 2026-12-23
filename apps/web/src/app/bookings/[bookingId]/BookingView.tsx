"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { formatPaise, type BookingDetails } from "@bookit/shared";
import { TicketQr } from "@/components/TicketQr";
import { formatDay, formatTime } from "@/lib/format";
import { API_URL, loginHref, useSession } from "@/lib/session";

type Load = { state: "loading" } | { state: "missing" } | { state: "error" } | { state: "ok"; booking: BookingDetails };

/** A booking is personal: it is fetched in the browser with the login cookie, never cached on the server. */
export function BookingView({ bookingId }: { bookingId: string }) {
  const { status, user } = useSession();
  const [load, setLoad] = useState<Load>({ state: "loading" });

  const fetchBooking = useCallback(async () => {
    try {
      const res = await fetch(`${API_URL}/bookings/${bookingId}`, { credentials: "include", cache: "no-store" });
      if (res.status === 404 || res.status === 401) return setLoad({ state: "missing" });
      if (!res.ok) return setLoad({ state: "error" });
      setLoad({ state: "ok", booking: (await res.json()) as BookingDetails });
    } catch {
      setLoad({ state: "error" });
    }
  }, [bookingId]);

  useEffect(() => {
    if (status !== "ready" || !user) return;
    const t = setTimeout(() => void fetchBooking(), 0);
    return () => clearTimeout(t);
  }, [status, user, fetchBooking]);

  // Payment still being confirmed (e.g. waiting for the webhook): check again shortly.
  const pending = load.state === "ok" && load.booking.status === "pending";
  useEffect(() => {
    if (!pending) return;
    const t = setInterval(() => void fetchBooking(), 3000);
    return () => clearInterval(t);
  }, [pending, fetchBooking]);

  if (status === "ready" && !user)
    return (
      <Notice title="Sign in to see this booking">
        <Link href={loginHref(`/bookings/${bookingId}`)} className="font-semibold text-accent-soft">
          Sign in
        </Link>
      </Notice>
    );
  if (load.state === "loading" || status === "loading") return <div className="h-96 animate-pulse rounded-2xl bg-panel" />;
  if (load.state === "missing") return <Notice title="Booking not found">It may belong to a different account.</Notice>;
  if (load.state === "error")
    return (
      <Notice title="Couldn't load your booking">
        <button type="button" onClick={() => void fetchBooking()} className="font-semibold text-accent-soft">
          Try again
        </button>
      </Notice>
    );

  const b = load.booking;
  const backHref = `/${b.city.slug}/movies/${b.movie.slug}`;
  const showCancelled = b.show.status === "cancelled";
  const banner = {
    confirmed: { tone: "ok", title: "Booking confirmed", text: "Show this code at the theatre entrance." },
    pending: { tone: "wait", title: "Confirming your payment…", text: "This usually takes a few seconds. Don't pay again." },
    refunded: showCancelled
      ? {
          tone: "bad",
          title: "Show cancelled: payment refunded",
          text: "The theatre cancelled this show. Your full payment, including the convenience fee, is refunded to your account (5–7 working days).",
        }
      : {
          tone: "bad",
          title: "Seats were taken: payment refunded",
          text: "Someone got these seats just before your payment completed. The full amount is refunded to your account (5–7 working days).",
        },
    failed: {
      tone: "bad",
      title: "Booking failed",
      text: "Your payment couldn't be matched to seats. If money was debited, it is refunded automatically within 5–7 working days.",
    },
    expired: { tone: "bad", title: "Booking expired", text: "The seat hold ran out before payment. No money was taken." },
    cancelled: showCancelled
      ? {
          tone: "bad",
          title: "Show cancelled: refund on its way",
          text: "The theatre cancelled this show. We're refunding your full payment, including the convenience fee. It usually reaches your account in 5–7 working days.",
        }
      : { tone: "bad", title: "Booking cancelled", text: "" },
  }[b.status];

  return (
    <div className="flex flex-col gap-5">
      <div
        className={`rounded-2xl border p-5 ${
          banner.tone === "ok" ? "border-emerald-400/40 bg-emerald-400/10" : banner.tone === "wait" ? "border-accent/40 bg-accent/10" : "border-warn/40 bg-warn/10"
        }`}
        role="status"
      >
        <h1 className="font-display text-2xl font-semibold text-white">{banner.title}</h1>
        {banner.text && <p className="mt-1 text-sm text-fg2">{banner.text}</p>}
      </div>

      <article className="overflow-hidden rounded-2xl border border-edge bg-panel">
        <div className="flex flex-col gap-1 p-5">
          <h2 className="font-display text-xl font-semibold text-white">{b.movie.title}</h2>
          <p className="text-sm text-fg2">
            {b.show.language} · {b.show.format}
            {b.movie.certificate ? ` · ${b.movie.certificate}` : ""}
          </p>
        </div>
        <dl className="grid grid-cols-2 gap-x-4 gap-y-4 border-t border-dashed border-edge p-5 text-sm">
          <Item label="Date">{formatDay(b.show.startsAt)}</Item>
          <Item label="Time">{formatTime(b.show.startsAt)}</Item>
          <Item label="Theatre" wide>
            {b.theatre.name}
            <span className="block text-xs text-muted">{b.theatre.address}</span>
          </Item>
          <Item label="Screen">{b.show.screen}</Item>
          <Item label={`Seats (${b.seatIds.length})`}>{b.seatIds.join(", ")}</Item>
        </dl>
        {b.status === "confirmed" && b.ticketCode && (
          <div className="flex flex-col items-center gap-3 border-t border-dashed border-edge bg-raised/50 p-5">
            <TicketQr ticketCode={b.ticketCode} className="size-52 rounded-xl" />
            <div className="flex flex-col items-center gap-0.5">
              <span className="text-xs tracking-wider text-muted uppercase">Booking code</span>
              <span className="font-mono text-2xl font-bold tracking-[0.25em] text-white">{b.ticketCode}</span>
            </div>
            <span className="text-center text-xs text-muted">
              Show this QR code at the entrance. Turn your screen brightness up.
            </span>
          </div>
        )}
        <dl className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1.5 border-t border-edge p-5 text-sm">
          <dt className="text-fg2">Tickets</dt>
          <dd className="text-right text-fg">{formatPaise(b.ticketAmountPaise)}</dd>
          <dt className="text-fg2">Convenience fee</dt>
          <dd className="text-right text-fg">{formatPaise(b.convenienceFeePaise)}</dd>
          <dt className="font-semibold text-white">{b.status === "confirmed" ? "Paid" : "Amount"}</dt>
          <dd className="text-right font-semibold text-white">{formatPaise(b.totalPaise)}</dd>
          {b.paymentId && (
            <>
              <dt className="text-xs text-muted">Payment ID</dt>
              <dd className="text-right font-mono text-xs text-muted">{b.paymentId}</dd>
            </>
          )}
        </dl>
      </article>

      <Link
        href="/bookings"
        className="flex min-h-12 items-center justify-center rounded-xl bg-raised font-semibold text-white hover:bg-edge"
      >
        My bookings
      </Link>
      <Link
        href={b.status === "confirmed" ? `/${b.city.slug}` : backHref}
        className="flex min-h-12 items-center justify-center rounded-xl border border-edge font-semibold text-fg hover:border-accent"
      >
        {b.status === "confirmed" ? "Browse more movies" : "Pick seats again"}
      </Link>
    </div>
  );
}

function Item({ label, wide, children }: { label: string; wide?: boolean; children: React.ReactNode }) {
  return (
    <div className={wide ? "col-span-2" : ""}>
      <dt className="text-xs text-muted">{label}</dt>
      <dd className="mt-0.5 font-medium text-white">{children}</dd>
    </div>
  );
}

function Notice({ title, children }: { title: string; children?: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-2 rounded-2xl border border-edge bg-panel p-6">
      <h1 className="font-display text-xl font-semibold text-white">{title}</h1>
      {children && <div className="text-sm text-fg2">{children}</div>}
    </div>
  );
}
