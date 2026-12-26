"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { STATEMENT_NAME, formatPaise, type PayInfo } from "@bookit/shared";
import { loadRazorpay, openRazorpay, type RazorpaySuccess } from "@/lib/razorpay";
import { API_URL } from "@/lib/session";

type View = "loading" | "ready" | "open" | "confirming" | "paid" | "closed" | "missing" | "error";

/** Opens the app on the ticket ("scheme" in apps/mobile/app.json). */
const appLink = (bookingId: string) => `bookit://bookings/${bookingId}`;

const TEXT: Record<Exclude<View, "ready" | "open">, [title: string, text: string]> = {
  loading: ["Opening payment…", ""],
  confirming: ["Payment received", "Confirming your seats…"],
  paid: ["Booking confirmed", "Your ticket is in the Book It app."],
  closed: ["This payment is closed", "The seats are no longer held. If you already paid, open My bookings in the app: you will have a ticket or a full refund."],
  missing: ["Payment not found", "Go back to the Book It app and try again."],
  error: ["Couldn’t load the payment", "Check your internet connection and try again."],
};

export function AppPayment({ orderId }: { orderId: string }) {
  const [view, setView] = useState<View>("loading");
  const [info, setInfo] = useState<PayInfo | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const started = useRef(false);
  const url = `${API_URL}/pay/${encodeURIComponent(orderId)}`;

  const finish = useCallback((bookingId: string) => {
    setView("paid");
    window.location.href = appLink(bookingId); // some browsers want a tap instead: the button below
  }, []);

  const start = useCallback(async () => {
    setView("loading");
    setMessage(null);
    try {
      const res = await fetch(url, { cache: "no-store" });
      if (res.status === 404) return setView("missing");
      if (!res.ok) return setView("error");
      const data = (await res.json()) as PayInfo;
      setInfo(data);
      if (data.state !== "open") return setView(data.state);

      await loadRazorpay();
      const rzp = openRazorpay({
        key: data.keyId,
        order_id: orderId,
        amount: data.amountPaise,
        currency: "INR",
        name: "Book It",
        description: data.description,
        theme: { color: "#5b8cff" },
        // Close the payment window when the seat hold runs out.
        timeout: Math.max(60, Math.floor((data.expiresAt - Date.now()) / 1000)),
        handler: async (paid: RazorpaySuccess) => {
          setView("confirming");
          try {
            const v = await fetch(`${url}/verify`, {
              method: "POST",
              headers: { "content-type": "application/json" },
              body: JSON.stringify(paid),
            });
            if (v.ok) return finish(data.bookingId);
            if (v.status === 409) return setView("closed"); // seats were lost: refunded
          } catch {
            /* offline: Razorpay also tells our server directly */
          }
          setMessage("We couldn’t confirm it here yet. Don’t pay again: check My bookings in the app in a minute.");
        },
        modal: {
          ondismiss: () => {
            setMessage("Payment not finished. Your seats are still held, so you can try again.");
            setView("ready");
          },
        },
      });
      rzp.on("payment.failed", (r) => setMessage(`Payment failed${r.error.description ? `: ${r.error.description}` : ""}. You can try again.`));
      setView("open");
      rzp.open();
    } catch {
      setView("error");
    }
  }, [url, orderId, finish]);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    setTimeout(() => void start(), 0);
  }, [start]);

  const [title, text] = view === "ready" || view === "open" ? ["Pay for your tickets", info?.description ?? ""] : TEXT[view];
  const primary = "flex min-h-12 items-center justify-center rounded-xl bg-accent px-6 font-semibold text-on-accent hover:bg-accent-soft";

  return (
    <div className="flex flex-col gap-4 rounded-2xl border border-edge bg-panel p-6">
      <div role="status" className="flex flex-col gap-1">
        <h1 className="font-display text-2xl font-semibold text-white">{title}</h1>
        {text && <p className="text-fg2">{text}</p>}
      </div>
      {message && <p className="text-sm text-warn-fg">{message}</p>}
      {view === "ready" && info && (
        <button type="button" onClick={() => void start()} className={primary}>
          Pay {formatPaise(info.amountPaise)}
        </button>
      )}
      {view === "error" && (
        <button type="button" onClick={() => void start()} className={primary}>
          Try again
        </button>
      )}
      {info && (view === "paid" || view === "closed" || view === "ready" || (view === "confirming" && message)) && (
        <a
          href={view === "paid" || view === "closed" ? appLink(info.bookingId) : "bookit://bookings"}
          className={view === "ready" ? "flex min-h-11 items-center justify-center font-semibold text-accent-soft" : primary}
        >
          Back to the app
        </a>
      )}
      {(view === "ready" || view === "open") && (
        <p className="text-xs text-muted">Your bank statement shows the payment as “{STATEMENT_NAME}” (Book It).</p>
      )}
    </div>
  );
}
