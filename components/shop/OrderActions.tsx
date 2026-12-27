"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { cancelMyOrder, payForOrder } from "@/lib/actions/checkout";

export function OrderActions({ orderId, canPay }: { orderId: string; canPay: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const pay = () => start(async () => {
    setError(null);
    const r = await payForOrder(orderId);
    if (r.success) window.location.assign(r.url); else setError(r.error);
  });
  const cancel = () => start(async () => {
    setError(null);
    const r = await cancelMyOrder(orderId);
    if (r.success) router.refresh(); else setError(r.error);
    setConfirming(false);
  });

  return (
    <div className="print:hidden">
      <div className="flex flex-wrap gap-3 items-center">
        {canPay && <button onClick={pay} disabled={pending} className="btn-solid disabled:opacity-60">{pending ? "Please wait…" : "Pay now"}</button>}
        {confirming ? (
          <>
            <button onClick={cancel} disabled={pending} className="btn-outline disabled:opacity-60">Yes, cancel this order</button>
            <button onClick={() => setConfirming(false)} disabled={pending} className="text-sm font-bold text-ink-soft">Keep it</button>
          </>
        ) : <button onClick={() => setConfirming(true)} disabled={pending} className="btn-outline disabled:opacity-60">Cancel order</button>}
      </div>
      {error && <p role="alert" className="text-sm font-semibold text-[#C62828] mt-3">{error}</p>}
    </div>
  );
}
