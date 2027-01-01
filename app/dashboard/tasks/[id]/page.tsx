import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronLeft, Repeat, AlertTriangle, CalendarDays, ShieldCheck, Camera } from "lucide-react";
import { DashboardTopbar } from "@/components/layout/DashboardTopbar";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { TaskWorkflowPanel } from "@/components/dashboard/TaskWorkflowPanel";
import { AssigneesPanel, ChecklistPanel, FilesPanel, EditTaskPanel } from "@/components/dashboard/TaskPanels";
import { getTaskById, getTaskExtras, getAssignableFarmMembers } from "@/lib/data/repositories/tasks";
import { getAccess, can } from "@/lib/auth/access";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Task" };

const fmt = (d: string | null) => (d ? new Date(d).toLocaleDateString("en-GB") : "—");
const fmtTime = (d: string) => new Date(d).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

export default async function TaskDetailPage(props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  const [task, access] = await Promise.all([getTaskById(params.id), getAccess()]);
  if (!task) return notFound();
  const [extras, { data: { user } }] = await Promise.all([getTaskExtras(task.id), createClient().auth.getUser()]);

  const canEdit = can(access, "tasks.edit");
  const canVerify = can(access, "tasks.verify");
  const isAssignee = !!user && task.assignees.some((a) => a.id === user.id);
  const open = task.status === "Pending" || task.status === "In Progress";
  const canWork = canEdit || (isAssignee && can(access, "tasks.complete"));
  const candidates = canEdit ? await getAssignableFarmMembers() : [];
  const hasEvidence = extras.files.some((f) => f.kind === "Evidence");

  return (
    <>
      <DashboardTopbar title="Tasks" />
      <div className="p-6 lg:p-8">
        <Link href="/dashboard/tasks" className="inline-flex items-center gap-1 text-xs font-bold text-ink-soft hover:text-green mb-5"><ChevronLeft size={14} /> Back to Tasks</Link>

        <div className="flex flex-wrap items-start justify-between gap-3 mb-6">
          <div className="min-w-0">
            <h2 className="text-xl font-extrabold tracking-tight">{task.title}</h2>
            <div className="flex flex-wrap items-center gap-2.5 mt-2 text-xs text-ink-soft">
              <StatusBadge status={task.status} />
              {task.isOverdue && <span className="inline-flex items-center gap-1 font-bold text-[#C62828]"><AlertTriangle size={13} /> Overdue</span>}
              <span className="font-bold">{task.priority} priority</span>
              {task.isRecurring && <span className="inline-flex items-center gap-1"><Repeat size={12} /> Recurring</span>}
              {task.requiresVerification && <span className="inline-flex items-center gap-1"><ShieldCheck size={12} /> Needs verification</span>}
              {task.requiresEvidence && <span className="inline-flex items-center gap-1"><Camera size={12} /> Needs photo</span>}
            </div>
          </div>
          <dl className="text-xs text-ink-soft grid grid-cols-2 gap-x-6 gap-y-1">
            <dt className="font-bold">Start</dt><dd>{fmt(task.startDate)}</dd>
            <dt className="font-bold">Due</dt><dd className={task.isOverdue ? "text-[#C62828] font-bold" : ""}>{fmt(task.dueDate)}</dd>
            <dt className="font-bold">Created by</dt><dd>{task.createdBy}</dd>
          </dl>
        </div>

        <div className="grid lg:grid-cols-[1fr_340px] gap-6 items-start">
          <div className="space-y-6 min-w-0">
            <TaskWorkflowPanel
              taskId={task.id} status={task.status} requiresVerification={task.requiresVerification}
              requiresEvidence={task.requiresEvidence} hasEvidence={hasEvidence} rejectionNote={task.rejectionNote}
              submittedBy={task.submittedBy} canEdit={canEdit} canVerify={canVerify} isAssignee={isAssignee}
              iSubmittedIt={!!user && task.submittedById === user.id}
            />
            {task.description && (
              <section className="bg-white border border-border rounded-md p-5">
                <h3 className="text-sm font-extrabold uppercase tracking-wide mb-2">Instructions</h3>
                <p className="text-sm leading-relaxed whitespace-pre-line">{task.description}</p>
              </section>
            )}
            <ChecklistPanel taskId={task.id} items={extras.checklist} canEdit={canEdit} canTick={canEdit || (isAssignee && can(access, "tasks.complete") && open)} />
            <FilesPanel
              taskId={task.id} farmId={extras.farmId} files={extras.files} requiresEvidence={task.requiresEvidence}
              canAddInstruction={canEdit} canAddEvidence={(isAssignee && can(access, "tasks.complete") && open) || canEdit}
              canRemove={canEdit || (isAssignee && open)}
            />
            {canEdit && <EditTaskPanel task={task} />}
          </div>

          <aside className="space-y-6">
            <AssigneesPanel taskId={task.id} assignees={task.assignees} candidates={candidates} canEdit={canEdit} />

            {(task.submittedBy || task.verifiedBy) && (
              <section className="bg-white border border-border rounded-md p-5 text-sm space-y-1.5">
                <h3 className="text-sm font-extrabold uppercase tracking-wide mb-2">Verification</h3>
                {task.submittedBy && <p><span className="text-ink-soft">Submitted by</span> <b>{task.submittedBy}</b>{task.submittedAt ? <span className="text-ink-soft"> · {fmtTime(task.submittedAt)}</span> : null}</p>}
                {task.verifiedBy && <p><span className="text-ink-soft">Approved by</span> <b>{task.verifiedBy}</b>{task.verifiedAt ? <span className="text-ink-soft"> · {fmtTime(task.verifiedAt)}</span> : null}</p>}
              </section>
            )}

            <section className="bg-white border border-border rounded-md p-5">
              <h3 className="text-sm font-extrabold uppercase tracking-wide mb-3 flex items-center gap-2"><CalendarDays size={14} /> History</h3>
              {extras.events.length === 0 ? <p className="text-sm text-ink-soft">No history yet.</p> : (
                <ol className="space-y-3">
                  {extras.events.map((e) => (
                    <li key={e.id} className="text-sm">
                      <p><b className="font-bold">{e.event}</b>{e.detail ? <span className="text-ink-soft"> — {e.detail}</span> : null}</p>
                      <p className="text-[11px] text-ink-soft">{e.actor} · {fmtTime(e.at)}</p>
                    </li>
                  ))}
                </ol>
              )}
            </section>
          </aside>
        </div>
      </div>
    </>
  );
}
