/** Transactional email via Resend's HTTP API (no SDK: keeps the Worker small). */
import type { Bindings } from "./types";
import { OTP_MINUTES } from "@bookit/shared";

async function send(env: Bindings, to: string, subject: string, html: string, text: string) {
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { authorization: `Bearer ${env.RESEND_API_KEY}`, "content-type": "application/json" },
    body: JSON.stringify({ from: env.EMAIL_FROM ?? "Book It <tickets@vinaycode.com>", to: [to], subject, html, text }),
  });
  if (!res.ok) console.error("Resend failed", res.status, await res.text());
  return res.ok;
}

export function sendLoginCode(env: Bindings, to: string, code: string) {
  return send(
    env,
    to,
    `${code} is your Book It login code`,
    `<div style="font-family:system-ui,sans-serif;max-width:420px;margin:auto;padding:24px;background:#070b14;color:#e6ecf8;border-radius:12px">
      <p style="font-size:20px;font-weight:700;margin:0 0 16px">Book<span style="color:#5b8cff">It</span></p>
      <p style="margin:0 0 8px">Your login code is</p>
      <p style="font-size:32px;font-weight:700;letter-spacing:6px;margin:0 0 16px;color:#fff">${code}</p>
      <p style="margin:0;color:#9aa8c4;font-size:13px">It expires in ${OTP_MINUTES} minutes. If you didn't try to sign in, ignore this email.</p>
    </div>`,
    `Your Book It login code is ${code}. It expires in ${OTP_MINUTES} minutes.`,
  );
}
