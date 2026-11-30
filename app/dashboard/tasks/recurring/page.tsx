import type { Metadata } from "next";
import Link from "next/link";
import { ChevronLeft, Repeat } from "lucide-react";
import { DashboardTopbar } from "@/components/layout/DashboardTopbar";
import { NoAccess } from "@/components/dashboard/NoAccess";
import { RecurringTaskForm, RecurrenceToggle, describeRecurrence } from "@/components/dashboard/RecurringTaskForm";
import { getRecurrences, getAssignableFarmMembers } from "@/lib/data/repositories/tasks";
import { getAccess, can } from "@/lib/auth/access";

export const metadata: Metadata = { title: "Recurring tasks" };

export default async function RecurringTasksPage() {
  const access = await getAccess();
  if (!can(access, "tasks.view")) return <NoAccess section="recurring tasks" roles={access.roles} />;
  const [list, members] = await Promise.all([getRecurrences(), getAssignableFarmMembers()]);
  const canCreate = can(access, "tasks.create");
  const canEdit = can(access, "tasks.edit");

  return (
    <>
      <DashboardTopbar title="Tasks" />
      <div className="p-6 lg:p-8">
        <Link href="/dashboard/tasks" className="inline-flex items-center gap-1 text-xs font-bold text-ink-soft hover:text-green mb-5"><ChevronLeft size={14} /> Back to Tasks</Link>
        <h2 className="text-lg font-extrabold mb-1">Recurring tasks</h2>
        <p className="text-sm text-ink-soft mb-6 max-w-[620px]">Set a job up once and it appears as a normal task each time it&apos;s due (feeding, cleaning, watering, inspections). Stopping one keeps the tasks already created.</p>

        <div className="grid xl:grid-cols-[1fr_minmax(0,720px)] gap-8 items-start">
          <section>
            {list.length === 0 ? (
              <div className="bg-white border border-border rounded-md p-8 text-center"><span className="w-12 h-12 rounded-full bg-mist flex items-center justify-center mx-auto mb-3"><Repeat size={22} className="stroke-green" /></span><p className="text-sm font-semibold">No recurring tasks yet.</p></div>
            ) : (
              <ul className="space-y-3">
                {list.map((r) => (
                  <li key={r.id} className={`bg-white border border-border rounded-md p-4 ${r.active ? "" : "opacity-60"}`}>
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0"><p className="font-bold">{r.title}</p>
                        <p className="text-xs text-ink-soft mt-0.5">{describeRecurrence(r)} · from {new Date(r.startDate).toLocaleDateString("en-GB")}{r.endDate ? ` to ${new Date(r.endDate).toLocaleDateString("en-GB")}` : ""}</p>
                        <p className="text-xs text-ink-soft mt-1">{r.assignees.length ? r.assignees.map((a) => a.name).join(", ") : "Unassigned"}{r.checklist.length ? ` · ${r.checklist.length} checklist items` : ""}{r.requiresVerification ? " · needs verification" : ""}{r.requiresEvidence ? " · needs photo" : ""}</p></div>
                      {canEdit && <RecurrenceToggle id={r.id} active={r.active} />}
                    </div>
                    {!r.active && <p className="text-[11px] font-bold text-ink-soft mt-2">Stopped</p>}
                  </li>
                ))}
              </ul>
            )}
          </section>
          {canCreate && <RecurringTaskForm members={members} />}
        </div>
      </div>
    </>
  );
}
