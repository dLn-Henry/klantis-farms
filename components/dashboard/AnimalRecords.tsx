"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { addAnimalRecord, removeRecord } from "@/lib/actions/livestock";

const input = "w-full border border-border rounded-md px-3 py-2 text-sm bg-white";
type Row = { id: string; kind: string; record_date: string; name: string; weight: number | null; dose: string; next_due: string | null; notes: string };

export function AnimalRecords({ animalId, records, canAdd, canRemove }: { animalId: string; records: Row[]; canAdd: boolean; canRemove: boolean }) {
  const router = useRouter();
  const [kind, setKind] = useState("Weight");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const named = ["Vaccination", "Treatment", "Deworming"].includes(kind);

  return (
    <section className="mt-8">
      <h3 className="text-sm font-extrabold mb-3">Health and weight records</h3>
      {error && <p role="alert" className="text-sm font-semibold text-[#C62828] mb-2">{error}</p>}
      {canAdd && (
        <form className="bg-white border border-border rounded-md p-4 grid sm:grid-cols-3 gap-3 mb-4"
          onSubmit={(e) => {
            e.preventDefault();
            const form = e.currentTarget, data = new FormData(form);
            start(async () => { setError(null); const r = await addAnimalRecord(animalId, data); if (r.success) { form.reset(); setKind("Weight"); router.refresh(); } else setError(r.error); });
          }}>
          <label className="text-xs font-bold">Type<select name="kind" value={kind} onChange={(e) => setKind(e.target.value)} className={input}>
            {["Weight", "Vaccination", "Treatment", "Deworming", "Breeding", "Note"].map((k) => <option key={k}>{k}</option>)}</select></label>
          <label className="text-xs font-bold">Date (empty = today)<input type="date" name="record_date" className={input} /></label>
          {kind === "Weight" && <label className="text-xs font-bold">Weight (kg)<input name="weight" type="number" step="any" min="0" required inputMode="decimal" className={input} /></label>}
          {named && <label className="text-xs font-bold">Vaccine or medicine<input name="name" required maxLength={100} className={input} /></label>}
          {named && <label className="text-xs font-bold">Dose<input name="dose" maxLength={60} className={input} /></label>}
          {named && <label className="text-xs font-bold">Next due<input type="date" name="next_due" className={input} /></label>}
          <label className="text-xs font-bold sm:col-span-3">Notes<input name="notes" maxLength={800} className={input} /></label>
          <div><button disabled={pending} className="btn-solid">Save record</button></div>
        </form>
      )}
      <ul className="bg-white border border-border rounded-md divide-y divide-border">
        {records.length === 0 && <li className="p-4 text-sm text-ink-soft">No records yet.</li>}
        {records.map((r) => (
          <li key={r.id} className="p-4 flex justify-between gap-3 text-sm">
            <span><b>{r.kind}</b> <span className="text-xs text-ink-soft">{r.record_date}</span>
              <span className="block">{[r.weight && `${r.weight} kg`, r.name, r.dose, r.notes].filter(Boolean).join(" · ")}</span>
              {r.next_due && <span className="block text-xs text-ink-soft">Next due {r.next_due}</span>}</span>
            {canRemove && <button disabled={pending} className="text-xs font-bold text-[#C62828]" onClick={() => start(async () => { const x = await removeRecord("animal_records", r.id); if (x.success) router.refresh(); else setError(x.error); })}>Remove</button>}
          </li>
        ))}
      </ul>
    </section>
  );
}
