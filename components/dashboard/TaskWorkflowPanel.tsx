"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { AlertCircle, Loader2, Play, CheckCircle2, Send, ThumbsUp, ThumbsDown, XCircle, RotateCcw } from "lucide-react";
import { setTaskStatus } from "@/lib/actions/tasks";
import type { TaskStatus } from "@/lib/data/repositories/tasks";

type Props = {
  taskId: string; status: TaskStatus; requiresVerification: boolean; requiresEvidence: boolean; hasEvidence: boolean;
  rejectionNote: string; submittedBy: string; canEdit: boolean; canVerify: boolean; isAssignee: boolean; iSubmittedIt: boolean;
};

// Shows only the moves this person may actually make. The database re-checks
// every one (who, from which state, evidence, no self-verification).
export function TaskWorkflowPanel(p: Props) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [rejecting, setRejecting] = useState(false);
  const [note, setNote] = useState("");

  function go(status: TaskStatus, n?: string) {
    setError(null);
    start(async () => {
      const r = await setTaskStatus(p.taskId, status, n);
      if (!r.success) { setError(r.error); return; }
      setRejecting(false); setNote("");
      router.refresh();
    });
  }
  const btn = (label: string, Icon: typeof Play, onClick: () => void, kind: "solid" | "outline" | "danger" = "outline", disabled = false) => (
    <button key={label} type="button" disabled={pending || disabled} onClick={onClick}
      className={`${kind === "solid" ? "btn-solid" : kind === "danger" ? "inline-flex items-center gap-2 text-sm font-bold px-5 py-3 rounded-sm border border-border text-ink hover:border-[#C62828] hover:text-[#C62828]" : "btn-outline"} disabled:opacity-60 disabled:cursor-not-allowed`}>
      {pending ? <Loader2 size={15} className="animate-spin" /> : <Icon size={15} />} {label}
    </button>
  );

  const open = p.status === "Pending" || p.status === "In Progress";
  const canWork = p.isAssignee || p.canEdit;
  const needsPhoto = p.requiresEvidence && !p.hasEvidence;
  const actions: React.ReactNode[] = [];

  if (open && canWork) {
    if (p.status === "Pending") actions.push(btn("Start", Play, () => go("In Progress")));
    actions.push(p.requiresVerification
      ? btn("Submit for verification", Send, () => go("Awaiting Verification"), "solid", needsPhoto)
      : btn("Mark done", CheckCircle2, () => go("Completed"), "solid", needsPhoto));
  }
  if (p.status === "Awaiting Verification" && p.canVerify && !p.iSubmittedIt) {
    actions.push(btn("Approve", ThumbsUp, () => go("Completed"), "solid"));
    actions.push(btn("Send back…", ThumbsDown, () => setRejecting(true)));
  }
  if ((p.status === "Completed" || p.status === "Cancelled") && p.canEdit) actions.push(btn("Reopen", RotateCcw, () => go("Pending")));
  if (p.canEdit && p.status !== "Completed" && p.status !== "Cancelled") actions.push(btn("Cancel task", XCircle, () => { if (window.confirm("Cancel this task?")) go("Cancelled"); }, "danger"));

  return (
    <div className="bg-white border border-border rounded-md p-5">
      <h3 className="text-sm font-extrabold uppercase tracking-wide mb-4">Progress</h3>

      {error && <div role="alert" className="flex items-center gap-2.5 bg-[#FDEDED] border border-[#F3C6C6] rounded-md px-3.5 py-3 mb-4"><AlertCircle size={16} className="stroke-[#C62828] flex-shrink-0" /><span className="text-xs font-semibold text-[#C62828]">{error}</span></div>}

      {p.rejectionNote && p.status === "In Progress" && (
        <div className="bg-[#FDF3E3] border border-[#F0D9A8] rounded-md px-4 py-3 mb-4">
          <p className="text-xs font-extrabold uppercase tracking-wide text-[#8A5A00] mb-1">Sent back — please correct</p>
          <p className="text-sm">{p.rejectionNote}</p>
        </div>
      )}

      {p.status === "Awaiting Verification" && !(p.canVerify && !p.iSubmittedIt) && (
        <p className="text-sm text-ink-soft mb-3">
          {p.iSubmittedIt ? "You submitted this task. Someone else must approve it." : `Submitted${p.submittedBy ? ` by ${p.submittedBy}` : ""}. Waiting for a Farm Owner or Manager to verify it.`}
        </p>
      )}
      {open && needsPhoto && canWork && <p className="text-xs font-semibold text-[#8A5A00] mb-3">This task needs a photo as evidence first. Add one under Files below.</p>}

      {rejecting ? (
        <div>
          <label htmlFor="note" className="block text-xs font-bold uppercase tracking-wide text-ink-soft mb-1.5">What needs to be corrected?</label>
          <textarea id="note" value={note} onChange={(e) => setNote(e.target.value)} rows={3} maxLength={500} className="w-full border border-border rounded-md px-3.5 py-2.5 text-sm focus:outline-none focus:border-green" />
          <div className="flex gap-3 mt-3">
            {btn("Send back to assignee", ThumbsDown, () => go("In Progress", note), "solid", note.trim().length === 0)}
            <button type="button" onClick={() => setRejecting(false)} className="btn-outline">Cancel</button>
          </div>
        </div>
      ) : actions.length > 0 ? (
        <div className="flex flex-wrap gap-3">{actions}</div>
      ) : (
        <p className="text-sm text-ink-soft">{p.status === "Completed" ? "This task is complete." : p.status === "Cancelled" ? "This task was cancelled." : "No actions available to you."}</p>
      )}
    </div>
  );
}
