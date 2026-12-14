"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Send } from "lucide-react";
import { submitTimesheet } from "@/lib/actions/attendance";

export function SubmitWeekButton({ weekStart, label = "Submit week" }: { weekStart: string; label?: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState("");
  return (
    <span className="inline-flex flex-col items-end gap-1">
      <button type="button" disabled={pending} className="btn-solid !text-xs !px-3 !py-2 disabled:opacity-60"
        onClick={() => { setError(""); start(async () => { const r = await submitTimesheet(weekStart); if (!r.success) setError(r.error); router.refresh(); }); }}>
        {pending ? <Loader2 size={13} className="animate-spin" /> : <Send size={13} />} {label}
      </button>
      {error && <span role="alert" className="text-xs font-semibold text-[#C62828] max-w-[260px] text-right">{error}</span>}
    </span>
  );
}
