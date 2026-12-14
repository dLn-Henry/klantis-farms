"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { AlertCircle, CheckCircle2, Loader2 } from "lucide-react";
import { addMissingShift, correctShift } from "@/lib/actions/attendance";
import { isoToLocalInput } from "@/lib/attendance";

const field = "w-full border border-border rounded-md px-3 py-2 text-sm";
const label = "block text-xs font-bold text-ink-soft uppercase tracking-wide mb-1";
type Result = { success: true } | { success: false; error: string };

function useAction(run: (f: FormData) => Promise<Result>) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);
  const submit = (f: FormData) => { setError(""); setDone(false); start(async () => { const r = await run(f); if (!r.success) setError(r.error); else { setDone(true); router.refresh(); } }); };
  return { pending, error, done, submit };
}

const Status = ({ error, done }: { error: string; done: boolean }) => (
  <>
    {error && <p role="alert" className="flex gap-2 text-sm font-semibold text-[#C62828]"><AlertCircle size={16} className="flex-shrink-0 mt-0.5" /> {error}</p>}
    {done && <p role="status" className="flex gap-2 text-sm font-semibold"><CheckCircle2 size={16} className="stroke-green flex-shrink-0 mt-0.5" /> Saved. The change and your reason are on the record.</p>}
  </>
);

// A manager adds a shift someone forgot to clock. Always needs a reason; never for yourself.
export function AddShiftForm({ people }: { people: { userId: string; name: string }[] }) {
  const { pending, error, done, submit } = useAction(addMissingShift);
  return (
    <form action={submit} className="bg-white border border-border rounded-md p-5 space-y-4">
      <p className="text-xs text-ink-soft">Times are UTC (Ghana time). Hours in a week that has been submitted are locked.</p>
      <div className="grid sm:grid-cols-2 gap-4">
        <div className="sm:col-span-2"><label className={label} htmlFor="userId">Who worked?</label>
          <select id="userId" name="userId" required defaultValue="" className={field}><option value="" disabled>Choose a person…</option>
            {people.map((p) => <option key={p.userId} value={p.userId}>{p.name}</option>)}</select></div>
        <div><label className={label} htmlFor="clockIn">Started</label><input id="clockIn" name="clockIn" type="datetime-local" required className={field} /></div>
        <div><label className={label} htmlFor="clockOut">Finished</label><input id="clockOut" name="clockOut" type="datetime-local" required className={field} /></div>
        <div className="sm:col-span-2"><label className={label} htmlFor="reason">Reason</label><input id="reason" name="reason" required maxLength={300} className={field} placeholder="e.g. Forgot to clock in; confirmed by the supervisor" /></div>
      </div>
      <Status error={error} done={done} />
      <button type="submit" disabled={pending} className="btn-solid disabled:opacity-60">{pending && <Loader2 size={14} className="animate-spin" />} Add shift</button>
    </form>
  );
}

// Correct the times of one existing shift (e.g. set the clock-out someone forgot).
export function CorrectShiftForm({ recordId, clockIn, clockOut, suggestOut }: { recordId: string; clockIn: string; clockOut: string | null; suggestOut?: string }) {
  const { pending, error, done, submit } = useAction(correctShift);
  return (
    <form action={submit} className="mt-3 border border-border rounded-md p-4 space-y-3 bg-surface">
      <input type="hidden" name="recordId" value={recordId} />
      <div className="grid sm:grid-cols-2 gap-3">
        <div><label className={label} htmlFor={`in-${recordId}`}>Started</label><input id={`in-${recordId}`} name="clockIn" type="datetime-local" required defaultValue={isoToLocalInput(clockIn)} className={field} /></div>
        <div><label className={label} htmlFor={`out-${recordId}`}>Finished</label><input id={`out-${recordId}`} name="clockOut" type="datetime-local" required defaultValue={clockOut ? isoToLocalInput(clockOut) : suggestOut ?? ""} className={field} /></div>
      </div>
      <div><label className={label} htmlFor={`why-${recordId}`}>Reason</label><input id={`why-${recordId}`} name="reason" required maxLength={300} className={field} placeholder="Why are you changing this?" /></div>
      <Status error={error} done={done} />
      <button type="submit" disabled={pending} className="btn-outline !text-xs !px-3 !py-2 disabled:opacity-60">{pending && <Loader2 size={13} className="animate-spin" />} Save correction</button>
    </form>
  );
}
