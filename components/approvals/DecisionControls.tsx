"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { AlertCircle, CheckCircle2, Loader2, RotateCcw, XCircle } from "lucide-react";
import { decideApproval } from "@/lib/actions/approvals";
import { validateDecision, type Decision, type EntityType } from "@/lib/approvals";

// Approve / Request changes / Reject. Returning or rejecting asks for a reason
// first. Used on the detail pages and in the Approvals queue.
export function DecisionControls({ entityType, entityId, compact = false }: { entityType: EntityType; entityId: string; compact?: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [mode, setMode] = useState<Decision | null>(null);
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const [done, setDone] = useState("");

  function send(decision: Decision) {
    const problem = validateDecision(decision, note);
    if (problem) { setError(problem); return; }
    setError("");
    start(async () => {
      const r = await decideApproval(entityType, entityId, decision, note);
      if (!r.success) { setError(r.error); return; }
      setDone(decision === "Approved" ? "Approved." : decision === "Rejected" ? "Rejected. They have been told why." : "Sent back with your note.");
      setMode(null); setNote("");
      router.refresh();
    });
  }

  if (done) {
    return <p role="status" className="inline-flex items-center gap-2 text-sm font-semibold"><CheckCircle2 size={16} className="stroke-green" /> {done}</p>;
  }

  const sz = compact ? "text-xs px-3 py-2" : "text-sm px-5 py-3";
  const outline = `inline-flex items-center gap-1.5 font-bold rounded-sm border border-border bg-white disabled:opacity-60 ${sz}`;

  return (
    <div className="space-y-3">
      {error && (
        <p role="alert" className="flex items-start gap-2 text-sm font-semibold text-[#C62828]"><AlertCircle size={16} className="mt-0.5 flex-shrink-0" /> {error}</p>
      )}
      {mode === null ? (
        <div className="flex flex-wrap gap-2">
          <button type="button" disabled={pending} onClick={() => send("Approved")} className={`btn-solid ${compact ? "!text-xs !px-3 !py-2" : ""} disabled:opacity-60`}>
            {pending ? <Loader2 size={14} className="animate-spin" /> : <CheckCircle2 size={14} />} Approve
          </button>
          <button type="button" disabled={pending} onClick={() => { setMode("Changes Requested"); setError(""); }} className={`${outline} hover:border-gold hover:text-[#B4801F]`}><RotateCcw size={14} /> Request changes</button>
          <button type="button" disabled={pending} onClick={() => { setMode("Rejected"); setError(""); }} className={`${outline} hover:border-[#C62828] hover:text-[#C62828]`}><XCircle size={14} /> Reject</button>
        </div>
      ) : (
        <div className="space-y-2">
          <label className="block text-sm font-bold" htmlFor={`note-${entityId}`}>
            {mode === "Rejected" ? "Why are you rejecting this?" : "What needs to change?"} <span className="font-normal text-ink-soft">(they will see this)</span>
          </label>
          <textarea id={`note-${entityId}`} value={note} onChange={(e) => setNote(e.target.value)} rows={3} maxLength={500}
            className="w-full border border-border rounded-md px-3 py-2 text-sm" autoFocus />
          <div className="flex gap-2">
            <button type="button" disabled={pending} onClick={() => send(mode)} className={`btn-solid ${compact ? "!text-xs !px-3 !py-2" : ""} disabled:opacity-60`}>
              {pending && <Loader2 size={14} className="animate-spin" />} {mode === "Rejected" ? "Reject" : "Send back"}
            </button>
            <button type="button" disabled={pending} onClick={() => { setMode(null); setError(""); }} className={outline}>Cancel</button>
          </div>
        </div>
      )}
    </div>
  );
}
