"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { decideReturn, recordCollection } from "@/lib/actions/orders";

const input = "w-full border border-border rounded-md px-3 py-2 text-sm bg-white";

export function OrderAfterSales({ orderId, cod, canCollect, canDecide, discount, returns, messages }: {
  orderId: string; cod: boolean; canCollect: boolean; canDecide: boolean; discount: string | null;
  returns: { id: string; status: string; reason: string; details: string; amount: number }[];
  messages: { id: string; text: string }[];
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [method, setMethod] = useState("Cash");
  const [note, setNote] = useState("");
  const [restock, setRestock] = useState(false);
  const run = (f: () => Promise<{ success: true } | { success: false; error: string }>) => start(async () => {
    setError(null);
    const r = await f();
    if (r.success) { setNote(""); router.refresh(); } else setError(r.error);
  });
  if (!cod && !discount && !returns.length && !messages.length) return null;

  return (
    <div className="bg-white border border-border rounded-md p-5 space-y-4 text-sm">
      {cod && <p className="font-extrabold">Pay on delivery order</p>}
      {discount && <p>Voucher {discount}</p>}
      {error && <p role="alert" className="text-xs font-semibold text-[#C62828]">{error}</p>}
      {canCollect && (
        <form className="space-y-2" onSubmit={(e) => { e.preventDefault(); run(() => recordCollection(orderId, method, note)); }}>
          <p className="text-xs font-bold">Money collected? This marks the order paid and delivered.</p>
          <select aria-label="How it was paid" value={method} onChange={(e) => setMethod(e.target.value)} className={input}><option>Cash</option><option>Mobile Money</option></select>
          <input aria-label="Who collected, or transaction number" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Who collected, or transaction number" className={input} />
          <button disabled={pending} className="btn-solid">Record collection</button>
        </form>
      )}
      {returns.map((r) => (
        <div key={r.id} className="border border-border rounded-md p-3 space-y-2">
          <p><b>Return {r.status.toLowerCase()}</b>, GHS {r.amount.toFixed(2)}</p>
          <p className="text-xs text-ink-soft">{r.reason}: {r.details}</p>
          {canDecide && (r.status === "Requested" || r.status === "Approved") && (
            <>
              <input aria-label="Note to the customer" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Note to the customer (required to reject)" className={input} />
              {r.status === "Approved" && (
                <>
                  <p className="text-xs text-ink-soft">Send the money back in Paystack or by hand, then record it.</p>
                  <label className="flex gap-2 text-xs"><input type="checkbox" checked={restock} onChange={(e) => setRestock(e.target.checked)} /> Items are fit to sell again: put them back in stock</label>
                </>
              )}
              <div className="flex gap-2">
                <button disabled={pending} className="btn-solid" onClick={() => run(() => decideReturn(orderId, r.id, r.status === "Requested" ? "approve" : "refund", note, restock))}>{r.status === "Requested" ? "Approve" : "Record refund"}</button>
                <button disabled={pending} className="btn-outline" onClick={() => run(() => decideReturn(orderId, r.id, "reject", note, false))}>Reject</button>
              </div>
            </>
          )}
        </div>
      ))}
      {messages.length > 0 && (
        <details><summary className="text-xs font-bold cursor-pointer">Customer messages ({messages.length})</summary>
          <ul className="mt-2 space-y-1.5">{messages.map((m) => <li key={m.id} className="text-xs text-ink-soft">{m.text}</li>)}</ul></details>
      )}
    </div>
  );
}
