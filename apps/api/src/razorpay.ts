/**
 * Razorpay over plain HTTPS (no SDK: keeps the Worker small and fast).
 * Docs: https://razorpay.com/docs/api/orders/ and /payments/payment-gateway/web-integration/standard/
 */
import type { Bindings } from "./types";

const LIVE_API = "https://api.razorpay.com/v1";
/** Development tests can point at a fake Razorpay; production always uses the real one. */
const api = (env: Bindings) => (env.ENVIRONMENT === "development" && env.RAZORPAY_API_URL) || LIVE_API;
const enc = new TextEncoder();

export const razorpayConfigured = (env: Bindings) => !!(env.RAZORPAY_KEY_ID && env.RAZORPAY_KEY_SECRET);

function authHeader(env: Bindings) {
  return `Basic ${btoa(`${env.RAZORPAY_KEY_ID}:${env.RAZORPAY_KEY_SECRET}`)}`;
}

export async function createOrder(
  env: Bindings,
  order: { amountPaise: number; receipt: string; notes: Record<string, string> },
): Promise<{ id: string; amount: number; status: string }> {
  const res = await fetch(`${api(env)}/orders`, {
    method: "POST",
    headers: { authorization: authHeader(env), "content-type": "application/json" },
    body: JSON.stringify({ amount: order.amountPaise, currency: "INR", receipt: order.receipt, notes: order.notes }),
  });
  if (!res.ok) throw new Error(`Razorpay order failed: HTTP ${res.status} ${await res.text()}`);
  return res.json();
}

/** Full refund (e.g. paid, but the seats were lost). Returns false if Razorpay refused. */
export async function refundPayment(env: Bindings, paymentId: string, notes: Record<string, string>) {
  const res = await fetch(`${api(env)}/payments/${encodeURIComponent(paymentId)}/refund`, {
    method: "POST",
    headers: { authorization: authHeader(env), "content-type": "application/json" },
    body: JSON.stringify({ notes }),
  });
  if (!res.ok) console.error("Razorpay refund failed", paymentId, res.status, await res.text());
  return res.ok;
}

async function hmacHex(secret: string, message: string) {
  const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = new Uint8Array(await crypto.subtle.sign("HMAC", key, enc.encode(message)));
  return [...sig].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** Constant-time string comparison. */
function safeEqual(a: string, b: string) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

/** Checkout success: signature = HMAC_SHA256(order_id + "|" + payment_id, key_secret). */
export async function verifyPaymentSignature(env: Bindings, orderId: string, paymentId: string, signature: string) {
  return safeEqual(await hmacHex(env.RAZORPAY_KEY_SECRET!, `${orderId}|${paymentId}`), signature);
}

/** Webhook: X-Razorpay-Signature = HMAC_SHA256(raw body, webhook secret). */
export async function verifyWebhookSignature(env: Bindings, rawBody: string, signature: string) {
  return safeEqual(await hmacHex(env.RAZORPAY_WEBHOOK_SECRET!, rawBody), signature);
}

/** True if the whole payment has already been refunded (e.g. an earlier attempt worked but wasn't recorded). */
export async function paymentFullyRefunded(env: Bindings, paymentId: string) {
  const res = await fetch(`${api(env)}/payments/${encodeURIComponent(paymentId)}`, { headers: { authorization: authHeader(env) } });
  if (!res.ok) return false;
  const p = (await res.json()) as { amount?: number; amount_refunded?: number };
  return !!p.amount && (p.amount_refunded ?? 0) >= p.amount;
}

/** Health check: do the API keys still work? null = Razorpay couldn't be reached. */
export async function razorpayKeysWork(env: Bindings): Promise<boolean | null> {
  try {
    const res = await fetch(`${api(env)}/payments?count=1`, { headers: { authorization: authHeader(env) }, signal: AbortSignal.timeout(15_000) });
    if (res.status === 401) return false;
    return res.ok ? true : null;
  } catch {
    return null;
  }
}
