"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { AlertCircle, Loader2, Trash2 } from "lucide-react";
import { createCalendarEvent, deleteCalendarEvent } from "@/lib/actions/calendar";

const input = "w-full border border-border rounded-md px-3 py-2.5 text-sm focus:outline-none focus:border-green bg-white";
const lbl = "block text-xs font-bold uppercase tracking-wide text-ink-soft mb-1.5";

export function CalendarEventForm({ defaultDate }: { defaultDate: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  return (
    <details className="bg-white border border-border rounded-md p-5 mb-6" open={false}>
      <summary className="text-sm font-extrabold uppercase tracking-wide cursor-pointer">Add an event</summary>
      <form
        action={(fd) => { setError(null); start(async () => { const r = await createCalendarEvent(fd); if (!r.success) setError(r.error); else router.refresh(); }); }}
        className="mt-4 grid sm:grid-cols-2 lg:grid-cols-4 gap-4 items-end"
      >
        {error && <div role="alert" className="sm:col-span-2 lg:col-span-4 flex items-center gap-2 bg-[#FDEDED] border border-[#F3C6C6] rounded-md px-3 py-2.5 text-xs font-semibold text-[#C62828]"><AlertCircle size={14} /> {error}</div>}
        <div className="lg:col-span-2"><label htmlFor="ev-title" className={lbl}>Title</label><input id="ev-title" name="title" required maxLength={120} className={input} /></div>
        <div><label htmlFor="ev-kind" className={lbl}>Type</label><select id="ev-kind" name="kind" defaultValue="Event" className={input}><option>Event</option><option>Appointment</option><option>Deadline</option><option>Reminder</option></select></div>
        <div><label htmlFor="ev-loc" className={lbl}>Where</label><input id="ev-loc" name="location" maxLength={120} className={input} /></div>
        <div><label htmlFor="ev-start" className={lbl}>From</label><input id="ev-start" name="startsOn" type="date" required defaultValue={defaultDate} className={input} /></div>
        <div><label htmlFor="ev-end" className={lbl}>To <span className="font-normal normal-case">(optional)</span></label><input id="ev-end" name="endsOn" type="date" className={input} /></div>
        <div><label htmlFor="ev-st" className={lbl}>Start time</label><input id="ev-st" name="startTime" type="time" className={input} /></div>
        <div><label htmlFor="ev-et" className={lbl}>End time</label><input id="ev-et" name="endTime" type="time" className={input} /></div>
        <div className="sm:col-span-2 lg:col-span-4"><label htmlFor="ev-desc" className={lbl}>Notes</label><input id="ev-desc" name="description" maxLength={1000} className={input} /></div>
        <button type="submit" disabled={pending} className="btn-solid disabled:opacity-60 justify-self-start">{pending ? <Loader2 size={15} className="animate-spin" /> : "Add to calendar"}</button>
      </form>
    </details>
  );
}

export function DeleteEventButton({ id, title }: { id: string; title: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <button type="button" disabled={pending} aria-label={`Delete ${title}`} onClick={() => { if (window.confirm(`Delete "${title}"?`)) start(async () => { await deleteCalendarEvent(id); router.refresh(); }); }} className="p-1.5 text-ink-soft hover:text-[#C62828]">
      {pending ? <Loader2 size={14} className="animate-spin" /> : <Trash2 size={14} />}
    </button>
  );
}
