// Money and cart logic with no server-only imports, so the browser can use it too.
// The DATABASE still decides every price (migration 0029).

import type { PublicProduct } from "@/lib/products";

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

// ---------- pricing a cart against the live catalogue ----------
export type CartView = { lines: (PricedLine & { slug: string; image: string | null; problem: string | null })[]; missing: string[] };

/** Ids that are no longer for sale come back in `missing`; lines that can't be ordered carry a `problem`. */
export function priceCart(cart: CartItem[], products: PublicProduct[]): CartView {
  const byId = new Map(products.map((p) => [p.id, p]));
  const lines: CartView["lines"] = [];
  const missing: string[] = [];
  for (const item of cart) {
    const p = byId.get(item.productId);
    if (!p) { missing.push(item.productId); continue; }
    const unitPriceMinor = p.priceOnRequest ? 0 : toMinor(p.price);
    const problem =
      p.priceOnRequest ? "This is priced on request. Contact us to order it."
      : p.stock === "Out of Stock" ? "Out of stock."
      : p.available !== null && item.quantity > p.available ? `Only ${p.available} left.`
      : null;
    lines.push({
      productId: p.id, slug: p.slug, name: p.name, unit: p.unit, unitPriceMinor, quantity: item.quantity,
      lineMinor: lineMinor(unitPriceMinor, item.quantity), stock: p.stock, available: p.available,
      sellable: problem === null, problem, image: p.images[0]?.url ?? null,
    });
  }
  return { lines, missing };
}
