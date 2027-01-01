"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { AlertCircle, Loader2, X, Plus, Paperclip, FileText, Trash2, UserPlus } from "lucide-react";
import {
  addAssignee, removeAssignee, addChecklistItem, setChecklistItemDone, removeChecklistItem,
  deleteTaskFile, updateTask,
} from "@/lib/actions/tasks";
import { MAX_FILES_PER_TASK, uploadTaskFiles } from "@/lib/media/task-upload";
import { formatBytes } from "@/lib/media/constants";
import type { ChecklistItem, Person, TaskFile, Task } from "@/lib/data/repositories/tasks";

const input = "w-full border border-border rounded-md px-3 py-2.5 text-sm focus:outline-none focus:border-green bg-white";
const card = "bg-white border border-border rounded-md p-5";
const h3 = "text-sm font-extrabold uppercase tracking-wide mb-3";

function Err({ msgs }: { msgs: string[] }) {
  if (msgs.length === 0) return null;
  return <ul className="mb-3 space-y-1">{msgs.map((m) => <li key={m} className="flex items-center gap-2 text-xs font-semibold text-[#C62828]"><AlertCircle size={13} /> {m}</li>)}</ul>;
}

// ---------------------------------------------------------------- assignees
export function AssigneesPanel({ taskId, assignees, candidates, canEdit }: { taskId: string; assignees: Person[]; candidates: Person[]; canEdit: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [err, setErr] = useState<string[]>([]);
  const [pick, setPick] = useState("");
  const free = candidates.filter((c) => !assignees.some((a) => a.id === c.id));

  const run = (fn: () => Promise<{ success: boolean; error?: string }>) =>
    start(async () => { setErr([]); const r = await fn(); if (!r.success) setErr([r.error ?? "Something went wrong."]); else { setPick(""); router.refresh(); } });

  return (
    <section className={card}>
      <h3 className={h3}>Assigned to ({assignees.length})</h3>
      <Err msgs={err} />
      {assignees.length === 0 ? <p className="text-sm text-ink-soft">Nobody is assigned yet.</p> : (
        <ul className="flex flex-wrap gap-2">
          {assignees.map((a) => (
            <li key={a.id} className="inline-flex items-center gap-1.5 bg-mist text-green text-xs font-bold pl-3 pr-2 py-1.5 rounded-full">
              {a.name}
              {canEdit && <button type="button" disabled={pending} onClick={() => run(() => removeAssignee(taskId, a.id))} aria-label={`Remove ${a.name}`} className="p-0.5 hover:text-[#C62828]"><X size={13} /></button>}
            </li>
          ))}
        </ul>
      )}
      {canEdit && free.length > 0 && (
        <div className="flex gap-2 mt-4">
          <select value={pick} onChange={(e) => setPick(e.target.value)} className={input} aria-label="Add a person"><option value="">Add a person…</option>{free.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}</select>
          <button type="button" disabled={!pick || pending} onClick={() => run(() => addAssignee(taskId, pick))} className="btn-outline disabled:opacity-60 whitespace-nowrap">{pending ? <Loader2 size={14} className="animate-spin" /> : <UserPlus size={14} />} Add</button>
        </div>
      )}
    </section>
  );
}

// ---------------------------------------------------------------- checklist
export function ChecklistPanel({ taskId, items, canEdit, canTick }: { taskId: string; items: ChecklistItem[]; canEdit: boolean; canTick: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [err, setErr] = useState<string[]>([]);
  const [text, setText] = useState("");
  const done = items.filter((i) => i.done).length;
  const pct = items.length ? Math.round((done / items.length) * 100) : 0;

  const run = (fn: () => Promise<{ success: boolean; error?: string }>) =>
    start(async () => { setErr([]); const r = await fn(); if (!r.success) setErr([r.error ?? "Something went wrong."]); else { setText(""); router.refresh(); } });

  if (items.length === 0 && !canEdit) return null;
  return (
    <section className={card}>
      <div className="flex items-center justify-between mb-3"><h3 className="text-sm font-extrabold uppercase tracking-wide">Checklist</h3>
        {items.length > 0 && <span className="text-xs font-bold text-ink-soft">{done} of {items.length} · {pct}%</span>}</div>
      {items.length > 0 && <div className="h-1.5 bg-surface rounded-full mb-4 overflow-hidden" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}><div className="h-full bg-green transition-all" style={{ width: `${pct}%` }} /></div>}
      <Err msgs={err} />
      <ul className="space-y-1.5">
        {items.map((i) => (
          <li key={i.id} className="flex items-center gap-3 group">
            <input id={`ck-${i.id}`} type="checkbox" checked={i.done} disabled={!canTick || pending} onChange={(e) => run(() => setChecklistItemDone(taskId, i.id, e.target.checked))} className="w-4 h-4 accent-[#1F6B45]" />
            <label htmlFor={`ck-${i.id}`} className={`flex-1 text-sm ${i.done ? "line-through text-ink-soft" : ""}`}>{i.label}{i.done && i.doneBy && <span className="text-[11px] text-ink-soft no-underline"> · {i.doneBy}</span>}</label>
            {canEdit && <button type="button" disabled={pending} onClick={() => run(() => removeChecklistItem(taskId, i.id))} aria-label={`Remove ${i.label}`} className="p-1 text-ink-soft hover:text-[#C62828] opacity-0 group-hover:opacity-100 focus:opacity-100"><Trash2 size={14} /></button>}
          </li>
        ))}
      </ul>
      {canEdit && (
        <div className="flex gap-2 mt-4">
          <input value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); if (text.trim()) run(() => addChecklistItem(taskId, text)); } }} maxLength={200} placeholder="Add a checklist item" className={input} />
          <button type="button" disabled={!text.trim() || pending} onClick={() => run(() => addChecklistItem(taskId, text))} className="btn-outline disabled:opacity-60"><Plus size={14} /> Add</button>
        </div>
      )}
    </section>
  );
}

