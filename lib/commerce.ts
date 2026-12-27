// Pure commerce logic (no database, no network), so it can be unit-tested.
// The DATABASE is the authority on prices, stock and payment (migration 0029);
// everything here only presents, pre-checks, or verifies a signature.

import { createHmac, timingSafeEqual } from "node:crypto";

export * from "@/lib/cart";

// ---------- checkout details (the database checks again) ----------
export type CheckoutInput = { name: string; phone: string; method: string; address: string; notes: string };
export function normalizePhone(p: string): string { return p.replace(/[ \-()]/g, ""); }
export function validateCheckout(i: CheckoutInput): string | null {
  const name = i.name.trim();
  if (name.length < 2 || name.length > 80) return "Please enter your name.";
  if (!/^\+?[0-9]{9,15}$/.test(normalizePhone(i.phone))) return "Please enter a phone number we can reach you on, for example 024 123 4567.";
  if (i.method !== "Delivery" && i.method !== "Pickup") return "Choose delivery or pickup.";
  if (i.method === "Delivery" && i.address.trim().length < 5) return "Please enter your delivery address.";
  if (i.notes.trim().length > 500) return "Keep the note under 500 characters.";
  return null;
}

// ---------- Paystack ----------
/** Paystack signs the raw request body with your secret key (HMAC-SHA512, hex). Compared in constant time. */
export function verifyPaystackSignature(rawBody: string, signature: string | null | undefined, secret: string): boolean {
  if (!signature || !secret) return false;
  const expected = createHmac("sha512", secret).update(rawBody).digest("hex");
  const a = Buffer.from(expected, "utf8"), b = Buffer.from(signature.trim().toLowerCase(), "utf8");
  return a.length === b.length && timingSafeEqual(a, b);
}

export const REFERENCE_RE = /^[A-Za-z0-9_.=-]{6,100}$/;

export type PaystackEvent = { event: string; reference: string | null };
/** We only read WHICH event and WHICH reference. Amounts and status are always re-fetched from Paystack, never trusted from the webhook body. */
export function parsePaystackEvent(rawBody: string): PaystackEvent | null {
  try {
    const j = JSON.parse(rawBody) as { event?: unknown; data?: { reference?: unknown } };
    if (typeof j.event !== "string") return null;
    const ref = typeof j.data?.reference === "string" && REFERENCE_RE.test(j.data.reference) ? j.data.reference : null;
    return { event: j.event, reference: ref };
  } catch { return null; }
}

/** Keep only fields that are safe to store and show staff. Never card details, never customer data. */
export function sanitizePaystackData(d: Record<string, unknown>): Record<string, unknown> {
  const pick = (k: string) => (typeof d[k] === "string" || typeof d[k] === "number" ? d[k] : undefined);
  const out: Record<string, unknown> = {};
  for (const k of ["status", "gateway_response", "channel", "currency", "amount", "paid_at", "reference", "id"]) { const v = pick(k); if (v !== undefined) out[k] = v; }
  return out;
}

export type VerifiedTransaction = { status: string; reference: string; amountMinor: number; currency: string; channel: string; data: Record<string, unknown> };
export function parseVerifyResponse(json: unknown): VerifiedTransaction | null {
  const j = json as { status?: unknown; data?: Record<string, unknown> } | null;
  if (!j || j.status !== true || !j.data || typeof j.data !== "object") return null;
  const d = j.data;
  const amount = Number(d.amount);
  if (typeof d.status !== "string" || typeof d.reference !== "string" || !Number.isInteger(amount) || amount < 0 || typeof d.currency !== "string") return null;
  return { status: d.status, reference: d.reference, amountMinor: amount, currency: d.currency, channel: typeof d.channel === "string" ? d.channel : "unknown", data: sanitizePaystackData(d) };
}

// ---------- order tracking ----------
export type TrackStep = { key: string; label: string; done: boolean; current: boolean };
export function trackingSteps(order: { status: string; payment_status: string; delivery_method: string }): TrackStep[] {
  const pickup = order.delivery_method === "Pickup";
  if (order.status === "Cancelled") return [{ key: "cancelled", label: "Cancelled", done: true, current: true }];
  const rank: Record<string, number> = { Pending: 0, Confirmed: 1, Processing: 2, Ready: 3, Delivered: 4 };
  const r = rank[order.status] ?? 0;
  const paid = order.payment_status === "Paid" || order.payment_status === "Refunded";
  const steps = [
    { key: "placed", label: "Order placed", done: true },
    { key: "paid", label: "Payment received", done: paid },
    { key: "preparing", label: "Being prepared", done: r >= 2 },
    { key: "ready", label: pickup ? "Ready for pickup" : "Ready to go", done: r >= 3 },
    { key: "done", label: pickup ? "Collected" : "Delivered", done: r >= 4 },
  ];
  const firstOpen = steps.findIndex((s) => !s.done);
  return steps.map((s, i) => ({ ...s, current: i === (firstOpen === -1 ? steps.length - 1 : firstOpen) }));
}

/** What staff may do next with an order (mirrors guard_order()). */
export function nextStatuses(status: string, paymentStatus: string): string[] {
  const map: Record<string, string[]> = { Pending: ["Confirmed"], Confirmed: ["Processing"], Processing: ["Ready"], Ready: ["Delivered"] };
  const moves = (map[status] ?? []).filter(() => paymentStatus === "Paid");
  const cancel = ["Pending", "Confirmed", "Processing", "Ready"].includes(status) && (paymentStatus === "Pending Payment" || paymentStatus === "Refunded");
  return cancel ? [...moves, "Cancelled"] : moves;
}
