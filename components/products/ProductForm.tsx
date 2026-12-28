"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { AlertCircle, CheckCircle2, Loader2 } from "lucide-react";
import { createProduct, updateProduct } from "@/lib/actions/products";
import { BADGE_MAX, DESCRIPTION_MAX, NAME_MAX, UNIT_MAX, slugify } from "@/lib/products";

const field = "w-full border border-border rounded-md px-3 py-2 text-sm disabled:bg-surface disabled:text-ink-soft";
const label = "block text-xs font-bold text-ink-soft uppercase tracking-wide mb-1";

type Initial = { name: string; slug: string; categoryId: string; price: number; priceOnRequest: boolean; unit: string; badge: string; description: string; lowStockThreshold: number; deliverySize: string; salePrice?: number | null; saleEnds?: string; variantOf?: string; variantLabel?: string };
type Props = { categories: { id: string; name: string }[] } & (
  | { mode: "create" }
  | { mode: "edit"; id: string; initial: Initial; slugLocked: boolean; editable: boolean }
);

export function ProductForm(props: Props & { parents?: { id: string; name: string }[] }) {
  const parents = props.parents ?? [];
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  const editing = props.mode === "edit";
  const initial: Initial = props.mode === "edit" ? props.initial : { name: "", slug: "", categoryId: "", price: 0, priceOnRequest: false, unit: "", badge: "", description: "", lowStockThreshold: 5, deliverySize: "Small" };
  const editable = props.mode === "create" || props.editable;
  const slugLocked = props.mode === "edit" && props.slugLocked;

  const [name, setName] = useState(initial.name);
  const [slug, setSlug] = useState(initial.slug);
  const [slugTouched, setSlugTouched] = useState(editing);
  const [onRequest, setOnRequest] = useState(initial.priceOnRequest);

  return (
    <form
      action={(f) => {
        setError(""); setSaved(false);
        start(async () => {
          const r = props.mode === "create" ? await createProduct(f) : await updateProduct(props.id, f, slugLocked);
          if (!r.success) { setError(r.error); return; }
          if (props.mode === "create" && r.id) { router.push(`/dashboard/products/${r.id}`); return; }
          setSaved(true); router.refresh();
        });
      }}
      className="bg-white border border-border rounded-md p-6 space-y-5"
    >
      <div className="grid sm:grid-cols-2 gap-4">
        <div className="sm:col-span-2">
          <label className={label} htmlFor="name">Product name</label>
          <input id="name" name="name" required maxLength={NAME_MAX} disabled={!editable} value={name} className={field} placeholder="e.g. Farm fresh eggs (tray of 30)"
            onChange={(e) => { setName(e.target.value); if (!slugTouched) setSlug(slugify(e.target.value)); }} />
        </div>
        <div className="sm:col-span-2">
          <label className={label} htmlFor="slug">Web address</label>
          <div className="flex items-center gap-2">
            <span className="text-sm text-ink-soft">/shop/</span>
            <input id="slug" name="slug" required disabled={!editable || slugLocked} value={slug} className={field}
              onChange={(e) => { setSlug(e.target.value.toLowerCase()); setSlugTouched(true); }} />
          </div>
          {slugLocked && <p className="text-xs text-ink-soft mt-1">This product has been published, so its address is fixed (links to it would break).</p>}
        </div>
        <div>
          <label className={label} htmlFor="categoryId">Category</label>
          <select id="categoryId" name="categoryId" disabled={!editable} defaultValue={initial.categoryId} className={field}>
            <option value="">No category</option>
            {props.categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </div>
        <div>
          <label className={label} htmlFor="unit">Sold by</label>
          <input id="unit" name="unit" required maxLength={UNIT_MAX} disabled={!editable} defaultValue={initial.unit} className={field} placeholder="kg, tray, bunch, head…" />
        </div>
        <div>
          <label className={label} htmlFor="price">Price (GHS)</label>
          <input id="price" name="price" type="number" step="0.01" min="0" disabled={!editable || onRequest} defaultValue={onRequest ? "" : initial.price} className={field} />
          <label className="flex items-center gap-2 text-sm mt-2">
            <input type="checkbox" name="priceOnRequest" disabled={!editable} checked={onRequest} onChange={(e) => setOnRequest(e.target.checked)} />
            Price on request (for example livestock sold by negotiation)
          </label>
        </div>
        <div><label className={label} htmlFor="salePrice">Flash sale price (GHS, optional)</label><input id="salePrice" name="salePrice" inputMode="decimal" disabled={!editable} defaultValue={initial.salePrice ?? ""} className={field} /></div>
        <div><label className={label} htmlFor="saleEnds">Sale ends</label><input id="saleEnds" name="saleEnds" type="datetime-local" disabled={!editable} defaultValue={initial.saleEnds ?? ""} className={field} /></div>
        <div>
          <label className={label} htmlFor="variantOf">Is this an option of another product?</label>
          <select id="variantOf" name="variantOf" disabled={!editable} defaultValue={initial.variantOf ?? ""} className={field}>
            <option value="">No, it stands alone</option>
            {parents.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
          </select>
        </div>
        <div><label className={label} htmlFor="variantLabel">Option name (e.g. 5 kg bag)</label><input id="variantLabel" name="variantLabel" maxLength={40} disabled={!editable} defaultValue={initial.variantLabel ?? ""} className={field} /></div>
        <div>
          <label className={label} htmlFor="deliverySize">Parcel size (sets the delivery fee)</label>
          <select id="deliverySize" name="deliverySize" disabled={!editable} defaultValue={initial.deliverySize} className={field}>
            {["Small", "Medium", "Large", "Bulky"].map((s) => <option key={s}>{s}</option>)}
          </select>
        </div>
        <div>
          <label className={label} htmlFor="lowStockThreshold">Show &ldquo;low stock&rdquo; at or below</label>
          <input id="lowStockThreshold" name="lowStockThreshold" type="number" min="0" step="1" disabled={!editable} defaultValue={initial.lowStockThreshold} className={field} />
          <p className="text-xs text-ink-soft mt-1">Counted in products you can still sell, not in inventory units.</p>
        </div>
        <div className="sm:col-span-2">
          <label className={label} htmlFor="badge">Badge (optional)</label>
          <input id="badge" name="badge" maxLength={BADGE_MAX} disabled={!editable} defaultValue={initial.badge} className={field} placeholder="e.g. New, Seasonal" />
        </div>
        <div className="sm:col-span-2">
          <label className={label} htmlFor="description">Description (optional)</label>
          <textarea id="description" name="description" rows={5} maxLength={DESCRIPTION_MAX} disabled={!editable} defaultValue={initial.description} className={field}
            placeholder="Harvested from our fields and carefully sorted before packaging." />
        </div>
      </div>

      {error && <p role="alert" className="flex gap-2 text-sm font-semibold text-[#C62828]"><AlertCircle size={16} className="flex-shrink-0 mt-0.5" /> {error}</p>}
      {saved && <p role="status" className="flex gap-2 text-sm font-semibold"><CheckCircle2 size={16} className="stroke-green flex-shrink-0 mt-0.5" /> Saved.</p>}
      {editable && (
        <button type="submit" disabled={pending} className="btn-solid disabled:opacity-60">
          {pending && <Loader2 size={14} className="animate-spin" />} {editing ? "Save changes" : "Create product"}
        </button>
      )}
      {!editing && <p className="text-xs text-ink-soft">New products start as a draft. Add inventory and a photo, then publish.</p>}
    </form>
  );
}