// ---------------------------------------------------------------- files
export function FilesPanel({ taskId, farmId, files, canAddInstruction, canAddEvidence, canRemove, requiresEvidence }: {
  taskId: string; farmId: string | null; files: TaskFile[]; canAddInstruction: boolean; canAddEvidence: boolean; canRemove: boolean; requiresEvidence: boolean;
}) {
  const router = useRouter();
  const instr = useRef<HTMLInputElement>(null);
  const evid = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string[]>([]);
  const [pending, start] = useTransition();
  const room = MAX_FILES_PER_TASK - files.length;

  async function add(list: FileList | null, kind: "Instruction" | "Evidence", ref: React.RefObject<HTMLInputElement | null>) {
    if (!list || list.length === 0 || !farmId) return;
    setBusy(true); setErr([]);
    const failures = await uploadTaskFiles(Array.from(list).slice(0, Math.max(0, room)), farmId, taskId, kind);
    if (list.length > room) failures.push(`Only ${MAX_FILES_PER_TASK} files per task.`);
    setErr(failures); setBusy(false);
    if (ref.current) ref.current.value = "";
    router.refresh();
  }
  const remove = (id: string, name: string) => {
    if (!window.confirm(`Remove "${name}"?`)) return;
    start(async () => { const r = await deleteTaskFile(id); if (!r.success) setErr([r.error]); else router.refresh(); });
  };

  const group = (title: string, kind: "Instruction" | "Evidence") => {
    const list = files.filter((f) => f.kind === kind);
    if (list.length === 0) return null;
    return (
      <div className="mb-4">
        <h4 className="text-[11px] font-bold uppercase tracking-wider text-ink-soft mb-2">{title}</h4>
        <ul className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {list.map((f) => (
            <li key={f.id} className="border border-border rounded-md overflow-hidden bg-surface">
              <a href={f.url ?? undefined} target="_blank" rel="noopener noreferrer" className="aspect-[4/3] bg-white flex items-center justify-center">
                {f.mime.startsWith("image/") && f.url
                  // eslint-disable-next-line @next/next/no-img-element
                  ? <img src={f.url} alt={f.name} loading="lazy" className="w-full h-full object-cover" />
                  : <FileText size={32} className="stroke-ink-soft" />}
              </a>
              <div className="flex items-center gap-2 px-3 py-2">
                <span className="min-w-0 flex-1"><b className="text-xs block truncate" title={f.name}>{f.name}</b><span className="text-[11px] text-ink-soft">{formatBytes(f.size)} · {f.uploadedBy}</span></span>
                {canRemove && <button type="button" disabled={pending} onClick={() => remove(f.id, f.name)} aria-label={`Remove ${f.name}`} className="p-1.5 text-ink-soft hover:text-[#C62828]"><Trash2 size={14} /></button>}
              </div>
            </li>
          ))}
        </ul>
      </div>
    );
  };

  const picker = (id: string, label: string, kind: "Instruction" | "Evidence", ref: React.RefObject<HTMLInputElement | null>) => (
    <>
      <input ref={ref} id={id} type="file" multiple accept="image/jpeg,image/png,image/webp,application/pdf" className="sr-only" onChange={(e) => add(e.target.files, kind, ref)} disabled={busy} />
      <label htmlFor={id} className={`btn-outline inline-flex items-center gap-2 cursor-pointer ${busy ? "opacity-60 pointer-events-none" : ""}`}>{busy ? <Loader2 size={15} className="animate-spin" /> : <Paperclip size={15} />} {label}</label>
    </>
  );

  if (files.length === 0 && !canAddInstruction && !canAddEvidence) return null;
  return (
    <section className={card}>
      <h3 className={h3}>Files ({files.length})</h3>
      {requiresEvidence && <p className="text-xs text-ink-soft mb-3">This task needs a photo as evidence before it can be finished.</p>}
      <Err msgs={err} />
      {group("Instructions", "Instruction")}
      {group("Evidence", "Evidence")}
      {files.length === 0 && <p className="text-sm text-ink-soft mb-3">No files yet.</p>}
      {room > 0 && <div className="flex flex-wrap gap-3">
        {canAddEvidence && picker(`ev-${taskId}`, "Add photo evidence", "Evidence", evid)}
        {canAddInstruction && picker(`in-${taskId}`, "Add instructions", "Instruction", instr)}
      </div>}
    </section>
  );
}

