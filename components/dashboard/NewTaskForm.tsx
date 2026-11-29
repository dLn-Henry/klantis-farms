"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { AlertCircle, Loader2 } from "lucide-react";
import { createTask } from "@/lib/actions/tasks";

const input = "w-full border border-border rounded-md px-3.5 py-2.5 text-sm focus:outline-none focus:border-green bg-white";
const label = "block text-xs font-bold uppercase tracking-wide text-ink-soft mb-1.5";

export function NewTaskForm({ members }: { members: { id: string; name: string }[] }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);

  return (
    <form
      action={(fd) => {
        setError(null);
        start(async () => {
          const r = await createTask(fd);
          if (!r.success) { setError(r.error); return; }
          router.push(`/dashboard/tasks/${r.id}`);
        });
      }}
      className="max-w-[680px] space-y-5"
    >
      {error && (
        <div role="alert" className="flex items-center gap-3 bg-[#FDEDED] border border-[#F3C6C6] rounded-md px-4 py-3.5">
          <AlertCircle size={18} className="stroke-[#C62828] flex-shrink-0" />
          <span className="text-sm font-semibold text-[#C62828]">{error}</span>
        </div>
      )}

      <div><label htmlFor="title" className={label}>Task</label><input id="title" name="title" required maxLength={160} placeholder="e.g. Irrigate Field B" className={input} /></div>
      <div><label htmlFor="description" className={label}>Instructions</label><textarea id="description" name="description" rows={3} maxLength={2000} className={input} /></div>

      <div className="grid sm:grid-cols-3 gap-4">
        <div><label htmlFor="priority" className={label}>Priority</label>
          <select id="priority" name="priority" defaultValue="Medium" className={input}><option>Low</option><option>Medium</option><option>High</option></select></div>
        <div><label htmlFor="startDate" className={label}>Start</label><input id="startDate" name="startDate" type="date" className={input} /></div>
        <div><label htmlFor="dueDate" className={label}>Due</label><input id="dueDate" name="dueDate" type="date" className={input} /></div>
      </div>

      <fieldset>
        <legend className={label}>Assign to <span className="font-normal normal-case">(one or more people)</span></legend>
        {members.length === 0 ? <p className="text-sm text-ink-soft">No team members to assign yet.</p> : (
          <div className="grid sm:grid-cols-2 gap-2 max-h-52 overflow-y-auto border border-border rounded-md p-3 bg-white">
            {members.map((m) => (
              <label key={m.id} className="flex items-center gap-2.5 text-sm cursor-pointer"><input type="checkbox" name="assignees" value={m.id} className="accent-[#1F6B45]" /> {m.name}</label>
            ))}
          </div>
        )}
      </fieldset>

      <div>
        <label htmlFor="checklist" className={label}>Checklist <span className="font-normal normal-case">(one item per line, optional)</span></label>
        <textarea id="checklist" name="checklist" rows={4} placeholder={"Open the valve\nCheck the pressure\nClose the valve"} className={input} />
      </div>

      <div className="space-y-2.5 bg-surface border border-border rounded-md p-4">
        <label className="flex items-start gap-2.5 text-sm cursor-pointer">
          <input type="checkbox" name="requiresEvidence" className="mt-0.5 accent-[#1F6B45]" />
          <span><b>Require photo evidence</b><span className="block text-xs text-ink-soft">The task can&apos;t be finished until a photo is attached.</span></span>
        </label>
        <label className="flex items-start gap-2.5 text-sm cursor-pointer">
          <input type="checkbox" name="requiresVerification" className="mt-0.5 accent-[#1F6B45]" />
          <span><b>Require verification</b><span className="block text-xs text-ink-soft">When done, the task goes to a Farm Owner or Manager to approve or send back. Nobody can approve their own work.</span></span>
        </label>
      </div>

      <button type="submit" disabled={pending} className="btn-solid disabled:opacity-60">{pending ? <Loader2 size={15} className="animate-spin" /> : "Create task"}</button>
    </form>
  );
}
