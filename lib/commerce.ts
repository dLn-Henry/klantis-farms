// Pure commerce logic (no database, no network), so it can be unit-tested.
// The DATABASE is the authority on prices, stock and payment (migration 0029);
// everything here only presents, pre-checks, or verifies a signature.

import { createHmac, timingSafeEqual } from "node:crypto";

// ---------- money (integer pesewas, so there is never a floating-point surprise) ----------
/** 127.5 -> 12750. Exact for any amount with up to 2 decimals. */
export function toMinor(amount: number | string): number {
  const n = Number(amount);
  if (!Number.isFinite(n) || n < 0) throw new Error("Invalid amount");
  const [i, f = ""] = n.toFixed(2).split(".");
  return Number(i) * 100 + Number(f);
}
export function fromMinor(minor: number): number { return minor / 100; }
export function formatMoney(minor: number): string {
  return `GHS ${(minor / 100).toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export const MIN_QTY = 0.01;
export const MAX_QTY = 1000;
export const MAX_LINES = 20;

/** Round to 2 decimals as an integer count of hundredths (3 -> 300, 1.005 -> 101). */
export function hundredths(qty: number): number { return Math.round((qty + Number.EPSILON) * 100); }

/** Line total in pesewas = round(price x quantity), computed with integers only (matches round(numeric, 2) in the database). */
export function lineMinor(unitPriceMinor: number, qty: number): number {
  return Math.floor((unitPriceMinor * hundredths(qty) + 50) / 100);
}

// ---------- the cart (kept in the browser; the server re-prices everything) ----------
export type CartItem = { productId: string; quantity: number };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function clampQty(q: number): number {
  if (!Number.isFinite(q)) return MIN_QTY;
  return Math.min(MAX_QTY, Math.max(MIN_QTY, hundredths(q) / 100));
}

/** Reads whatever was in storage and keeps only well-formed lines. Never throws. */
export function parseCart(raw: unknown): CartItem[] {
  let data: unknown = raw;
  if (typeof raw === "string") { try { data = JSON.parse(raw); } catch { return []; } }
  if (!Array.isArray(data)) return [];
  const merged = new Map<string, number>();
  for (const x of data) {
    if (!x || typeof x !== "object") continue;
    const { productId, quantity } = x as Record<string, unknown>;
    const q = Number(quantity);
    if (typeof productId !== "string" || !UUID.test(productId) || !Number.isFinite(q) || q <= 0) continue;
    merged.set(productId, clampQty((merged.get(productId) ?? 0) + q));
  }
  return Array.from(merged, ([productId, quantity]) => ({ productId, quantity })).slice(0, MAX_LINES);
}

export function addToCart(cart: CartItem[], productId: string, qty: number): CartItem[] {
  if (!UUID.test(productId)) return cart;
  const existing = cart.find((c) => c.productId === productId);
  if (existing) return cart.map((c) => (c.productId === productId ? { ...c, quantity: clampQty(c.quantity + qty) } : c));
  if (cart.length >= MAX_LINES) return cart;
  return [...cart, { productId, quantity: clampQty(qty) }];
}
export function setQuantity(cart: CartItem[], productId: string, qty: number): CartItem[] {
  return qty <= 0 ? removeFromCart(cart, productId) : cart.map((c) => (c.productId === productId ? { ...c, quantity: clampQty(qty) } : c));
}
export function removeFromCart(cart: CartItem[], productId: string): CartItem[] { return cart.filter((c) => c.productId !== productId); }
export function cartCount(cart: CartItem[]): number { return cart.length; }

export type PricedLine = { productId: string; name: string; unit: string; unitPriceMinor: number; quantity: number; lineMinor: number; stock: string; available: number | null; sellable: boolean };
export function totals(lines: Pick<PricedLine, "lineMinor">[], deliveryFeeMinor = 0): { subtotalMinor: number; deliveryMinor: number; totalMinor: number } {
  const subtotalMinor = lines.reduce((n, l) => n + l.lineMinor, 0);
  return { subtotalMinor, deliveryMinor: deliveryFeeMinor, totalMinor: subtotalMinor + deliveryFeeMinor };
}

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
