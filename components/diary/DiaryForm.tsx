"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { AlertCircle, Loader2 } from "lucide-react";
import { createDiaryEntry, updateDiaryEntry } from "@/lib/actions/diary";
import { BODY_MAX, DIARY_CATEGORIES, RELATED_LABEL, RELATED_TYPES, TITLE_MAX, type RelatedType } from "@/lib/diary";
import type { RelatedOptions } from "@/lib/data/repositories/diary";

const field = "w-full border border-border rounded-md px-3 py-2 text-sm";
const label = "block text-xs font-bold text-ink-soft uppercase tracking-wide mb-1";

type Props =
  | { mode: "create"; today: string; minDate: string; options: RelatedOptions }
  | { mode: "edit"; id: string; initial: { title: string; body: string; category: string } };

export function DiaryForm(props: Props) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState("");
  const [relType, setRelType] = useState<RelatedType | "">("");
  const creating = props.mode === "create";
  const initial = props.mode === "edit" ? props.initial : { title: "", body: "", category: "Observation" };

  return (
    <form
      action={(f) => {
        setError("");
        start(async () => {
          const r = props.mode === "create" ? await createDiaryEntry(f) : await updateDiaryEntry(props.id, f);
          if (!r.success) { setError(r.error); return; }
          router.push(props.mode === "create" && r.id ? `/dashboard/diary/${r.id}` : "/dashboard/diary");
          router.refresh();
        });
      }}
      className="bg-white border border-border rounded-md p-6 space-y-5 max-w-[720px]"
    >
      <div className="grid sm:grid-cols-2 gap-4">
        <div>
          <label className={label} htmlFor="category">Category</label>
          <select id="category" name="category" defaultValue={initial.category} className={field}>
            {DIARY_CATEGORIES.map((c) => <option key={c}>{c}</option>)}
          </select>
        </div>
        {creating && props.mode === "create" && (
          <div>
            <label className={label} htmlFor="entryDate">Date</label>
            <input id="entryDate" name="entryDate" type="date" defaultValue={props.today} min={props.minDate} max={props.today} required className={field} />
          </div>
        )}
      </div>

      <div>
        <label className={label} htmlFor="title">Title</label>
        <input id="title" name="title" defaultValue={initial.title} maxLength={TITLE_MAX} required className={field} placeholder="e.g. Field B is very dry" />
      </div>

      <div>
        <label className={label} htmlFor="body">What did you see or do?</label>
        <textarea id="body" name="body" defaultValue={initial.body} maxLength={BODY_MAX} rows={7} required className={field} />
      </div>

      {creating && props.mode === "create" && (
        <fieldset className="grid sm:grid-cols-2 gap-4">
          <div>
            <label className={label} htmlFor="relatedType">Link to a record (optional)</label>
            <select id="relatedType" name="relatedType" value={relType} onChange={(e) => setRelType(e.target.value as RelatedType | "")} className={field}>
              <option value="">Nothing</option>
              {RELATED_TYPES.map((t) => <option key={t} value={t}>{RELATED_LABEL[t]}</option>)}
            </select>
          </div>
          <div>
            <label className={label} htmlFor="relatedId">Which one?</label>
            <select id="relatedId" name="relatedId" disabled={!relType} className={field} defaultValue="">
              <option value="">{relType ? "Choose…" : "—"}</option>
              {relType && props.options[relType].map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
            </select>
          </div>
        </fieldset>
      )}

      {error && <p role="alert" className="flex gap-2 text-sm font-semibold text-[#C62828]"><AlertCircle size={16} className="flex-shrink-0 mt-0.5" /> {error}</p>}

      <div className="flex items-center gap-4">
        <button type="submit" disabled={pending} className="btn-solid disabled:opacity-60">
          {pending && <Loader2 size={14} className="animate-spin" />} {creating ? "Save entry" : "Save changes"}
        </button>
        <p className="text-xs text-ink-soft">{creating ? "Entries are a permanent record. You can fix yours for 24 hours." : "You can only edit your own entry, for 24 hours after writing it."}</p>
      </div>
    </form>
  );
}
