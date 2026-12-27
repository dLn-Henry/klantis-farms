"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useCart } from "@/components/shop/CartProvider";
import { priceCartAction } from "@/lib/actions/checkout";
import { formatMoney, MAX_QTY, MIN_QTY, totals, type CartView as Priced } from "@/lib/cart";

/** Prices the browser's cart on the server each time it changes. */
export function usePricedCart() {
  const { items, ready } = useCart();
  const [view, setView] = useState<Priced | null>(null);
  const [failed, setFailed] = useState(false);
  const key = JSON.stringify(items);

  useEffect(() => {
    if (!ready) return;
    let current = true;
    setFailed(false);
    priceCartAction(JSON.parse(key))
      .then((v) => { if (current) setView(v); })
      .catch(() => { if (current) setFailed(true); });
    return () => { current = false; };
  }, [key, ready]);

  return { view, failed, count: items.length, ready };
}

export function CartView({ canOrder }: { canOrder: boolean }) {
  const { set, remove } = useCart();
  const { view, failed, count, ready } = usePricedCart();

  if (ready && count === 0) {
    return (
      <div className="text-center">
        <p className="text-lg font-extrabold mb-5">Your cart is empty.</p>
        <Link href="/shop" className="btn-solid inline-flex">Browse the shop</Link>
      </div>
    );
  }
  if (failed) return <p role="alert" className="text-sm font-semibold text-center">We couldn&apos;t load your cart. Refresh the page to try again.</p>;
  if (!view) return <p role="status" className="text-sm text-ink-soft text-center">Loading your cart…</p>;

  const blocked = view.lines.some((l) => !l.sellable) || view.missing.length > 0;
  const { subtotalMinor } = totals(view.lines.filter((l) => l.sellable));

  return (
    <div>
      {view.missing.length > 0 && (
        <p className="text-sm font-semibold bg-[#FFF4E0] rounded-md px-4 py-3 mb-4">
          {view.missing.length === 1 ? "One product in your cart is" : "Some products in your cart are"} no longer for sale.{" "}
          <button className="underline font-bold" onClick={() => view.missing.forEach(remove)}>Remove {view.missing.length === 1 ? "it" : "them"}</button>
        </p>
      )}
      <ul className="border border-border rounded-md divide-y divide-border bg-white">
        {view.lines.map((l) => (
          <li key={l.productId} className="flex flex-wrap items-center gap-4 p-4">
            {l.image
              // eslint-disable-next-line @next/next/no-img-element
              ? <img src={l.image} alt="" className="w-16 h-16 object-cover rounded-sm border border-border" />
              : <span className="w-16 h-16 rounded-sm bg-mist" />}
            <div className="flex-1 min-w-[160px]">
              <Link href={`/shop/${l.slug}`} className="text-sm font-extrabold hover:text-green">{l.name}</Link>
              <p className="text-xs text-ink-soft">{formatMoney(l.unitPriceMinor)} / {l.unit}</p>
              {l.problem && <p className="text-xs font-bold text-[#C62828] mt-1">{l.problem}</p>}
            </div>
            <label className="text-xs text-ink-soft">
              <span className="sr-only">Quantity of {l.name}</span>
              <input type="number" inputMode="decimal" min={MIN_QTY} max={MAX_QTY} step="any" defaultValue={l.quantity} key={l.quantity}
                onBlur={(e) => { const n = Number(e.target.value); if (n > 0) set(l.productId, n); else e.target.value = String(l.quantity); }}
                onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }}
                className="w-24 border border-border rounded-md px-3 py-2 text-sm text-ink" />
            </label>
            <p className="w-28 text-right text-sm font-bold">{formatMoney(l.lineMinor)}</p>
            <button onClick={() => remove(l.productId)} className="text-xs font-bold text-ink-soft hover:text-[#C62828]">Remove</button>
          </li>
        ))}
      </ul>
      <div className="flex justify-between text-base font-extrabold mt-5"><span>Subtotal</span><span>{formatMoney(subtotalMinor)}</span></div>
      <p className="text-xs text-ink-soft mt-1">Any delivery fee is added at checkout.</p>
      <div className="mt-6 flex flex-wrap gap-3 items-center justify-end">
        <Link href="/shop" className="btn-outline">Keep shopping</Link>
        {!canOrder ? <Link href="/contact" className="btn-solid">Contact us to order</Link>
          : blocked || view.lines.length === 0 ? <p className="text-sm font-semibold">Fix the items marked above to check out.</p>
          : <Link href="/checkout" className="btn-solid">Check out</Link>}
      </div>
      {!canOrder && <p className="text-sm text-ink-soft text-right mt-3">Online payment isn&apos;t switched on yet.</p>}
    </div>
  );
}
