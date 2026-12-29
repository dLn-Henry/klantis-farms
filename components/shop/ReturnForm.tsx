"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { requestReturn } from "@/lib/actions/checkout";

export function ReturnForm({ orderId, items }: { orderId: string; items: { id: string; name: string; quantity: number }[] }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  if (!open) return <button className="btn-outline print:hidden" onClick={() => setOpen(true)}>Return items</button>;

  return (
    <form className="border border-border rounded-md bg-white p-4 space-y-3 print:hidden"
      onSubmit={(e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        const chosen = items.map((i) => ({ order_item_id: i.id, quantity: Number(f.get(i.id) || 0) })).filter((i) => i.quantity > 0);
        if (!chosen.length) return setError("Enter how many of at least one item you're returning.");
        start(async () => {
          const r = await requestReturn(orderId, String(f.get("reason")), String(f.get("details")), chosen);
          if (r.success) router.refresh(); else setError(r.error);
        });
      }}>
      <h3 className="text-sm font-extrabold">Request a return</h3>
      {items.map((i) => (
        <label key={i.id} className="flex justify-between items-center gap-3 text-sm">
          <span>{i.name} (ordered {i.quantity})</span>
          <input name={i.id} type="number" min={0} max={i.quantity} step="any" defaultValue={0} className="w-24 border border-border rounded-md px-2 py-1.5" />
        </label>
      ))}
      <select name="reason" aria-label="Reason" className="border border-border rounded-md px-3 py-2 text-sm bg-white">
        {["Damaged", "Spoiled or not fresh", "Wrong item", "Missing items", "Other"].map((r) => <option key={r}>{r}</option>)}
      </select>
      <textarea name="details" required minLength={5} maxLength={800} rows={3} aria-label="What happened" placeholder="Tell us what happened" className="w-full border border-border rounded-md px-3 py-2 text-sm" />
      {error && <p role="alert" className="text-sm font-semibold text-[#C62828]">{error}</p>}
      <div className="flex gap-3"><button disabled={pending} className="btn-solid">Send request</button><button type="button" className="btn-outline" onClick={() => setOpen(false)}>Cancel</button></div>
    </form>
  );
}
