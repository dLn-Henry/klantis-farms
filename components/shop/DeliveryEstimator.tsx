"use client";

import { useEffect, useState } from "react";
import { deliveryOptionsAction } from "@/lib/actions/checkout";
import { StationList } from "@/components/shop/StationList";
import { formatMoney, toMinor } from "@/lib/cart";
import { etaText, GHANA_REGIONS, type DeliveryOptions } from "@/lib/delivery";

/** "Delivery to your area" on a product page: the same quote checkout uses. */
export function DeliveryEstimator({ productId }: { productId: string }) {
  const [region, setRegion] = useState("Greater Accra");
  const [city, setCity] = useState("");
  const [asked, setAsked] = useState("");
  const [result, setResult] = useState<DeliveryOptions | null | "loading" | "failed">("loading");

  useEffect(() => {
    let current = true;
    setResult("loading");
    deliveryOptionsAction([{ productId, quantity: 1 }], region, asked)
      .then((r) => { if (current) setResult(r); })
      .catch(() => { if (current) setResult("failed"); });
    return () => { current = false; };
  }, [productId, region, asked]);

  return (
    <div className="mt-8 border border-border rounded-md p-4 bg-surface">
      <h2 className="text-sm font-extrabold mb-3">Delivery and pickup</h2>
      <form className="flex flex-wrap gap-2 mb-3" onSubmit={(e) => { e.preventDefault(); setAsked(city); }}>
        <select aria-label="Region" value={region} onChange={(e) => setRegion(e.target.value)} className="border border-border rounded-md px-3 py-2 text-sm bg-white">
          {GHANA_REGIONS.map((r) => <option key={r}>{r}</option>)}
        </select>
        <input aria-label="City or area" value={city} onChange={(e) => setCity(e.target.value)} onBlur={() => setAsked(city)} maxLength={60} placeholder="City or area" className="border border-border rounded-md px-3 py-2 text-sm flex-1 min-w-[140px]" />
      </form>
      {result === "loading" ? <p role="status" className="text-sm text-ink-soft">Checking…</p>
        : result === "failed" || !result ? <p className="text-sm text-ink-soft">Delivery fees can&apos;t be shown right now.</p>
        : (
          <>
            <p className="text-sm mb-3"><b>Door delivery:</b> {result.door ? `${result.door.fee === 0 ? "Free" : formatMoney(toMinor(result.door.fee))}, ${etaText(result.door.eta_from, result.door.eta_to)}` : "not available here yet"}</p>
            <p className="text-sm font-bold mb-2">Pickup stations</p>
            <StationList stations={result.stations} />
            {result.free_over !== null && <p className="text-xs text-green font-semibold mt-2">Free delivery on orders from {formatMoney(toMinor(result.free_over))}.</p>}
          </>
        )}
    </div>
  );
}
