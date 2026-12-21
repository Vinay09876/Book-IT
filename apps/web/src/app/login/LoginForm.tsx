"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { safeNextPath } from "@bookit/shared";
import { API_URL, refreshSession, useSession } from "@/lib/session";

const ERRORS: Record<string, string> = {
  google_unavailable: "Google sign-in isn't set up yet. Use your email instead.",
  google_cancelled: "Google sign-in was cancelled.",
  google_failed: "Google sign-in didn't work. Please try again, or use your email.",
  invalid_email: "Enter a valid email address.",
  too_many_requests: "Too many codes requested. Please wait an hour and try again, or use Google.",
  email_failed: "We couldn't send the email. Please try again in a minute.",
  email_unavailable: "Email sign-in is temporarily unavailable. Please use Google.",
  invalid_code: "Enter the 6-digit code from the email.",
  code_expired: "This code has expired. Ask for a new one.",
  too_many_attempts: "Too many wrong tries. Ask for a new code.",
};

const RESEND_AFTER_S = 30;

export function LoginForm() {
  const params = useSearchParams();
  const router = useRouter();
  const next = safeNextPath(params.get("next"));
  const { status, user } = useSession();

  const [step, setStep] = useState<"email" | "code">("email");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [devCode, setDevCode] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(() => ERRORS[params.get("error") ?? ""] ?? null);
  const [busy, setBusy] = useState(false);
  const [wait, setWait] = useState(0);

  // Already signed in (or just signed in): go where the user was heading.
  useEffect(() => {
    if (status === "ready" && user) router.replace(next);
  }, [status, user, next, router]);

  useEffect(() => {
    if (wait <= 0) return;
    const t = setTimeout(() => setWait((w) => w - 1), 1000);
    return () => clearTimeout(t);
  }, [wait]);

  async function post(path: string, body: unknown) {
    const res = await fetch(`${API_URL}${path}`, {
      method: "POST",
      credentials: "include",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    return { res, data: (await res.json().catch(() => ({}))) as Record<string, unknown> };
  }

  async function sendCode(e?: React.FormEvent) {
    e?.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const { res, data } = await post("/auth/email/start", { email });
      if (!res.ok) return setError(ERRORS[String(data.error)] ?? "Something went wrong. Please try again.");
      setDevCode(typeof data.devCode === "string" ? data.devCode : null);
      setCode("");
      setStep("code");
      setWait(RESEND_AFTER_S);
    } catch {
      setError("Network problem. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  async function verify(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const { res, data } = await post("/auth/email/verify", { email, code });
      if (res.ok) {
        await refreshSession(); // the effect above then redirects
        return;
      }
      if (data.error === "wrong_code")
        setError(`That code isn't right. ${Number(data.attemptsLeft) > 0 ? `${String(data.attemptsLeft)} tries left.` : "Ask for a new code."}`);
      else setError(ERRORS[String(data.error)] ?? "Something went wrong. Please try again.");
    } catch {
      setError("Network problem. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  const field =
    "min-h-12 w-full rounded-xl border border-edge bg-field px-4 text-base text-white placeholder:text-muted focus:border-accent focus:outline-none";
  const primary =
    "flex min-h-12 w-full items-center justify-center rounded-xl bg-accent font-semibold text-on-accent hover:bg-accent-soft disabled:opacity-50";

  return (
    <div className="flex flex-col gap-5 rounded-2xl border border-edge bg-panel p-5 sm:p-6">
      {error && (
        <p role="alert" className="rounded-lg border border-warn/40 bg-warn/10 px-3 py-2 text-sm text-warn-fg">
          {error}
        </p>
      )}

      {step === "email" ? (
        <>
          <a
            href={`${API_URL}/auth/google?next=${encodeURIComponent(next)}`}
            className="flex min-h-12 items-center justify-center gap-3 rounded-xl bg-white font-semibold text-[#1f1f1f] hover:bg-white/90"
          >
            <svg width="20" height="20" viewBox="0 0 48 48" aria-hidden="true">
              <path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.8 2.4 30.3 0 24 0 14.6 0 6.6 5.4 2.6 13.3l7.9 6.1C12.4 13.7 17.7 9.5 24 9.5z" />
              <path fill="#4285F4" d="M46.5 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.7c-.6 3-2.3 5.5-4.8 7.2l7.7 6c4.5-4.2 6.9-10.3 6.9-17.7z" />
              <path fill="#FBBC05" d="M10.5 28.6c-.5-1.4-.8-3-.8-4.6s.3-3.2.8-4.6l-7.9-6.1C.9 16.6 0 20.2 0 24s.9 7.4 2.6 10.7l7.9-6.1z" />
              <path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.7-6c-2.2 1.5-5 2.3-8.2 2.3-6.3 0-11.6-4.2-13.5-9.9l-7.9 6.1C6.6 42.6 14.6 48 24 48z" />
            </svg>
            Continue with Google
          </a>

          <div className="flex items-center gap-3 text-xs tracking-wider text-muted uppercase">
            <span className="h-px flex-1 bg-line" />
            or
            <span className="h-px flex-1 bg-line" />
          </div>

          <form onSubmit={sendCode} className="flex flex-col gap-3">
            <label htmlFor="email" className="text-sm font-medium text-fg2">
              Email address
            </label>
            <input
              id="email"
              type="email"
              required
              autoComplete="email"
              inputMode="email"
              placeholder="you@example.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className={field}
            />
            <button type="submit" disabled={busy || !email} className={primary}>
              {busy ? "Sending…" : "Email me a code"}
            </button>
          </form>
        </>
      ) : (
        <form onSubmit={verify} className="flex flex-col gap-3">
          <p className="text-sm text-fg2">
            We sent a 6-digit code to <span className="font-semibold text-white">{email}</span>.
          </p>
          {devCode && (
            <p className="rounded-lg border border-accent/40 bg-accent/10 px-3 py-2 text-sm text-fg">
              Test mode (no email service yet): your code is{" "}
              <span className="font-mono font-semibold tracking-widest text-white">{devCode}</span>
            </p>
          )}
          <label htmlFor="code" className="text-sm font-medium text-fg2">
            Code
          </label>
          <input
            id="code"
            required
            autoFocus
            autoComplete="one-time-code"
            inputMode="numeric"
            pattern="\d{6}"
            maxLength={6}
            placeholder="••••••"
            value={code}
            onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
            className={`${field} text-center font-mono text-2xl tracking-[0.5em]`}
          />
          <button type="submit" disabled={busy || code.length !== 6} className={primary}>
            {busy ? "Checking…" : "Sign in"}
          </button>
          <div className="flex justify-between text-sm">
            <button
              type="button"
              onClick={() => {
                setStep("email");
                setError(null);
              }}
              className="min-h-11 text-accent-soft hover:underline"
            >
              Change email
            </button>
            <button
              type="button"
              disabled={wait > 0 || busy}
              onClick={() => void sendCode()}
              className="min-h-11 text-accent-soft hover:underline disabled:text-muted disabled:no-underline"
            >
              {wait > 0 ? `Resend code in ${wait}s` : "Resend code"}
            </button>
          </div>
        </form>
      )}

    </div>
  );
}
