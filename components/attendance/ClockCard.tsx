"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { AlertCircle, Loader2, LogIn, LogOut } from "lucide-react";
import { clockIn, clockOut } from "@/lib/actions/attendance";
import { formatClock, formatDuration, looksForgotten, shiftMinutes } from "@/lib/attendance";

// Shows whether you are on the clock and for how long. The time itself is taken by
// the database when you press the button (not by your phone), so it can't be faked.
export function ClockCard({ openSince }: { openSince: string | null }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState("");
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    if (!openSince) return;
    const t = setInterval(() => setNow(new Date()), 30_000);
    return () => clearInterval(t);
  }, [openSince]);

  function press() {
    setError("");
    start(async () => {
      const r = openSince ? await clockOut() : await clockIn();
      if (!r.success) setError(r.error);
      router.refresh();
    });
  }

  const forgotten = !!openSince && looksForgotten(openSince, now);

  return (
    <section className="bg-white border border-border rounded-md p-6" aria-label="Clock">
      {openSince ? (
        <>
          <p className="text-xs font-bold uppercase tracking-wide text-green">On the clock</p>
          <p className="text-3xl font-extrabold mt-1">{formatDuration(shiftMinutes(openSince, null, now))}</p>
          <p className="text-sm text-ink-soft mt-1">Since {formatClock(openSince)}</p>
        </>
      ) : (
        <>
          <p className="text-xs font-bold uppercase tracking-wide text-ink-soft">Not clocked in</p>
          <p className="text-sm text-ink-soft mt-1">Press the button when you start work, and again when you finish.</p>
        </>
      )}
      {forgotten && (
        <p role="alert" className="mt-3 flex gap-2 text-sm font-semibold text-[#B4801F]">
          <AlertCircle size={16} className="flex-shrink-0 mt-0.5" /> You&apos;ve been clocked in for over 12 hours. If you forgot to clock out, ask a manager to correct it.
        </p>
      )}
      {error && <p role="alert" className="mt-3 flex gap-2 text-sm font-semibold text-[#C62828]"><AlertCircle size={16} className="flex-shrink-0 mt-0.5" /> {error}</p>}
      <button type="button" onClick={press} disabled={pending} className={`mt-5 w-full sm:w-auto ${openSince ? "btn-outline" : "btn-solid"} !px-8 !py-3.5 disabled:opacity-60`}>
        {pending ? <Loader2 size={16} className="animate-spin" /> : openSince ? <LogOut size={16} /> : <LogIn size={16} />}
        {openSince ? "Clock out" : "Clock in"}
      </button>
    </section>
  );
}
