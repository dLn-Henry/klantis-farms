"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { createVoucher, setVoucherActive } from "@/lib/actions/vouchers";

const input = "w-full border border-border rounded-md px-3 py-2 text-sm bg-white";
const FIELDS = [["value", "Value (percent or GHS)", "number"], ["min_subtotal", "Minimum order (GHS)", "number"], ["max_discount", "Largest discount (GHS)", "number"],
  ["usage_limit", "Total uses allowed", "number"], ["per_customer_limit", "Uses per customer", "number"], ["starts_at", "Starts (empty = now)", "datetime-local"], ["ends_at", "Ends (empty = never)", "datetime-local"]] as const;

export function VoucherManager({ vouchers }: { vouchers: { id: string; code: string; summary: string; used: number; active: boolean }[] }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  return (
    <div className="space-y-6">
      <form className="bg-white border border-border rounded-md p-5 space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          const form = e.currentTarget, data = new FormData(form);
          start(async () => { setError(null); const r = await createVoucher(data); if (r.success) { form.reset(); router.refresh(); } else setError(r.error); });
        }}>
        <h3 className="text-sm font-extrabold">New voucher</h3>
        <div className="grid sm:grid-cols-3 gap-3">
          <label className="text-xs font-bold">Code<input name="code" required maxLength={20} className={input} /></label>
          <label className="text-xs font-bold">Type<select name="kind" className={input}><option value="percent">Percent off items</option><option value="fixed">Amount off items</option><option value="free_delivery">Free delivery</option></select></label>
          {FIELDS.map(([n, t, type]) => <label key={n} className="text-xs font-bold">{t}<input name={n} type={type} step="any" min={type === "number" ? 0 : undefined} className={input} /></label>)}
        </div>
        {error && <p role="alert" className="text-sm font-semibold text-[#C62828]">{error}</p>}
        <button disabled={pending} className="btn-solid">Create voucher</button>
      </form>
      <ul className="bg-white border border-border rounded-md divide-y divide-border">
        {vouchers.length === 0 && <li className="p-5 text-sm text-ink-soft">No vouchers yet.</li>}
        {vouchers.map((v) => (
          <li key={v.id} className="p-4 flex flex-wrap items-center gap-3 text-sm">
            <b className="tracking-wide">{v.code}</b><span className="flex-1 text-ink-soft">{v.summary}. Used {v.used} times.</span>
            <button disabled={pending} className="btn-outline" onClick={() => start(async () => { const r = await setVoucherActive(v.id, !v.active); if (r.success) router.refresh(); else setError(r.error); })}>{v.active ? "Switch off" : "Switch on"}</button>
          </li>
        ))}
      </ul>
    </div>
  );
}
