"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { addHarvestToStock, deleteStockRule } from "@/lib/actions/harvest-stock";
import type { StockRule } from "@/lib/data/repositories/harvest-stock";

const input = "w-full border border-border rounded-md px-3 py-2 text-sm bg-white";

export function AddToStockForm({ harvestId, quantity, unit, items, canRemember }: {
  harvestId: string; quantity: number; unit: string; items: { id: string; name: string; unit: string }[]; canRemember: boolean;
}) {
  const router = useRouter();
  const [itemId, setItemId] = useState("");
  const [amount, setAmount] = useState("");
  const [remember, setRemember] = useState(canRemember);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const item = items.find((i) => i.id === itemId);

  return (
    <form className="bg-white border border-border rounded-md p-5 space-y-3 mb-6"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          setError(null);
          const r = await addHarvestToStock(harvestId, itemId, Number(amount), remember);
          if (r.success) router.refresh(); else setError(r.error);
        });
      }}>
      <h3 className="text-sm font-extrabold">Add this harvest to stock</h3>
      {items.length === 0 ? <p className="text-sm text-ink-soft">Create a Produce item in Inventory first.</p> : (
        <>
          <label className="block text-xs font-bold">Stock item
            <select required value={itemId} className={input}
              onChange={(e) => { setItemId(e.target.value); const i = items.find((x) => x.id === e.target.value); setAmount(i && i.unit.toLowerCase() === unit.toLowerCase() ? String(quantity) : ""); }}>
              <option value="">Choose…</option>
              {items.map((i) => <option key={i.id} value={i.id}>{i.name} ({i.unit})</option>)}
            </select></label>
          <label className="block text-xs font-bold">How much does {quantity} {unit} add{item ? `, in ${item.unit}` : ""}?
            <input required type="number" min="0" step="any" value={amount} onChange={(e) => setAmount(e.target.value)} className={input} /></label>
          {canRemember && <label className="flex gap-2 text-sm"><input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} /> Do this automatically for this crop from now on</label>}
          {error && <p role="alert" className="text-sm font-semibold text-[#C62828]">{error}</p>}
          <button disabled={pending} className="btn-solid">{pending ? "Adding…" : "Add to stock"}</button>
        </>
      )}
    </form>
  );
}

export function StockRules({ rules, canEdit }: { rules: StockRule[]; canEdit: boolean }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <section className="bg-white border border-border rounded-md p-5 mt-6">
      <h3 className="text-sm font-extrabold">Automatic stock rules</h3>
      {rules.length === 0 && <p className="text-sm text-ink-soft mt-1">None yet. Add an approved harvest to stock and tick “automatically”.</p>}
      {error && <p role="alert" className="text-sm font-semibold text-[#C62828]">{error}</p>}
      <ul className="divide-y divide-border">
        {rules.map((r) => (
          <li key={r.id} className="py-2.5 flex justify-between gap-3 text-sm">
            <span>1 {r.unit} of {r.crop} adds {r.factor} {r.itemUnit} to {r.item}</span>
            {canEdit && <button disabled={pending} className="text-xs font-bold text-[#C62828]" onClick={() => start(async () => { const x = await deleteStockRule(r.id); if (x.success) router.refresh(); else setError(x.error); })}>Remove</button>}
          </li>
        ))}
      </ul>
    </section>
  );
}