// ---------------------------------------------------------------- edit details
export function EditTaskPanel({ task }: { task: Task }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [err, setErr] = useState<string[]>([]);
  return (
    <details className={card}>
      <summary className="text-sm font-extrabold uppercase tracking-wide cursor-pointer">Edit details</summary>
      <form
        className="mt-4 space-y-4"
        action={(fd) => start(async () => { setErr([]); const r = await updateTask(task.id, fd); if (!r.success) setErr([r.error]); else router.refresh(); })}
      >
        <Err msgs={err} />
        <input name="title" required defaultValue={task.title} maxLength={160} className={input} aria-label="Title" />
        <textarea name="description" rows={3} defaultValue={task.description} maxLength={2000} className={input} aria-label="Instructions" />
        <div className="grid sm:grid-cols-3 gap-3">
          <select name="priority" defaultValue={task.priority} className={input} aria-label="Priority"><option>Low</option><option>Medium</option><option>High</option></select>
          <input name="startDate" type="date" defaultValue={task.startDate ?? ""} className={input} aria-label="Start" />
          <input name="dueDate" type="date" defaultValue={task.dueDate ?? ""} className={input} aria-label="Due" />
        </div>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="requiresEvidence" defaultChecked={task.requiresEvidence} className="accent-[#1F6B45]" /> Require photo evidence</label>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="requiresVerification" defaultChecked={task.requiresVerification} className="accent-[#1F6B45]" /> Require verification</label>
        <button type="submit" disabled={pending} className="btn-solid disabled:opacity-60">{pending ? <Loader2 size={15} className="animate-spin" /> : "Save changes"}</button>
      </form>
    </details>
  );
}
