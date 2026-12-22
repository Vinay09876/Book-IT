"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import type { CheckinResult } from "@bookit/shared";
import { RequireSignIn } from "@/components/RequireSignIn";
import { formatDay, formatTime } from "@/lib/format";
import { api, errorMessage } from "@/lib/partner-api";

/** Same code again within this time is ignored (the ticket is still in front of the camera). */
const REPEAT_MS = 8000;
/** Pause after each result so the next ticket isn't read before the staff member looks. */
const PAUSE_MS = 2000;

type Decode = (video: HTMLVideoElement) => Promise<string | null>;

/** The browser's own QR reader where it exists (Chrome on Android); jsQR elsewhere (iPhone, Windows). */
async function makeDecoder(): Promise<Decode> {
  const BD = (globalThis as { BarcodeDetector?: new (o: { formats: string[] }) => { detect(v: HTMLVideoElement): Promise<{ rawValue: string }[]> } })
    .BarcodeDetector;
  if (BD) {
    try {
      const detector = new BD({ formats: ["qr_code"] });
      return async (v) => (await detector.detect(v))[0]?.rawValue ?? null;
    } catch {
      /* fall back to jsQR */
    }
  }
  const jsQR = (await import("jsqr")).default;
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  return async (v) => {
    const w = v.videoWidth;
    const h = v.videoHeight;
    if (!w || !h) return null;
    const scale = Math.min(1, 640 / Math.max(w, h)); // smaller frames decode faster on phones
    canvas.width = Math.round(w * scale);
    canvas.height = Math.round(h * scale);
    ctx.drawImage(v, 0, 0, canvas.width, canvas.height);
    const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
    return jsQR(img.data, img.width, img.height, { inversionAttempts: "dontInvert" })?.data ?? null;
  };
}

export function Scanner() {
  const theatre = useSearchParams().get("theatre");
  return (
    <RequireSignIn title="Sign in to scan tickets">
      {() => (
        <>
          <div className="flex flex-col gap-2">
            <Link href={theatre ? `/partner/theatre?id=${theatre}` : "/partner"} className="text-sm font-semibold text-accent-soft hover:text-white">
              ← Back
            </Link>
            <h1 className="font-display text-3xl font-semibold text-white">Scan tickets</h1>
            <p className="text-fg2">Point the camera at the QR code on the customer’s ticket.</p>
          </div>
          <Gate />
        </>
      )}
    </RequireSignIn>
  );
}

function Gate() {
  const video = useRef<HTMLVideoElement>(null);
  const [wantCamera, setWantCamera] = useState(false);
  const [camera, setCamera] = useState<"off" | "starting" | "on" | "error">("off");
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [result, setResult] = useState<CheckinResult | null>(null);
  const [checking, setChecking] = useState(false);
  const [typed, setTyped] = useState("");
  const [error, setError] = useState<string | null>(null);
  const last = useRef<{ code: string; at: number }>({ code: "", at: 0 });
  const busy = useRef(false);
  const pausedUntil = useRef(0);

  const check = useCallback(async (code: string) => {
    busy.current = true;
    setChecking(true);
    setError(null);
    try {
      const r = await api<CheckinResult>("/partner/checkin", { method: "POST", body: { code } });
      setResult(r);
      navigator.vibrate?.(r.result === "admitted" ? 80 : [80, 80, 80]);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      busy.current = false;
      setChecking(false);
      pausedUntil.current = Date.now() + PAUSE_MS;
    }
  }, []);

  // Camera + decode loop. Runs once per "Start camera"; the status shown is separate state, so
  // updating it doesn't restart (and stop) the loop.
  useEffect(() => {
    if (!wantCamera) return;
    let stream: MediaStream | null = null;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" }, audio: false });
        if (stopped) return;
        const v = video.current!;
        v.srcObject = stream;
        await v.play();
        const decode = await makeDecoder();
        setCamera("on");
        const tick = async () => {
          if (stopped) return;
          if (!busy.current && Date.now() > pausedUntil.current && v.readyState >= 2) {
            const text = await decode(v).catch(() => null);
            const now = Date.now();
            if (text && !(text === last.current.code && now - last.current.at < REPEAT_MS)) {
              last.current = { code: text, at: now };
              await check(text);
            }
          }
          timer = setTimeout(tick, 200);
        };
        void tick();
      } catch (e) {
        if (stopped) return;
        const name = (e as { name?: string }).name;
        setCameraError(
          name === "NotAllowedError"
            ? "Camera permission was refused. Allow the camera for this site in your browser settings, or type the ticket code below."
            : "Couldn’t open the camera. You can type the ticket code below.",
        );
        setCamera("error");
      }
    })();
    return () => {
      stopped = true;
      clearTimeout(timer);
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, [wantCamera, check]);

  return (
    <>
      <div className="relative aspect-square w-full overflow-hidden rounded-2xl border border-edge bg-black">
        <video ref={video} muted playsInline className={`size-full object-cover ${camera === "on" ? "" : "hidden"}`} />
        {camera === "on" && (
          <div aria-hidden="true" className="pointer-events-none absolute inset-[18%] rounded-2xl border-4 border-white/80 shadow-[0_0_0_999px_rgba(0,0,0,0.35)]" />
        )}
        {camera !== "on" && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 p-6 text-center">
            {camera === "error" ? (
              <p className="text-fg2">{cameraError}</p>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setCamera("starting");
                  setWantCamera(true);
                }}
                disabled={camera === "starting"}
                className="flex min-h-14 items-center rounded-xl bg-accent px-8 text-lg font-semibold text-on-accent hover:bg-accent-soft disabled:opacity-60"
              >
                {camera === "starting" ? "Opening camera…" : "Start camera"}
              </button>
            )}
          </div>
        )}
      </div>

      <div aria-live="assertive">{checking ? <p className="text-center text-fg2">Checking…</p> : result && <ResultCard r={result} />}</div>
      {error && (
        <p role="alert" className="rounded-xl border border-red-400/30 bg-panel p-3 text-sm text-red-200">
          {error}
        </p>
      )}

      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (typed.trim()) void check(typed.trim());
        }}
      >
        <input
          value={typed}
          onChange={(e) => setTyped(e.target.value.toUpperCase())}
          placeholder="Or type the ticket code"
          aria-label="Ticket code"
          autoCapitalize="characters"
          autoComplete="off"
          spellCheck={false}
          className="min-h-12 min-w-0 flex-1 rounded-xl border border-edge bg-field px-4 font-mono tracking-wider text-fg placeholder:font-sans placeholder:tracking-normal placeholder:text-muted focus:border-accent"
        />
        <button type="submit" disabled={!typed.trim() || checking} className="min-h-12 rounded-xl border border-edge px-5 font-semibold text-fg hover:border-accent disabled:opacity-50">
          Check
        </button>
      </form>
    </>
  );
}

