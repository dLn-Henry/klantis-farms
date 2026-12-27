"use client";

import Link from "next/link";
import { useState } from "react";
import { useCart } from "@/components/shop/CartProvider";
import { MAX_LINES, MAX_QTY, MIN_QTY } from "@/lib/cart";

export function AddToCartButton({ productId, unit }: { productId: string; unit: string }) {
  const { add, items, ready } = useCart();
  const [qty, setQty] = useState("1");
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const n = Number(qty);
    if (!Number.isFinite(n) || n < MIN_QTY || n > MAX_QTY) return setNote({ ok: false, text: `Enter a quantity from ${MIN_QTY} to ${MAX_QTY}.` });
    if (items.length >= MAX_LINES && !items.some((i) => i.productId === productId)) return setNote({ ok: false, text: `A cart holds ${MAX_LINES} different products. Check out, then add more.` });
    add(productId, n);
    setNote({ ok: true, text: "Added to your cart." });
  }

  return (
    <form onSubmit={submit} className="mt-8">
      <label htmlFor="qty" className="text-xs font-bold block mb-1.5">Quantity ({unit})</label>
      <div className="flex gap-3">
        <input id="qty" type="number" inputMode="decimal" min={MIN_QTY} max={MAX_QTY} step="any" value={qty}
          onChange={(e) => { setQty(e.target.value); setNote(null); }}
          className="w-28 border border-border rounded-md px-3.5 py-2.5 text-sm focus:outline-none focus:border-green" />
        <button type="submit" disabled={!ready} className="btn-solid disabled:opacity-60">Add to cart</button>
      </div>
      <p role="status" className={`text-sm font-semibold mt-2.5 ${note?.ok === false ? "text-[#C62828]" : "text-green"}`}>
        {note?.text} {note?.ok && <Link href="/cart" className="underline">View cart</Link>}
      </p>
    </form>
  );
}
