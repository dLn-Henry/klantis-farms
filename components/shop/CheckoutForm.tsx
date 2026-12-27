"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useCart } from "@/components/shop/CartProvider";
import { usePricedCart } from "@/components/shop/CartView";
import { placeOrderAndStartPayment } from "@/lib/actions/checkout";
import { formatMoney, totals } from "@/lib/cart";

const input = "w-full border border-border rounded-md px-3.5 py-2.5 text-sm focus:outline-none focus:border-green bg-white";
const label = "text-xs font-bold block mb-1.5";

export type CheckoutOptions = { deliveryFeeMinor: number; pickupAddress: string; pickupHours: string; deliveryAreas: string };

export function CheckoutForm({ options, defaultName, defaultPhone }: { options: CheckoutOptions; defaultName: string; defaultPhone: string }) {
  const router = useRouter();
  const { clear } = useCart();
  const { view, failed, count, ready } = usePricedCart();
  const [form, setForm] = useState({ name: defaultName, phone: defaultPhone, method: "Delivery", address: "", notes: "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const field = (k: keyof typeof form) => ({
    id: k, name: k, value: form[k],
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setForm((f) => ({ ...f, [k]: e.target.value })),
  });

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!view) return;
    setError(null);
    setBusy(true);
    try {
      const r = await placeOrderAndStartPayment(form, view.lines.map((l) => ({ productId: l.productId, quantity: l.quantity })));
      if (!r.success) { setError(r.error); setBusy(false); return; }
      clear();
      if (r.url) window.location.assign(r.url);
      else router.push(`/account/orders/${r.orderId}?payment=not_started`);
    } catch {
      setError("Something went wrong. Check My orders before trying again, so you don't order twice.");
      setBusy(false);
    }
  }

  // While the order is being placed the cart empties; keep the form on screen.
  if (!busy) {
    if (ready && count === 0) return <p className="text-center text-sm font-semibold">Your cart is empty. <Link href="/shop" className="text-green font-bold">Browse the shop</Link></p>;
    if (failed) return <p role="alert" className="text-center text-sm font-semibold">We couldn&apos;t load your cart. Refresh the page to try again.</p>;
    if (!view) return <p role="status" className="text-center text-sm text-ink-soft">Loading your cart…</p>;
    if (view.missing.length || view.lines.some((l) => !l.sellable)) {
      return <p className="text-center text-sm font-semibold">Something in your cart can&apos;t be ordered. <Link href="/cart" className="text-green font-bold">Review your cart</Link></p>;
    }
  }

  const delivery = form.method === "Delivery";
  const sum = totals(view?.lines ?? [], delivery ? options.deliveryFeeMinor : 0);

  return (
    <form onSubmit={submit} className="grid lg:grid-cols-[1fr_340px] gap-8 items-start">
      <div className="space-y-5">
        {error && <p role="alert" className="text-sm font-semibold text-[#C62828] bg-[#FDECEA] rounded-md px-4 py-3">{error}</p>}
        <div className="grid sm:grid-cols-2 gap-4">
          <div><label htmlFor="name" className={label}>Your name</label><input {...field("name")} required maxLength={80} autoComplete="name" className={input} /></div>
          <div><label htmlFor="phone" className={label}>Phone number</label><input {...field("phone")} required type="tel" maxLength={20} autoComplete="tel" placeholder="024 123 4567" className={input} /></div>
        </div>
        <fieldset>
          <legend className={label}>How do you want it?</legend>
          <div className="flex gap-6 text-sm font-semibold">
            {[["Delivery", "Deliver to me"], ["Pickup", "I'll collect it"]].map(([value, text]) => (
              <label key={value} className="flex items-center gap-2">
                <input type="radio" name="method" value={value} checked={form.method === value} onChange={() => setForm((f) => ({ ...f, method: value }))} /> {text}
              </label>
            ))}
          </div>
        </fieldset>
        {delivery ? (
          <div>
            <label htmlFor="address" className={label}>Delivery address</label>
            <textarea {...field("address")} required rows={3} maxLength={300} autoComplete="street-address" className={input} />
            {options.deliveryAreas && <p className="text-xs text-ink-soft mt-1.5 whitespace-pre-wrap">We deliver to: {options.deliveryAreas}</p>}
          </div>
        ) : (
          <div className="bg-surface border border-border rounded-md p-4 text-sm">
            {options.pickupAddress || options.pickupHours ? (
              <>
                {options.pickupAddress && <p className="font-semibold whitespace-pre-wrap">{options.pickupAddress}</p>}
                {options.pickupHours && <p className="text-ink-soft whitespace-pre-wrap">{options.pickupHours}</p>}
              </>
            ) : <p>We&apos;ll call you to arrange where and when to collect.</p>}
          </div>
        )}
        <div><label htmlFor="notes" className={label}>Note for the farm (optional)</label><textarea {...field("notes")} rows={2} maxLength={500} className={input} /></div>
      </div>

      <div className="border border-border rounded-md bg-surface p-5">
        <h2 className="text-sm font-extrabold mb-3">Your order</h2>
        <ul className="text-sm space-y-2 mb-3">
          {view?.lines.map((l) => <li key={l.productId} className="flex justify-between gap-3"><span>{l.quantity} {l.unit}, {l.name}</span><span>{formatMoney(l.lineMinor)}</span></li>)}
        </ul>
        <div className="border-t border-border pt-3 text-sm space-y-1.5">
          <p className="flex justify-between"><span>Subtotal</span><span>{formatMoney(sum.subtotalMinor)}</span></p>
          <p className="flex justify-between"><span>Delivery</span><span>{formatMoney(sum.deliveryMinor)}</span></p>
          <p className="flex justify-between font-extrabold text-base"><span>Total</span><span>{formatMoney(sum.totalMinor)}</span></p>
        </div>
        <button type="submit" disabled={busy || !view} className="btn-solid w-full justify-center mt-5 disabled:opacity-60">{busy ? "Placing your order…" : "Place order and pay"}</button>
        <p className="text-xs text-ink-soft mt-2.5">You&apos;ll pay on Paystack&apos;s page. We hold your items for 30 minutes.</p>
      </div>
    </form>
  );
}
