/** Transactional email via Resend's HTTP API (no SDK: keeps the Worker small). */
import { APP_TIMEZONE, formatPaise, OTP_MINUTES, STATEMENT_NAME, ticketQrPayload } from "@bookit/shared";
import { base64, qrPng } from "./qr-png";
import type { Bindings } from "./types";

/** Replies to any of our emails go here (Cloudflare Email Routing forwards it to the owner's inbox). */
const SUPPORT_EMAIL = "support@vinaycode.com";

interface Attachment {
  filename: string;
  content: string; // base64
  content_id?: string; // for inline images: <img src="cid:...">
}

async function send(env: Bindings, to: string, subject: string, html: string, text: string, attachments?: Attachment[]) {
  const dev = env.ENVIRONMENT === "development";
  // Test accounts (@example.com) can't receive mail: in development, deliver to Resend's test inbox.
  if (dev && to.endsWith("@example.com")) to = "delivered@resend.dev";
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { authorization: `Bearer ${env.RESEND_API_KEY}`, "content-type": "application/json" },
    body: JSON.stringify({
      from: env.EMAIL_FROM ?? "Book It <tickets@vinaycode.com>",
      reply_to: SUPPORT_EMAIL,
      to: [to],
      subject,
      html,
      text,
      ...(attachments ? { attachments } : {}),
    }),
  });
  if (!res.ok) console.error("Resend failed", res.status, await res.text());
  else if (dev) console.log(`[dev] email sent to ${to}: ${subject}`);
  return res.ok;
}

export const emailConfigured = (env: Bindings) => !!env.RESEND_API_KEY;

