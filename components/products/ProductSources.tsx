"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { AlertCircle, Loader2, Trash2 } from "lucide-react";
import { addProductSource, removeProductSource, updateProductSource } from "@/lib/actions/products";
import { explainSource } from "@/lib/products";
import type { ProductSource } from "@/lib/data/repositories/products";

const field = "border border-border rounded-md px-3 py-2 text-sm";

// "What does one of these use up?" Availability on the shop is worked out from this.
export function ProductSources({ productId, productUnit, sources, options, editable }: {
  productId: string; productUnit: string; sources: ProductSource[]; options: { id: string; name: string; unit: string }[]; editable: boolean;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState("");
  const [item, setItem] = useState("");
  const [units, setUnits] = useState("");
  const [editing, setEditing] = useState<string | null>(null);
  const [editUnits, setEditUnits] = useState("");
  const linked = new Set(sources.map((s) => s.itemId));
  const choices = options.filter((o) => !linked.has(o.id));
  const chosen = options.find((o) => o.id === item);

  const run = (fn: () => Promise<{ success: boolean; error?: string }>, after?: () => void) => {
    setError("");
    start(async () => { const r = await fn(); if (!r.success) setError(r.error ?? "Something went wrong."); else { after?.(); router.refresh(); } });
  };

  return (
    <section className="bg-white border border-border rounded-md p-6" aria-label="Inventory behind this product">
      <h3 className="text-sm font-extrabold">Inventory behind this product</h3>
      <p className="text-xs text-ink-soft mt-1 mb-4">Availability on the shop is worked out from this, so it can&apos;t drift from what you really have. If it needs several things (eggs and a crate), add each; the scarcest one limits how many you can sell.</p>

      {sources.length === 0 ? (
        <p className="text-sm text-ink-soft mb-4">Nothing linked yet.</p>
      ) : (
        <ul className="divide-y divide-border border border-border rounded-md mb-4">
          {sources.map((s) => (
            <li key={s.id} className="px-4 py-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-sm font-semibold">{explainSource(productUnit || "product", s.unitsPerProduct, s.unit, s.itemName)}</p>
                  <p className="text-xs text-ink-soft">Enough for {s.canMake} {productUnit || "product"}{s.canMake === 1 ? "" : "s"}</p>
                </div>
                {editable && (
                  <div className="flex items-center gap-2">
                    {editing === s.id ? (
                      <>
                        <input aria-label="Units per product" inputMode="decimal" value={editUnits} onChange={(e) => setEditUnits(e.target.value)} className={`${field} w-24`} />
                        <button type="button" disabled={pending} className="btn-solid !text-xs !px-3 !py-2" onClick={() => run(() => updateProductSource(productId, s.id, editUnits), () => setEditing(null))}>Save</button>
                        <button type="button" className="btn-outline !text-xs !px-3 !py-2" onClick={() => setEditing(null)}>Cancel</button>
                      </>
                    ) : (
                      <>
                        <button type="button" className="btn-outline !text-xs !px-3 !py-2" onClick={() => { setEditing(s.id); setEditUnits(String(s.unitsPerProduct)); }}>Change amount</button>
                        <button type="button" disabled={pending} aria-label={`Remove ${s.itemName}`} className="w-8 h-8 rounded-full flex items-center justify-center hover:bg-surface" onClick={() => run(() => removeProductSource(productId, s.id))}><Trash2 size={15} /></button>
                      </>
                    )}
                  </div>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}

      {editable && (
        choices.length === 0 ? (
          <p className="text-xs text-ink-soft">{options.length === 0 ? "There are no inventory items yet. Add them in Inventory first." : "Every inventory item is already linked."}</p>
        ) : (
          <div className="flex flex-wrap items-end gap-3">
            <div>
              <label className="block text-xs font-bold text-ink-soft uppercase tracking-wide mb-1" htmlFor="src-item">Inventory item</label>
              <select id="src-item" value={item} onChange={(e) => setItem(e.target.value)} className={`${field} min-w-[220px]`}>
                <option value="">Choose…</option>
                {choices.map((o) => <option key={o.id} value={o.id}>{o.name} ({o.unit})</option>)}
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold text-ink-soft uppercase tracking-wide mb-1" htmlFor="src-units">
                {chosen ? `${chosen.unit} per 1 ${productUnit || "product"}` : "Amount used per product"}
              </label>
              <input id="src-units" inputMode="decimal" value={units} onChange={(e) => setUnits(e.target.value)} className={`${field} w-32`} placeholder="e.g. 30" />
            </div>
            <button type="button" disabled={pending || !item} className="btn-solid disabled:opacity-60" onClick={() => run(() => addProductSource(productId, item, units), () => { setItem(""); setUnits(""); })}>
              {pending && <Loader2 size={14} className="animate-spin" />} Link item
            </button>
          </div>
        )
      )}
      {error && <p role="alert" className="mt-3 flex gap-2 text-sm font-semibold text-[#C62828]"><AlertCircle size={16} className="flex-shrink-0 mt-0.5" /> {error}</p>}
    </section>
  );
}