const LOOK = {
  admitted: { tone: "border-emerald-400 bg-emerald-500/15", title: "Valid ticket: let them in", icon: "✓", color: "text-emerald-300" },
  already: { tone: "border-warn bg-warn/15", title: "Already checked in", icon: "!", color: "text-warn-fg" },
  too_early: { tone: "border-warn bg-warn/15", title: "Too early for this show", icon: "!", color: "text-warn-fg" },
  show_over: { tone: "border-red-400 bg-red-500/15", title: "This show has ended", icon: "✕", color: "text-red-300" },
  show_cancelled: { tone: "border-red-400 bg-red-500/15", title: "Show was cancelled", icon: "✕", color: "text-red-300" },
  not_paid: { tone: "border-red-400 bg-red-500/15", title: "Not a paid ticket", icon: "✕", color: "text-red-300" },
  refunded: { tone: "border-red-400 bg-red-500/15", title: "Ticket was refunded", icon: "✕", color: "text-red-300" },
  not_found: { tone: "border-red-400 bg-red-500/15", title: "Not a ticket for your theatre", icon: "✕", color: "text-red-300" },
} as const;

function ResultCard({ r }: { r: CheckinResult }) {
  const look = LOOK[r.result];
  return (
    <div className={`flex gap-4 rounded-2xl border-2 p-5 ${look.tone}`}>
      <span aria-hidden="true" className={`font-display text-4xl leading-none font-bold ${look.color}`}>
        {look.icon}
      </span>
      <div className="flex min-w-0 flex-col gap-1">
        <p className={`font-display text-xl font-semibold ${look.color}`}>{look.title}</p>
        {r.result === "not_found" ? (
          <p className="text-sm text-fg2">Check the code, or that the ticket is for this theatre and not another one.</p>
        ) : (
          <>
            <p className="text-2xl font-bold text-white">
              {r.ticket.seats.length} {r.ticket.seats.length === 1 ? "seat" : "seats"}: {r.ticket.seats.join(", ")}
            </p>
            <p className="text-fg">
              {r.ticket.movieTitle} · {r.ticket.screenName}
            </p>
            <p className="text-sm text-fg2">
              {formatDay(r.ticket.startsAt)}, {formatTime(r.ticket.startsAt)}
              {r.ticket.firstName ? ` · ${r.ticket.firstName}` : ""} · <span className="font-mono">{r.ticket.ticketCode}</span>
            </p>
            {r.result === "already" && <p className="text-sm font-semibold text-warn-fg">Entered at {formatTime(r.checkedInAt)}. Don’t let them in again.</p>}
          </>
        )}
      </div>
    </div>
  );
}
