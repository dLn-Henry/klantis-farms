"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertCircle, CheckCircle2, Circle, ExternalLink, Loader2 } from "lucide-react";
import { setProductStatus } from "@/lib/actions/products";
import { publishChecklist, statusActions, type ProductStatus } from "@/lib/products";
import { StatusBadge } from "@/components/ui/StatusBadge";

export function ProductStatusPanel({ id, slug, status, facts, editable }: {
  id: string; slug: string; status: ProductStatus; editable: boolean;
  facts: { name: string; unit: string; price: number; priceOnRequest: boolean; sourceCount: number; imageCount: number };
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState("");
  const { items, canPublish } = publishChecklist(facts);

  function go(to: ProductStatus) {
    setError("");
    start(async () => { const r = await setProductStatus(id, to); if (!r.success) setError(r.error); router.refresh(); });
  }

  return (
    <section className="bg-white border border-border rounded-md p-6" aria-label="Publishing">
      <div className="flex items-center gap-3 flex-wrap">
        <h3 className="text-sm font-extrabold">Publishing</h3>
        <StatusBadge status={status} />
        {status === "Active" && <Link href={`/shop/${slug}`} target="_blank" className="text-xs font-bold text-green inline-flex items-center gap-1 hover:underline">View on the shop <ExternalLink size={12} /></Link>}
      </div>

      {status !== "Active" && status !== "Archived" && (
        <ul className="mt-4 space-y-1.5">
          {items.map((i) => (
            <li key={i.key} className="flex items-center gap-2 text-sm">
              {i.ok ? <CheckCircle2 size={16} className="stroke-green" aria-label="Done" /> : <Circle size={16} className="stroke-ink-soft" aria-label="Still to do" />}
              <span className={i.ok ? "" : "font-semibold"}>{i.label}</span>
            </li>
          ))}
        </ul>
      )}
      {status === "Active" && <p className="text-sm text-ink-soft mt-3">This product is live. Customers see it on the shop, with availability worked out from inventory.</p>}
      {status === "Archived" && <p className="text-sm text-ink-soft mt-3">Archived products are hidden from the shop. Restore it to a draft to publish it again.</p>}

      {error && <p role="alert" className="mt-4 flex gap-2 text-sm font-semibold text-[#C62828]"><AlertCircle size={16} className="flex-shrink-0 mt-0.5" /> {error}</p>}
      {editable && (
        <div className="flex flex-wrap gap-2.5 mt-5">
          {statusActions(status).map((a) => (
            <button key={a.to} type="button" disabled={pending || (a.to === "Active" && !canPublish)} onClick={() => go(a.to)}
              className={`${a.tone === "solid" ? "btn-solid" : "btn-outline"} disabled:opacity-50`}>
              {pending && <Loader2 size={14} className="animate-spin" />} {a.label}
            </button>
          ))}
        </div>
      )}
    </section>
  );
}
