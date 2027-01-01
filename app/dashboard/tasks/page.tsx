import type { Metadata } from "next";
import Link from "next/link";
import { Plus, Repeat, CalendarDays, AlertTriangle, ListChecks } from "lucide-react";
import { DashboardTopbar } from "@/components/layout/DashboardTopbar";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { ensureRecurringTasks, getAllTasks, type Task } from "@/lib/data/repositories/tasks";
import { getAccess, can } from "@/lib/auth/access";

export const metadata: Metadata = { title: "Tasks" };

const PRIORITY_STYLE: Record<string, string> = { High: "text-[#C62828]", Medium: "text-[#B4801F]", Low: "text-ink-soft" };
type View = "open" | "overdue" | "verify" | "done" | "all";
const VIEWS: { key: View; label: string; match: (t: Task) => boolean }[] = [
  { key: "open", label: "Open", match: (t) => t.status === "Pending" || t.status === "In Progress" },
  { key: "overdue", label: "Overdue", match: (t) => t.isOverdue },
  { key: "verify", label: "Awaiting verification", match: (t) => t.status === "Awaiting Verification" },
  { key: "done", label: "Completed", match: (t) => t.status === "Completed" },
  { key: "all", label: "All", match: () => true },
];

export default async function TasksPage(props: { searchParams: Promise<{ view?: string }> }) {
  const searchParams = await props.searchParams;
  await ensureRecurringTasks();   // create any recurring occurrences that are now due (idempotent)
  const [access, tasks] = await Promise.all([getAccess(), getAllTasks()]);
  const seesAll = can(access, "tasks.view");
  const view = (VIEWS.find((v) => v.key === searchParams.view)?.key ?? "open") as View;
  const shown = tasks.filter(VIEWS.find((v) => v.key === view)!.match);

  // Real counts from the tasks this person can see (never sample figures).
  const counts = Object.fromEntries(VIEWS.map((v) => [v.key, tasks.filter(v.match).length])) as Record<View, number>;

  // Workload by person (managers only: they see every task).
  const byPerson = new Map<string, { name: string; open: number; overdue: number; done: number }>();
  if (seesAll) {
    for (const t of tasks) for (const a of t.assignees) {
      const row = byPerson.get(a.id) ?? { name: a.name, open: 0, overdue: 0, done: 0 };
      if (t.status === "Completed") row.done++;
      else if (t.status !== "Cancelled") { row.open++; if (t.isOverdue) row.overdue++; }
      byPerson.set(a.id, row);
    }
  }
  const people = Array.from(byPerson.values()).sort((a, b) => b.open - a.open).slice(0, 8);

  return (
    <>
      <DashboardTopbar title="Tasks" />
      <div className="p-6 lg:p-8">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
          <div>
            <h2 className="text-lg font-extrabold">Tasks</h2>
            <p className="text-sm text-ink-soft mt-0.5">{seesAll ? "Everything assigned across the farm, and what needs attention." : "The tasks assigned to you."}</p>
          </div>
          <div className="flex flex-wrap gap-2.5">
            <Link href="/dashboard/calendar" className="btn-outline"><CalendarDays size={15} /> Calendar</Link>
            {seesAll && <Link href="/dashboard/tasks/recurring" className="btn-outline"><Repeat size={15} /> Recurring</Link>}
            {can(access, "tasks.create") && <Link href="/dashboard/tasks/new" className="btn-solid"><Plus size={15} /> New Task</Link>}
          </div>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
          {([["open", "Open"], ["overdue", "Overdue"], ["verify", "Awaiting verification"], ["done", "Completed"]] as [View, string][]).map(([k, l]) => (
            <Link key={k} href={`/dashboard/tasks?view=${k}`} className={`bg-white border rounded-md p-4 hover:border-green ${view === k ? "border-green" : "border-border"}`}>
              <p className={`text-2xl font-extrabold ${k === "overdue" && counts[k] > 0 ? "text-[#C62828]" : ""}`}>{counts[k]}</p>
              <p className="text-xs text-ink-soft mt-0.5">{l}</p>
            </Link>
          ))}
        </div>

        <div className="flex flex-wrap gap-2 mb-4" role="tablist" aria-label="Task filter">
          {VIEWS.map((v) => (
            <Link key={v.key} href={`/dashboard/tasks?view=${v.key}`} role="tab" aria-selected={view === v.key}
              className={`px-3.5 py-1.5 rounded-full text-xs font-bold border ${view === v.key ? "bg-green text-white border-green" : "bg-white text-ink-soft border-border hover:border-green"}`}>
              {v.label} <span className="opacity-70">{counts[v.key]}</span>
            </Link>
          ))}
        </div>

        {shown.length === 0 ? (
          <div className="bg-white border border-border rounded-md p-10 text-center">
            <span className="w-12 h-12 rounded-full bg-mist flex items-center justify-center mx-auto mb-3"><ListChecks size={22} className="stroke-green" /></span>
            <p className="text-sm font-semibold">{tasks.length === 0 ? "No tasks yet." : "No tasks match this filter."}</p>
            {tasks.length === 0 && can(access, "tasks.create") && <Link href="/dashboard/tasks/new" className="btn-solid inline-flex mt-4">Create the first task</Link>}
          </div>
        ) : (
          <div className="bg-white border border-border rounded-md overflow-hidden overflow-x-auto">
            <table className="w-full text-sm">
              <thead><tr className="text-left text-[11px] font-bold uppercase tracking-wide text-ink-soft bg-surface">
                <th className="px-5 py-3">Task</th><th className="px-5 py-3">Assigned to</th><th className="px-5 py-3">Priority</th><th className="px-5 py-3">Due</th><th className="px-5 py-3">Status</th>
              </tr></thead>
              <tbody>
                {shown.map((t) => (
                  <tr key={t.id} className="border-t border-border hover:bg-surface/60">
                    <td className="px-5 py-3.5">
                      <Link href={`/dashboard/tasks/${t.id}`} className="font-bold hover:text-green">{t.title}</Link>
                      <div className="flex flex-wrap items-center gap-2 mt-0.5 text-[11px] text-ink-soft">
                        {t.isRecurring && <span className="inline-flex items-center gap-1"><Repeat size={11} /> Recurring</span>}
                        {t.checklistTotal > 0 && <span>{t.checklistDone}/{t.checklistTotal} done</span>}
                        {t.requiresVerification && <span>Needs verification</span>}
                        {t.requiresEvidence && <span>Needs photo</span>}
                      </div>
                    </td>
                    <td className="px-5 py-3.5 text-ink-soft">{t.assignees.length === 0 ? "—" : t.assignees.map((a) => a.name).join(", ")}</td>
                    <td className={`px-5 py-3.5 font-bold ${PRIORITY_STYLE[t.priority] ?? ""}`}>{t.priority}</td>
                    <td className="px-5 py-3.5 whitespace-nowrap">
                      {t.dueDate ? new Date(t.dueDate).toLocaleDateString("en-GB") : "—"}
                      {t.isOverdue && <span className="ml-2 inline-flex items-center gap-1 text-[11px] font-bold text-[#C62828]"><AlertTriangle size={12} /> Overdue</span>}
                    </td>
                    <td className="px-5 py-3.5"><StatusBadge status={t.status} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {people.length > 0 && (
          <section className="mt-8">
            <h3 className="text-sm font-extrabold uppercase tracking-wide mb-3">Team workload</h3>
            <div className="bg-white border border-border rounded-md overflow-hidden overflow-x-auto">
              <table className="w-full text-sm">
                <thead><tr className="text-left text-[11px] font-bold uppercase tracking-wide text-ink-soft bg-surface"><th className="px-5 py-3">Person</th><th className="px-5 py-3">Open</th><th className="px-5 py-3">Overdue</th><th className="px-5 py-3">Completed</th></tr></thead>
                <tbody>{people.map((p) => (
                  <tr key={p.name} className="border-t border-border"><td className="px-5 py-3 font-semibold">{p.name}</td><td className="px-5 py-3">{p.open}</td>
                    <td className={`px-5 py-3 ${p.overdue ? "font-bold text-[#C62828]" : ""}`}>{p.overdue}</td><td className="px-5 py-3">{p.done}</td></tr>
                ))}</tbody>
              </table>
            </div>
          </section>
        )}
      </div>
    </>
  );
}
