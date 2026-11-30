"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { AlertCircle, Loader2, Pause, Play } from "lucide-react";
import { createRecurrence, setRecurrenceActive } from "@/lib/actions/tasks";
import type { RecurringTemplate } from "@/lib/data/repositories/tasks";

const input = "w-full border border-border rounded-md px-3 py-2.5 text-sm focus:outline-none focus:border-green bg-white";
const lbl = "block text-xs font-bold uppercase tracking-wide text-ink-soft mb-1.5";
export const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

export function describeRecurrence(r: Pick<RecurringTemplate, "frequency" | "weekday" | "dayOfMonth">): string {
  if (r.frequency === "daily") return "Every day";
  if (r.frequency === "weekly") return `Every ${DAYS[r.weekday ?? 0]}`;
  return `Monthly on day ${r.dayOfMonth}`;
}

export function RecurringTaskForm({ members }: { members: { id: string; name: string }[] }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [freq, setFreq] = useState("daily");
  const today = new Date().toISOString().slice(0, 10);

  return (
    <form
      action={(fd) => { setError(null); start(async () => { const r = await createRecurrence(fd); if (!r.success) setError(r.error); else router.refresh(); }); }}
      className="bg-white border border-border rounded-md p-6 space-y-4 max-w-[720px]"
    >
      <h3 className="text-sm font-extrabold uppercase tracking-wide">New recurring task</h3>
      {error && <div role="alert" className="flex items-center gap-2.5 bg-[#FDEDED] border border-[#F3C6C6] rounded-md px-3.5 py-3"><AlertCircle size={16} className="stroke-[#C62828]" /><span className="text-xs font-semibold text-[#C62828]">{error}</span></div>}
      <div><label htmlFor="r-title" className={lbl}>Task</label><input id="r-title" name="title" required maxLength={160} placeholder="e.g. Feed the goats" className={input} /></div>
      <div className="grid sm:grid-cols-3 gap-4">
        <div><label htmlFor="r-freq" className={lbl}>Repeats</label>
          <select id="r-freq" name="frequency" value={freq} onChange={(e) => setFreq(e.target.value)} className={input}><option value="daily">Every day</option><option value="weekly">Every week</option><option value="monthly">Every month</option></select></div>
        {freq === "weekly" && <div><label htmlFor="r-wd" className={lbl}>On</label><select id="r-wd" name="weekday" defaultValue="1" className={input}>{DAYS.map((d, i) => <option key={d} value={i}>{d}</option>)}</select></div>}
        {freq === "monthly" && <div><label htmlFor="r-dom" className={lbl}>Day of month</label><input id="r-dom" name="dayOfMonth" type="number" min={1} max={28} defaultValue={1} className={input} /></div>}
        <div><label htmlFor="r-pr" className={lbl}>Priority</label><select id="r-pr" name="priority" defaultValue="Medium" className={input}><option>Low</option><option>Medium</option><option>High</option></select></div>
      </div>
      <div className="grid sm:grid-cols-2 gap-4">
        <div><label htmlFor="r-start" className={lbl}>Starts</label><input id="r-start" name="startDate" type="date" required defaultValue={today} className={input} /></div>
        <div><label htmlFor="r-end" className={lbl}>Ends <span className="font-normal normal-case">(optional)</span></label><input id="r-end" name="endDate" type="date" className={input} /></div>
      </div>
      <div><label htmlFor="r-desc" className={lbl}>Instructions</label><textarea id="r-desc" name="description" rows={2} maxLength={2000} className={input} /></div>
      <fieldset><legend className={lbl}>Assign to</legend>
        <div className="grid sm:grid-cols-2 gap-2 max-h-40 overflow-y-auto border border-border rounded-md p-3">
          {members.map((m) => <label key={m.id} className="flex items-center gap-2.5 text-sm"><input type="checkbox" name="assignees" value={m.id} className="accent-[#1F6B45]" /> {m.name}</label>)}
        </div></fieldset>
      <div><label htmlFor="r-ck" className={lbl}>Checklist <span className="font-normal normal-case">(one per line)</span></label><textarea id="r-ck" name="checklist" rows={3} className={input} /></div>
      <div className="flex flex-wrap gap-6">
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="requiresEvidence" className="accent-[#1F6B45]" /> Require photo evidence</label>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="requiresVerification" className="accent-[#1F6B45]" /> Require verification</label>
      </div>
      <button type="submit" disabled={pending} className="btn-solid disabled:opacity-60">{pending ? <Loader2 size={15} className="animate-spin" /> : "Create recurring task"}</button>
    </form>
  );
}

export function RecurrenceToggle({ id, active }: { id: string; active: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <button type="button" disabled={pending} onClick={() => start(async () => { await setRecurrenceActive(id, !active); router.refresh(); })} className="inline-flex items-center gap-1.5 text-xs font-bold text-ink-soft hover:text-green">
      {active ? <><Pause size={13} /> Stop</> : <><Play size={13} /> Resume</>}
    </button>
  );
}
