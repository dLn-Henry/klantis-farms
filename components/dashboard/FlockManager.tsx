"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { addFlockLog, createFlock, removeRecord, setFlockActive } from "@/lib/actions/livestock";

const input = "w-full border border-border rounded-md px-3 py-2 text-sm bg-white";
type Option = { id: string; name: string };
export type FlockCard = {
  id: string; name: string; count: number; active: boolean; output: string | null; feed: string | null;
  logs: { id: string; date: string; summary: string }[];
};

export function FlockManager({ flocks, species, produce, inputs, canSetUp, canRecord, canRemove }: {
  flocks: FlockCard[]; species: Option[]; produce: Option[]; inputs: Option[]; canSetUp: boolean; canRecord: boolean; canRemove: boolean;
}) {
  const router = useRouter();
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const run = (f: () => Promise<{ success: true } | { success: false; error: string }>, done?: () => void) =>
    start(async () => { setError(null); const r = await f(); if (r.success) { done?.(); router.refresh(); } else setError(r.error); });
  const submit = (action: (d: FormData) => Promise<{ success: true } | { success: false; error: string }>, done?: () => void) =>
    (e: React.FormEvent<HTMLFormElement>) => { e.preventDefault(); const form = e.currentTarget, data = new FormData(form); run(() => action(data), () => { form.reset(); done?.(); }); };
  const select = (name: string, label: string, options: Option[], required = false) => (
    <label className="text-xs font-bold">{label}<select name={name} required={required} className={input}><option value="">{required ? "Choose…" : "None"}</option>{options.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}</select></label>
  );
  const number = (name: string, label: string) => <label className="text-xs font-bold">{label}<input name={name} type="number" min="0" step="any" inputMode="decimal" placeholder="0" className={input} /></label>;

  return (
    <div className="space-y-5">
      {error && <p role="alert" className="text-sm font-semibold text-[#C62828]">{error}</p>}
      {canSetUp && !creating && <button className="btn-solid" onClick={() => setCreating(true)}>Add flock or herd</button>}
      {creating && (
        <form className="bg-white border border-border rounded-md p-5 grid sm:grid-cols-3 gap-3" onSubmit={submit(createFlock, () => setCreating(false))}>
          <label className="text-xs font-bold">Name<input name="name" required maxLength={60} placeholder="Layers, House 1" className={input} /></label>
          {select("species_id", "Species", species, true)}
          <label className="text-xs font-bold">Number of animals<input name="opening_count" type="number" min="1" required className={input} /></label>
          {select("output_item_id", "Produce goes into (eggs, milk)", produce)}
          {select("feed_item_id", "Feed comes out of", inputs)}
          <label className="text-xs font-bold">Location<input name="location" maxLength={80} className={input} /></label>
          <div className="flex gap-3"><button disabled={pending} className="btn-solid">Create</button><button type="button" className="btn-outline" onClick={() => setCreating(false)}>Cancel</button></div>
        </form>
      )}
      {flocks.length === 0 && !creating && <p className="text-sm text-ink-soft">No flocks yet. Use them for layers, broilers, fish or any animals you count rather than tag.</p>}
      {flocks.map((f) => (
        <section key={f.id} className="bg-white border border-border rounded-md p-5">
          <div className="flex flex-wrap justify-between gap-3">
            <div><h3 className="font-extrabold">{f.name} {!f.active && <span className="text-xs text-ink-soft">(closed)</span>}</h3>
              <p className="text-xs text-ink-soft">{f.output ? `Produce to ${f.output}` : "No produce item"} · {f.feed ? `Feed from ${f.feed}` : "No feed item"}</p></div>
            <p className="text-2xl font-extrabold">{f.count.toLocaleString("en-GB")}</p>
          </div>
          {canRecord && f.active && (
            <form className="grid grid-cols-2 sm:grid-cols-6 gap-2 mt-4" onSubmit={submit((d) => addFlockLog(f.id, d))}>
              <label className="text-xs font-bold">Date<input type="date" name="log_date" className={input} /></label>
              {f.output && number("output_qty", "Produced")}
              {f.feed && number("feed_qty", "Feed used")}
              {number("deaths", "Deaths")}
              {number("removed", "Sold/culled")}
              {number("added", "Added")}
              <label className="text-xs font-bold col-span-2 sm:col-span-4">Note<input name="note" maxLength={300} className={input} /></label>
              <button disabled={pending} className="btn-solid col-span-2 sm:col-span-2 justify-center">Save day</button>
            </form>
          )}
          <ul className="mt-3 divide-y divide-border">
            {f.logs.map((l) => (
              <li key={l.id} className="py-2 flex justify-between gap-3 text-xs">
                <span><b>{l.date}</b> {l.summary}</span>
                {canRemove && <button disabled={pending} className="font-bold text-[#C62828]" onClick={() => run(() => removeRecord("flock_logs", l.id))}>Undo</button>}
              </li>
            ))}
          </ul>
          {canSetUp && <button disabled={pending} className="text-xs font-bold text-ink-soft mt-2" onClick={() => run(() => setFlockActive(f.id, !f.active))}>{f.active ? "Close flock" : "Reopen flock"}</button>}
        </section>
      ))}
    </div>
  );
}
