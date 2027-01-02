"use client";

import { useActionState } from "react";
import { trackByNumber } from "@/lib/actions/tracking";
import { etaText } from "@/lib/delivery";

const input = "w-full border border-border rounded-md px-3.5 py-2.5 text-sm bg-white";

export function TrackForm() {
  const [result, action, pending] = useActionState(trackByNumber, null);
  return (
    <div className="max-w-[420px] mx-auto px-6">
      <form action={action} className="space-y-3">
        <label className="block text-xs font-bold">Order number<input name="number" required placeholder="ORD-2026-00001" className={input} /></label>
        <label className="block text-xs font-bold">Phone number or email used for the order<input name="contact" required className={input} /></label>
        <button disabled={pending} className="btn-solid w-full justify-center">{pending ? "Looking…" : "Track order"}</button>
      </form>
      {result && ("order_number" in result && !result.error ? (
        <div role="status" className="border border-border rounded-md p-4 mt-5 text-sm">
          <p className="font-extrabold">{result.order_number}: {result.status}</p>
          <p className="text-ink-soft">Payment: {result.payment_status}</p>
          {result.eta_from && result.eta_to && !["Delivered", "Cancelled"].includes(result.status) && <p>Expected {etaText(result.eta_from, result.eta_to)}</p>}
        </div>
      ) : <p role="alert" className="text-sm font-semibold text-[#C62828] mt-4">{result.error}</p>)}
    </div>
  );
}
