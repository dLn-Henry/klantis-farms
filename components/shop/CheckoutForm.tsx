"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useCart } from "@/components/shop/CartProvider";
import { usePricedCart } from "@/components/shop/CartView";
import { AddressBook } from "@/components/shop/AddressBook";
import { StationList } from "@/components/shop/StationList";
import { deliveryOptionsAction, placeOrderAndStartPayment, quoteVoucher, type OrderInput } from "@/lib/actions/checkout";
import { formatMoney, toMinor, totals } from "@/lib/cart";
import { etaText, GHANA_REGIONS, type Address, type DeliveryOptions } from "@/lib/delivery";

const money = (n: number) => formatMoney(toMinor(n));
const card = "bg-white border border-border rounded-md p-5";

export function CheckoutForm({ addresses, guest, onlinePay, codMax, cod }: { addresses: Address[]; guest: boolean; onlinePay: boolean; cod: boolean; codMax: number | null }) {
  const router = useRouter();
  const { clear } = useCart();
  const { view, failed, count, ready } = usePricedCart();
  const [address, setAddress] = useState<Address | null>(addresses.find((a) => a.is_default) ?? addresses[0] ?? null);
  const [option, setOption] = useState<"Door" | "Station">("Station");
  const [region, setRegion] = useState(address?.region ?? "Greater Accra");
  const [stationId, setStationId] = useState<string | null>(null);
  const [payWith, setPayWith] = useState<OrderInput["payWith"]>(onlinePay ? "mobile_money" : "on_delivery");
  const [code, setCode] = useState("");
  const [voucher, setVoucher] = useState<{ code: string; discount: number; subtotal: number; fee: number } | null>(null);
  const [voucherError, setVoucherError] = useState<string | null>(null);
  const [notes, setNotes] = useState("");
  const [quotes, setQuotes] = useState<{ door: DeliveryOptions | null; stations: DeliveryOptions | null } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const cartKey = JSON.stringify(view?.lines.map((l) => ({ productId: l.productId, quantity: l.quantity })) ?? []);
  const doorRegion = address?.region, doorCity = address?.city ?? "";

  useEffect(() => {
    if (!view?.lines.length) return;
    let current = true;
    setQuotes(null);
    const items = JSON.parse(cartKey);
    Promise.all([
      doorRegion ? deliveryOptionsAction(items, doorRegion, doorCity) : null,
      deliveryOptionsAction(items, region, region === doorRegion ? doorCity : ""),
    ])
      .then(([door, stations]) => { if (current) setQuotes({ door, stations }); })
      .catch(() => { if (current) setError("We couldn't work out delivery. Refresh the page to try again."); });
    return () => { current = false; };
  }, [cartKey, region, doorRegion, doorCity]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!busy) {
    if (ready && count === 0) return <p className="text-center text-sm font-semibold">Your cart is empty. <Link href="/shop" className="text-green font-bold">Browse the shop</Link></p>;
    if (failed) return <p role="alert" className="text-center text-sm font-semibold">We couldn&apos;t load your cart. Refresh the page to try again.</p>;
    if (!view) return <p role="status" className="text-center text-sm text-ink-soft">Loading your cart…</p>;
    if (view.missing.length || view.lines.some((l) => !l.sellable)) {
      return <p className="text-center text-sm font-semibold">Something in your cart can&apos;t be ordered. <Link href="/cart" className="text-green font-bold">Review your cart</Link></p>;
    }
  }

  const door = quotes?.door?.door ?? null;
  const stations = quotes?.stations?.stations ?? [];
  const chosen = option === "Door" ? door : stations.find((s) => s.id === stationId) ?? null;
  const sum = totals(view?.lines ?? [], chosen ? toMinor(chosen.fee) : 0);
  const freeOver = quotes?.stations?.free_over ?? null;
  // A quote only counts for the amounts it was made for.
  const applied = voucher && chosen && voucher.subtotal === sum.subtotalMinor && voucher.fee === sum.deliveryMinor ? voucher : null;
  const totalMinor = sum.totalMinor - (applied ? toMinor(applied.discount) : 0);
  const codAllowed = cod && (codMax === null || totalMinor <= toMinor(codMax));
  const methods = ([["mobile_money", "Mobile Money", "MTN, Telecel, AirtelTigo", onlinePay], ["card", "Bank card", "Visa or Mastercard", onlinePay],
    ["on_delivery", "Pay on delivery", codAllowed ? "Cash or Mobile Money when you receive it" : `Not available for this order`, cod]] as const).filter((m) => m[3]);
  const methodOk = payWith === "on_delivery" ? codAllowed : onlinePay;

  async function applyCode() {
    setVoucherError(null);
    if (!chosen) return setVoucherError("Choose delivery first.");
    const r = await quoteVoucher(code, sum.subtotalMinor / 100, sum.deliveryMinor / 100);
    if (!r.success) { setVoucher(null); return setVoucherError(r.error); }
    setVoucher({ code, discount: r.discount, subtotal: sum.subtotalMinor, fee: sum.deliveryMinor });
  }

  async function submit() {
    if (!view || !address || !chosen) return;
    if (guest && !address.email) return setError("Edit your delivery details and add an email address for your receipt.");
    setError(null);
    setBusy(true);
    try {
      const r = await placeOrderAndStartPayment(
        { addressId: address.id, option, stationId: option === "Station" ? stationId : null, notes, payWith, voucher: applied?.code ?? "" },
        view.lines.map((l) => ({ productId: l.productId, quantity: l.quantity })),
      );
      if (!r.success) { setError(r.error); setBusy(false); return; }
      clear();
      if (r.url) window.location.assign(r.url);
      else router.push(`/account/orders/${r.orderId}${r.problem ? `?problem=${r.problem}` : payWith === "on_delivery" ? "" : "?payment=not_started"}`);
    } catch {
      setError("Something went wrong. Check My orders before trying again, so you don't order twice.");
      setBusy(false);
    }
  }

  return (
    <div className="grid lg:grid-cols-[1fr_340px] gap-6 items-start">
      <div className="space-y-5">
        <section className={card}>
          <h2 className="text-sm font-extrabold mb-3">1. Customer address</h2>
          {guest && <p className="text-xs text-ink-soft mb-3">Checking out as a guest. <Link href="/login?next=/checkout" className="font-bold text-green">Sign in instead</Link></p>}
          <AddressBook needEmail={guest} initial={addresses} selected={address?.id} onSelect={(a) => { setAddress(a); setStationId(null); if (a) setRegion(a.region); }} />
        </section>

        <section className={card}>
          <h2 className="text-sm font-extrabold mb-3">2. Delivery</h2>
          {!address ? <p className="text-sm text-ink-soft">Save an address first.</p> : (
            <>
              <div className="grid sm:grid-cols-2 gap-3 mb-4">
                {([["Station", "Pickup station", "Collect when it arrives"], ["Door", "Door delivery", "To the address above"]] as const).map(([v, t, d]) => (
                  <label key={v} className={`border rounded-md p-4 flex gap-3 cursor-pointer ${option === v ? "border-green bg-mist" : "border-border"}`}>
                    <input type="radio" name="option" checked={option === v} onChange={() => setOption(v)} />
                    <span className="text-sm"><b>{t}</b><span className="block text-xs text-ink-soft">{d}</span></span>
                  </label>
                ))}
              </div>
              {option === "Station" ? (
                <>
                  <label className="text-xs font-bold block mb-1" htmlFor="station-region">Show stations in</label>
                  <select id="station-region" value={region} onChange={(e) => { setRegion(e.target.value); setStationId(null); }} className="border border-border rounded-md px-3 py-2 text-sm mb-3 bg-white">
                    {GHANA_REGIONS.map((r) => <option key={r}>{r}</option>)}
                  </select>
                  {!quotes ? <p role="status" className="text-sm text-ink-soft">Finding stations…</p>
                    : <StationList stations={stations} selected={stationId} onSelect={setStationId} />}
                </>
              ) : !quotes ? <p role="status" className="text-sm text-ink-soft">Checking delivery…</p>
                : door ? <p className="text-sm"><b>{money(door.fee)}</b>, expected {etaText(door.eta_from, door.eta_to)}.</p>
                : <p className="text-sm font-semibold">We can&apos;t deliver this order to your door in {address.city} yet. Choose a pickup station.</p>}
            </>
          )}
        </section>

        <section className={card}>
          <h2 className="text-sm font-extrabold mb-3">3. Payment method</h2>
          <div className="grid sm:grid-cols-3 gap-3">
            {methods.map(([v, t, d]) => (
              <label key={v} className={`border rounded-md p-4 flex gap-3 cursor-pointer ${payWith === v ? "border-green bg-mist" : "border-border"}`}>
                <input type="radio" name="pay" checked={payWith === v} disabled={v === "on_delivery" && !codAllowed} onChange={() => setPayWith(v)} />
                <span className="text-sm"><b>{t}</b><span className="block text-xs text-ink-soft">{d}</span></span>
              </label>
            ))}
          </div>
          <label className="text-xs font-bold block mt-4 mb-1" htmlFor="notes">Note for the farm (optional)</label>
          <textarea id="notes" rows={2} maxLength={500} value={notes} onChange={(e) => setNotes(e.target.value)} className="w-full border border-border rounded-md px-3 py-2 text-sm" />
        </section>
      </div>

      <aside className={`${card} lg:sticky lg:top-[110px]`}>
        <h2 className="text-sm font-extrabold mb-3">Order summary</h2>
        <ul className="text-sm space-y-2 mb-3">
          {view?.lines.map((l) => (
            <li key={l.productId} className="flex gap-3">
              {l.image
                // eslint-disable-next-line @next/next/no-img-element
                ? <img src={l.image} alt="" className="w-11 h-11 object-cover rounded-sm border border-border" />
                : <span className="w-11 h-11 rounded-sm bg-mist" />}
              <span className="flex-1">{l.name}<span className="block text-xs text-ink-soft">{l.quantity} {l.unit}</span></span>
              <span>{formatMoney(l.lineMinor)}</span>
            </li>
          ))}
        </ul>
        <div className="border-t border-border pt-3 text-sm space-y-1.5">
          <p className="flex justify-between"><span>Items total</span><span>{formatMoney(sum.subtotalMinor)}</span></p>
          <p className="flex justify-between"><span>Delivery fee</span>
            <span>{!chosen ? "Choose delivery" : chosen.fee === 0 ? <>{chosen.normal_fee > 0 && <s className="text-ink-soft mr-1">{money(chosen.normal_fee)}</s>}Free</> : money(chosen.fee)}</span></p>
          <p className="flex justify-between font-extrabold text-base pt-1"><span>Total</span><span>{formatMoney(totalMinor)}</span></p>
          {applied && <p className="flex justify-between text-green font-semibold"><span>Voucher included</span><span>-{money(applied.discount)}</span></p>}
        </div>
        <div className="flex gap-2 mt-3">
          <input value={code} onChange={(e) => { setCode(e.target.value.toUpperCase()); setVoucher(null); }} maxLength={20} placeholder="Voucher code" aria-label="Voucher code" className="flex-1 border border-border rounded-md px-3 py-2 text-sm" />
          <button type="button" className="btn-outline" onClick={applyCode} disabled={!code.trim()}>Apply</button>
        </div>
        {voucherError && <p role="alert" className="text-xs font-semibold text-[#C62828] mt-1">{voucherError}</p>}
        {freeOver !== null && toMinor(freeOver) > sum.subtotalMinor && (
          <p className="text-xs text-green font-semibold mt-2">Add {formatMoney(toMinor(freeOver) - sum.subtotalMinor)} more for free delivery.</p>
        )}
        {error && <p role="alert" className="text-sm font-semibold text-[#C62828] mt-3">{error}</p>}
        <button type="button" onClick={submit} disabled={busy || !address || !chosen || !methodOk} className="btn-solid w-full justify-center mt-4 disabled:opacity-60">{busy ? "Placing your order…" : payWith === "on_delivery" ? "Confirm order" : "Confirm order and pay"}</button>
        <p className="text-xs text-ink-soft mt-2.5">{payWith === "on_delivery" ? "Pay when you receive your order." : "You'll pay on Paystack's secure page. We hold your items for 30 minutes."}</p>
      </aside>
    </div>
  );
}