const esc = (s: string) => s.replace(/[&<>"']/g, (ch) => `&#${ch.charCodeAt(0)};`);
const LOGO = `<p style="font-size:20px;font-weight:700;margin:0 0 16px;color:#fff">Book<span style="color:#5b8cff">It</span></p>`;

export function sendLoginCode(env: Bindings, to: string, code: string) {
  return send(
    env,
    to,
    `${code} is your Book It login code`,
    `<div style="font-family:system-ui,sans-serif;max-width:420px;margin:auto;padding:24px;background:#070b14;color:#e6ecf8;border-radius:12px">
      ${LOGO}
      <p style="margin:0 0 8px">Your login code is</p>
      <p style="font-size:32px;font-weight:700;letter-spacing:6px;margin:0 0 16px;color:#fff">${code}</p>
      <p style="margin:0;color:#9aa8c4;font-size:13px">It expires in ${OTP_MINUTES} minutes. If you didn't try to sign in, ignore this email.</p>
    </div>`,
    `Your Book It login code is ${code}. It expires in ${OTP_MINUTES} minutes.`,
  );
}

export interface TicketEmail {
  to: string;
  name: string | null;
  bookingUrl: string;
  ticketCode: string;
  movieTitle: string;
  certificate: string | null;
  language: string;
  format: string;
  startsAt: Date;
  theatreName: string;
  theatreAddress: string;
  screenName: string;
  seatIds: string[];
  ticketAmountPaise: number;
  convenienceFeePaise: number;
  totalPaise: number;
}

const when = (d: Date) =>
  new Intl.DateTimeFormat("en-IN", {
    timeZone: APP_TIMEZONE,
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(d);

/** "Your tickets" email: details, inline QR code, and a link to the ticket page. */
export async function sendTicket(env: Bindings, t: TicketEmail) {
  const qr = base64(await qrPng(ticketQrPayload(t.ticketCode)));
  const seats = [...t.seatIds].sort().join(", ");
  const row = (label: string, value: string) =>
    `<tr><td style="padding:4px 0;color:#9aa8c4;font-size:13px;vertical-align:top;width:110px">${label}</td><td style="padding:4px 0;color:#fff;font-size:14px">${value}</td></tr>`;
  const html = `<div style="font-family:system-ui,sans-serif;max-width:460px;margin:auto;padding:24px;background:#070b14;color:#e6ecf8;border-radius:12px">
    ${LOGO}
    <p style="margin:0 0 4px;color:#9aa8c4;font-size:13px">Booking confirmed${t.name ? ` for ${esc(t.name)}` : ""}</p>
    <p style="margin:0 0 4px;font-size:22px;font-weight:700;color:#fff">${esc(t.movieTitle)}</p>
    <p style="margin:0 0 20px;color:#c9d3e6;font-size:13px">${[t.certificate, t.language, t.format].filter(Boolean).map((x) => esc(x!)).join(" · ")}</p>
    <div style="background:#fff;border-radius:12px;padding:12px;text-align:center;margin:0 0 8px">
      <img src="cid:ticket-qr" width="220" height="220" alt="Ticket QR code ${t.ticketCode}" style="display:block;margin:auto" />
    </div>
    <p style="margin:0 0 20px;text-align:center;font-size:20px;font-weight:700;letter-spacing:4px;color:#fff">${t.ticketCode}</p>
    <table style="width:100%;border-collapse:collapse;margin:0 0 16px">
      ${row("When", esc(when(t.startsAt)))}
      ${row("Theatre", `${esc(t.theatreName)}<br><span style="color:#9aa8c4;font-size:13px">${esc(t.theatreAddress)}</span>`)}
      ${row("Screen", esc(t.screenName))}
      ${row("Seats", `${esc(seats)} (${t.seatIds.length})`)}
      ${row("Tickets", formatPaise(t.ticketAmountPaise))}
      ${row("Convenience fee", formatPaise(t.convenienceFeePaise))}
      ${row("Total paid", `<b>${formatPaise(t.totalPaise)}</b>`)}
    </table>
    <a href="${t.bookingUrl}" style="display:block;text-align:center;background:#5b8cff;color:#06101f;font-weight:700;text-decoration:none;padding:12px;border-radius:10px">View ticket</a>
    <p style="margin:16px 0 0;color:#9aa8c4;font-size:12px">Show this QR code at the theatre entrance. Please arrive 15 minutes early.</p>
    <p style="margin:8px 0 0;color:#9aa8c4;font-size:12px">Your bank statement shows this payment as “${STATEMENT_NAME}” (Book It).</p>
  </div>`;
  const text = [
    `Booking confirmed: ${t.movieTitle}`,
    `Ticket code: ${t.ticketCode}`,
    `When: ${when(t.startsAt)}`,
    `Theatre: ${t.theatreName}, ${t.theatreAddress} (${t.screenName})`,
    `Seats: ${seats}`,
    `Total paid: ${formatPaise(t.totalPaise)}`,
    `Your bank statement shows this payment as "${STATEMENT_NAME}" (Book It).`,
    `View ticket: ${t.bookingUrl}`,
  ].join("\n");
  return send(env, t.to, `Your tickets: ${t.movieTitle}, ${when(t.startsAt)}`, html, text, [
    { filename: "ticket-qr.png", content: qr, content_id: "ticket-qr" },
  ]);
}

/** Seats couldn't be given after payment: tell the customer the money is on its way back. */
export function sendRefundNotice(env: Bindings, to: string, movieTitle: string, totalPaise: number, bookingUrl: string) {
  const html = `<div style="font-family:system-ui,sans-serif;max-width:460px;margin:auto;padding:24px;background:#070b14;color:#e6ecf8;border-radius:12px">
    ${LOGO}
    <p style="margin:0 0 8px;font-size:18px;font-weight:700;color:#fff">Your payment is being refunded</p>
    <p style="margin:0 0 16px;color:#c9d3e6;font-size:14px">The seats you picked for <b>${esc(movieTitle)}</b> were taken before your payment finished, so we couldn't confirm the booking. We've started a full refund of <b>${formatPaise(totalPaise)}</b>. It usually reaches your account in 5–7 working days.</p>
    <a href="${bookingUrl}" style="display:block;text-align:center;background:#5b8cff;color:#06101f;font-weight:700;text-decoration:none;padding:12px;border-radius:10px">View booking</a>
  </div>`;
  const text = `Your payment of ${formatPaise(totalPaise)} for ${movieTitle} is being refunded: the seats were taken before the payment finished. Refunds usually take 5–7 working days. ${bookingUrl}`;
  return send(env, to, `Refund started: ${movieTitle}`, html, text);
}

/** The theatre cancelled the show: every customer gets their full payment back. */
export function sendShowCancelled(
  env: Bindings,
  t: { to: string; movieTitle: string; theatreName: string; startsAt: Date; totalPaise: number; bookingUrl: string },
) {
  const html = `<div style="font-family:system-ui,sans-serif;max-width:460px;margin:auto;padding:24px;background:#070b14;color:#e6ecf8;border-radius:12px">
    ${LOGO}
    <p style="margin:0 0 8px;font-size:18px;font-weight:700;color:#fff">Your show was cancelled</p>
    <p style="margin:0 0 16px;color:#c9d3e6;font-size:14px"><b>${esc(t.theatreName)}</b> cancelled <b>${esc(t.movieTitle)}</b> on ${esc(when(t.startsAt))}. We're sorry. We've started a full refund of <b>${formatPaise(t.totalPaise)}</b>, including the convenience fee. It usually reaches your account in 5–7 working days.</p>
    <a href="${t.bookingUrl}" style="display:block;text-align:center;background:#5b8cff;color:#06101f;font-weight:700;text-decoration:none;padding:12px;border-radius:10px">View booking</a>
  </div>`;
  const text = `${t.theatreName} cancelled ${t.movieTitle} on ${when(t.startsAt)}. A full refund of ${formatPaise(t.totalPaise)} has been started and usually takes 5–7 working days. ${t.bookingUrl}`;
  return send(env, t.to, `Show cancelled, refund started: ${t.movieTitle}`, html, text);
}

/** You were added as staff: sign in with this email to scan tickets. */
export function sendStaffInvite(env: Bindings, to: string, theatreName: string, panelUrl: string) {
  if (!emailConfigured(env)) return Promise.resolve(false);
  const html = `<div style="font-family:system-ui,sans-serif;max-width:460px;margin:auto;padding:24px;background:#070b14;color:#e6ecf8;border-radius:12px">
    ${LOGO}
    <p style="margin:0 0 16px;color:#c9d3e6;font-size:14px">You've been added as staff at <b>${esc(theatreName)}</b> on Book It. Sign in with this email address (${esc(to)}) to see the shows and scan customers' tickets at the gate.</p>
    <a href="${panelUrl}" style="display:block;text-align:center;background:#5b8cff;color:#06101f;font-weight:700;text-decoration:none;padding:12px;border-radius:10px">Open the Partner Panel</a>
  </div>`;
  return send(env, to, `You're now staff at ${theatreName} on Book It`, html, `You've been added as staff at ${theatreName} on Book It. Sign in with ${to}: ${panelUrl}`);
}

/** Tell a theatre owner their theatre was approved (it can sell tickets) or suspended. */
export function sendTheatreStatus(
  env: Bindings,
  to: string,
  theatreName: string,
  status: "active" | "suspended" | "rejected",
  panelUrl: string,
) {
  if (!emailConfigured(env)) return Promise.resolve(false);
  const name = esc(theatreName);
  const { subject, body } = {
    active: {
      subject: `${theatreName} is approved on Book It`,
      body: `Good news: <b>${name}</b> is approved. Add your screens and schedule shows in the Partner Panel, and they will go on sale right away.`,
    },
    suspended: {
      subject: `${theatreName} is paused on Book It`,
      body: `<b>${name}</b> has been paused, so its shows aren't on sale. Please contact Book It support for details.`,
    },
    rejected: {
      subject: `Your Book It application for ${theatreName}`,
      body: `We couldn't approve <b>${name}</b> yet. Please contact Book It support and we'll tell you what's needed.`,
    },
  }[status];
  const html = `<div style="font-family:system-ui,sans-serif;max-width:460px;margin:auto;padding:24px;background:#070b14;color:#e6ecf8;border-radius:12px">
    ${LOGO}
    <p style="margin:0 0 16px;color:#c9d3e6;font-size:14px">${body}</p>
    <a href="${panelUrl}" style="display:block;text-align:center;background:#5b8cff;color:#06101f;font-weight:700;text-decoration:none;padding:12px;border-radius:10px">Open the Partner Panel</a>
  </div>`;
  return send(env, to, subject, html, `${subject}. Partner Panel: ${panelUrl}`);
}

const card = (inner: string) =>
  `<div style="font-family:system-ui,sans-serif;max-width:520px;margin:auto;padding:24px;background:#070b14;color:#e6ecf8;border-radius:12px">${LOGO}${inner}</div>`;
const button = (href: string, label: string) =>
  `<a href="${href}" style="display:block;text-align:center;background:#5b8cff;color:#06101f;font-weight:700;text-decoration:none;padding:12px;border-radius:10px">${label}</a>`;

/** Security notice: payouts will now go to a different bank account. */
export function sendBankChanged(env: Bindings, to: string, theatreName: string, last4: string, panelUrl: string) {
  if (!emailConfigured(env)) return Promise.resolve(false);
  const html = card(`<p style="margin:0 0 16px;color:#c9d3e6;font-size:14px">The payout bank account for <b>${esc(theatreName)}</b> was changed to an account ending <b>${esc(last4)}</b>. Your weekly payouts will go there from now on.</p>
    <p style="margin:0 0 16px;color:#c9d3e6;font-size:14px">If you didn't make this change, contact Book It support right away.</p>${button(panelUrl, "Open the Partner Panel")}`);
  return send(env, to, `Payout bank account changed: ${theatreName}`, html, `The payout bank account for ${theatreName} was changed to an account ending ${last4}. If this wasn't you, contact Book It support right away.`);
}

/** The weekly payout was sent. */
export function sendPayoutSent(
  env: Bindings,
  t: { to: string; theatreName: string; weekLabel: string; amountPaise: number; tickets: number; reference: string; last4: string; panelUrl: string },
) {
  if (!emailConfigured(env)) return Promise.resolve(false);
  const html = card(`<p style="margin:0 0 8px;font-size:18px;font-weight:700;color:#fff">Payout sent: ${formatPaise(t.amountPaise)}</p>
    <p style="margin:0 0 16px;color:#c9d3e6;font-size:14px">For <b>${esc(t.theatreName)}</b>, shows of ${esc(t.weekLabel)} (${t.tickets} tickets). Sent to the account ending ${esc(t.last4)}, bank reference <b>${esc(t.reference)}</b>. It usually shows in your account within a working day.</p>
    ${button(t.panelUrl, "See payouts")}`);
  return send(env, t.to, `Payout sent: ${formatPaise(t.amountPaise)} for ${t.theatreName}`, html, `Payout of ${formatPaise(t.amountPaise)} sent for ${t.theatreName}, shows of ${t.weekLabel}. Reference ${t.reference}, account ending ${t.last4}.`);
}

export interface DailyReport {
  to: string;
  theatreName: string;
  dateLabel: string; // yesterday, e.g. "Tue, 22 Dec"
  yesterday: { shows: number; tickets: number; amountPaise: number; checkedIn: number };
  today: { time: string; movie: string; screen: string; sold: number; capacity: number }[];
  panelUrl: string;
}

/** Morning email to a theatre owner: yesterday's sales and today's shows. */
export function dailyReportEmail(r: DailyReport) {
  const y = r.yesterday;
  const stat = (label: string, value: string) =>
    `<td style="padding:8px;background:#0e1526;border-radius:8px;text-align:center"><div style="font-size:18px;font-weight:700;color:#fff">${value}</div><div style="font-size:12px;color:#9aa8c4">${label}</div></td>`;
  const rows = r.today
    .map(
      (s) =>
        `<tr><td style="padding:6px 0;width:72px;color:#fff;font-size:14px;white-space:nowrap">${esc(s.time)}</td><td style="padding:6px 8px;color:#c9d3e6;font-size:14px">${esc(s.movie)}<br><span style="color:#9aa8c4;font-size:12px">${esc(s.screen)}</span></td><td style="padding:6px 0;color:#fff;font-size:14px;text-align:right;white-space:nowrap">${s.sold} / ${s.capacity}</td></tr>`,
    )
    .join("");
  const html = card(`<p style="margin:0 0 4px;color:#9aa8c4;font-size:13px">Daily report</p>
    <p style="margin:0 0 16px;font-size:20px;font-weight:700;color:#fff">${esc(r.theatreName)}</p>
    <p style="margin:0 0 8px;color:#c9d3e6;font-size:14px;font-weight:600">Yesterday, ${esc(r.dateLabel)}</p>
    ${
      y.shows
        ? `<table style="width:100%;border-collapse:separate;border-spacing:6px;margin:0 -6px 16px"><tr>${stat("tickets", String(y.tickets))}${stat("ticket sales", formatPaise(y.amountPaise))}${stat("came in", String(y.checkedIn))}</tr></table>`
        : `<p style="margin:0 0 16px;color:#9aa8c4;font-size:14px">No shows.</p>`
    }
    <p style="margin:0 0 8px;color:#c9d3e6;font-size:14px;font-weight:600">Today's shows</p>
    ${rows ? `<table style="width:100%;border-collapse:collapse;margin:0 0 16px">${rows}</table>` : `<p style="margin:0 0 16px;color:#9aa8c4;font-size:14px">No shows scheduled today.</p>`}
    ${button(r.panelUrl, "Open the Partner Panel")}`);
  const text = [
    `${r.theatreName}: daily report`,
    y.shows ? `Yesterday (${r.dateLabel}): ${y.tickets} tickets, ${formatPaise(y.amountPaise)}, ${y.checkedIn} came in.` : `Yesterday (${r.dateLabel}): no shows.`,
    r.today.length ? `Today: ${r.today.map((s) => `${s.time} ${s.movie} (${s.sold}/${s.capacity})`).join("; ")}` : "Today: no shows.",
    r.panelUrl,
  ].join("\n");
  return { to: r.to, subject: `${r.theatreName}: ${y.tickets} tickets yesterday, ${r.today.length} shows today`, html, text };
}

/** Many emails in one call (Resend allows up to 100 per batch; no attachments). */
export async function sendBatch(env: Bindings, emails: { to: string; subject: string; html: string; text: string }[]) {
  const dev = env.ENVIRONMENT === "development";
  let sent = 0;
  for (let i = 0; i < emails.length; i += 100) {
    const chunk = emails.slice(i, i + 100).map((e) => ({
      from: env.EMAIL_FROM ?? "Book It <tickets@vinaycode.com>",
      to: [dev && e.to.endsWith("@example.com") ? "delivered@resend.dev" : e.to],
      subject: e.subject,
      html: e.html,
      text: e.text,
      reply_to: SUPPORT_EMAIL,
    }));
    const res = await fetch("https://api.resend.com/emails/batch", {
      method: "POST",
      headers: { authorization: `Bearer ${env.RESEND_API_KEY}`, "content-type": "application/json" },
      body: JSON.stringify(chunk),
    });
    if (res.ok) sent += chunk.length;
    else console.error("Resend batch failed", res.status, await res.text());
  }
  return sent;
}

/** The hourly health alert to admins. Plain and short: it's read on a phone. */
export async function sendAlert(env: Bindings, to: string[], problems: { message: string; detail: string | null; at: Date }[]) {
  const when = new Intl.DateTimeFormat("en-IN", { timeZone: APP_TIMEZONE, dateStyle: "medium", timeStyle: "short" });
  const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const subject = `Book It alert: ${problems.length} ${problems.length === 1 ? "problem needs" : "problems need"} a look`;
  const html =
    `<div style="font-family:system-ui,sans-serif;font-size:15px;line-height:1.5;color:#111">` +
    `<p>The hourly check found:</p><ol>` +
    problems
      .map(
        (p) =>
          `<li style="margin-bottom:12px"><b>${esc(p.message)}</b><br><span style="color:#555;font-size:13px">${esc(when.format(p.at))}</span>` +
          (p.detail ? `<br><span style="color:#333;font-size:13px;white-space:pre-wrap">${esc(p.detail)}</span>` : "") +
          `</li>`,
      )
      .join("") +
    `</ol><p style="color:#555;font-size:13px">The same problem is reported at most once a day. Logs: Cloudflare dashboard → Workers → bookit-api → Logs.</p></div>`;
  const text = problems.map((p, i) => `${i + 1}. ${p.message} (${when.format(p.at)})${p.detail ? `\n   ${p.detail}` : ""}`).join("\n\n");
  let ok = true;
  for (const t of to) ok = (await send(env, t, subject, html, text)) && ok;
  return ok;
}
