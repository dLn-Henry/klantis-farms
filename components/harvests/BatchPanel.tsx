"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { saveBatch } from "@/lib/actions/batches";

export function BatchPanel({ harvestId, batch, canPublish }: {
  harvestId: string; canPublish: boolean;
  batch: { id: string; code: string; is_public: boolean; show_activities: boolean; public_note: string };
}) {
  const router = useRouter();
  const [isPublic, setPublic] = useState(batch.is_public);
  const [activities, setActivities] = useState(batch.show_activities);
  const [note, setNote] = useState(batch.public_note);
  const [msg, setMsg] = useState<string | null>(null);
  const [pending, start] = useTransition();

  return (
    <section className="bg-white border border-border rounded-md p-5 mb-6 space-y-3">
      <h3 className="text-sm font-extrabold">Traceability batch <span className="font-mono">{batch.code}</span></h3>
      <fieldset disabled={!canPublish} className="space-y-2">
        <label className="flex gap-2 text-sm"><input type="checkbox" checked={isPublic} onChange={(e) => setPublic(e.target.checked)} /> Publish a public page for this batch</label>
        <label className="flex gap-2 text-sm"><input type="checkbox" checked={activities} onChange={(e) => setActivities(e.target.checked)} /> Show farm activity types and dates (never their details)</label>
        <textarea value={note} onChange={(e) => setNote(e.target.value)} maxLength={600} rows={2} aria-label="Note for customers" placeholder="Note for customers (optional)" className="w-full border border-border rounded-md px-3 py-2 text-sm" />
      </fieldset>
      <div className="flex flex-wrap gap-3 items-center">
        {canPublish && <button className="btn-solid" disabled={pending} onClick={() => start(async () => {
          const r = await saveBatch(batch.id, isPublic, activities, note);
          setMsg(r.success ? "Saved." : r.error);
          if (r.success) router.refresh();
        })}>Save</button>}
        {batch.is_public && <Link href={`/traceability/${batch.code}`} className="text-sm font-bold text-green" target="_blank">View public page</Link>}
        {batch.is_public && <Link href={`/labels/${harvestId}`} className="text-sm font-bold text-green" target="_blank">Print QR labels</Link>}
        {msg && <span role="status" className="text-sm font-semibold">{msg}</span>}
      </div>
    </section>
  );
}
