"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { recordManualPayment, recordRefund } from "@/lib/actions/orders";

const input = "w-full border border-border rounded-md px-3 py-2 text-sm focus:outline-none focus:border-green bg-white";

export function OrderPaymentPanel({ orderId, canRecord, canRefund, payments, events }: {
  orderId: string; canRecord: boolean; canRefund: boolean;
  payments: { id: string; text: string; reference: string; note: string | null }[];
  events: { id: string; event: string; note: string | null; at: string }[];
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [method, setMethod] = useState("Cash");
  const [note, setNote] = useState("");
  const [reason, setReason] = useState("");
  const [restock, setRestock] = useState(false);

  const run = (f: () => Promise<{ success: true } | { success: false; error: string }>) => start(async () => {
    setError(null);
    const r = await f();
    if (r.success) router.refresh(); else setError(r.error);
  });

  return (
    <div className="bg-white border border-border rounded-md p-5 space-y-5">
      <div>
        <h3 className="text-sm font-extrabold mb-2">Payments</h3>
        {payments.length === 0 && <p className="text-xs text-ink-soft">No payment yet.</p>}
        <ul className="space-y-2">
          {payments.map((p) => (
            <li key={p.id} className="text-xs"><b>{p.text}</b><span className="block text-ink-soft break-all">{p.reference}{p.note ? `. ${p.note}` : ""}</span></li>
          ))}
        </ul>
      </div>

      {error && <p role="alert" className="text-xs font-semibold text-[#C62828]">{error}</p>}

      {canRecord && (
        <form className="space-y-2" onSubmit={(e) => { e.preventDefault(); run(() => recordManualPayment(orderId, method, note)); }}>
          <h3 className="text-sm font-extrabold">Record a payment taken outside the website</h3>
          <select aria-label="How it was paid" value={method} onChange={(e) => setMethod(e.target.value)} className={input}>
            {["Cash", "Mobile Money", "Bank transfer"].map((m) => <option key={m}>{m}</option>)}
          </select>
          <input aria-label="Payment note" required minLength={3} maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Transaction number, or who took the money" className={input} />
          <button type="submit" disabled={pending} className="btn-solid disabled:opacity-60">Record payment</button>
        </form>
      )}

      {canRefund && (
        <form className="space-y-2" onSubmit={(e) => { e.preventDefault(); run(() => recordRefund(orderId, reason, restock)); }}>
          <h3 className="text-sm font-extrabold">Record a refund</h3>
          <p className="text-xs text-ink-soft">This only records it. Return the money in the Paystack dashboard (or by hand) first.</p>
          <input aria-label="Refund reason" required minLength={3} maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Reason" className={input} />
          <label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={restock} onChange={(e) => setRestock(e.target.checked)} /> Put the items back into stock</label>
          <button type="submit" disabled={pending} className="btn-outline disabled:opacity-60">Record refund</button>
        </form>
      )}

      <div>
        <h3 className="text-sm font-extrabold mb-2">History</h3>
        <ol className="space-y-1.5">
          {events.map((e) => <li key={e.id} className="text-xs"><b>{e.event}</b> <span className="text-ink-soft">{e.at}{e.note ? `. ${e.note}` : ""}</span></li>)}
        </ol>
      </div>
    </div>
  );
}
