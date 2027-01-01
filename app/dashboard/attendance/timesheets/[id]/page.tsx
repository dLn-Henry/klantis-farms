import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { DashboardTopbar } from "@/components/layout/DashboardTopbar";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { DecisionControls } from "@/components/approvals/DecisionControls";
import { ApprovalHistory } from "@/components/approvals/ApprovalHistory";
import { CorrectShiftForm } from "@/components/attendance/CorrectionForms";
import { SubmitWeekButton } from "@/components/attendance/SubmitWeekButton";
import { getTimesheetDetail } from "@/lib/data/repositories/attendance";
import { getHistoryFor } from "@/lib/data/repositories/approvals";
import { getAccess, can } from "@/lib/auth/access";
import { createClient } from "@/lib/supabase/server";
import { formatClock, formatDay, formatDuration, shiftMinutes, weekLabel } from "@/lib/attendance";
import { timeAgo } from "@/lib/notifications";

export const metadata: Metadata = { title: "Timesheet" };
export const dynamic = "force-dynamic";

export default async function TimesheetPage(props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  const ts = await getTimesheetDetail(params.id);
  if (!ts) notFound();
  const [access, history, { data: { user } }] = await Promise.all([getAccess(), getHistoryFor("timesheet", params.id), createClient().auth.getUser()]);
  const mine = ts.userId === user?.id;
  const canDecide = ts.status === "Submitted" && !mine && can(access, "timesheets.approve");
  const canFixHours = ts.status === "Changes Requested" && !mine && can(access, "attendance.adjust");

  return (
    <>
      <DashboardTopbar title="Attendance & Timesheets" />
      <div className="p-6 lg:p-8 max-w-[820px]">
        <Link href="/dashboard/attendance" className="inline-flex items-center gap-1.5 text-sm font-bold text-green mb-4"><ArrowLeft size={14} /> Back to attendance</Link>

        <div className="flex items-center gap-3 flex-wrap">
          <h2 className="text-xl font-extrabold">{ts.personName}</h2>
          <StatusBadge status={ts.status} />
        </div>
        <p className="text-sm text-ink-soft mt-1 mb-6">{ts.code} · {weekLabel(ts.weekStart)} · {formatDuration(ts.totalMinutes)} · submitted {timeAgo(ts.submittedAt)}</p>

        {ts.reviewNote && (ts.status === "Changes Requested" || ts.status === "Rejected") && (
          <p className="text-sm mb-6 bg-[#FFF4E0] border border-[#F0D9A8] rounded-md px-4 py-3 whitespace-pre-wrap"><span className="font-bold">{ts.reviewerName || "Reviewer"}&apos;s note: </span>{ts.reviewNote}</p>
        )}

        <section aria-label="Shifts">
          <h3 className="text-sm font-extrabold mb-2">Shifts</h3>
          <ul className="bg-white border border-border rounded-md divide-y divide-border">
            {ts.shifts.map((s) => {
              const adj = ts.adjustments.filter((a) => a.recordId === s.id);
              return (
                <li key={s.id} className="px-5 py-3.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-sm font-semibold">{formatDay(s.clockIn)} · {formatClock(s.clockIn)} – {s.clockOut ? formatClock(s.clockOut) : "open"}</span>
                    <span className="text-xs text-ink-soft">{formatDuration(shiftMinutes(s.clockIn, s.clockOut))}{s.source === "Manual" ? " · added by a manager" : ""}</span>
                  </div>
                  {adj.map((a) => (
                    <p key={a.id} className="text-xs text-ink-soft mt-1.5">
                      <span className="font-bold">{a.actorName}</span> {a.kind === "Added" ? "added this shift" : `changed it from ${a.oldIn ? formatClock(a.oldIn) : "?"}–${a.oldOut ? formatClock(a.oldOut) : "open"} to ${formatClock(a.newIn)}–${formatClock(a.newOut)}`} · {timeAgo(a.createdAt)} · &ldquo;{a.reason}&rdquo;
                    </p>
                  ))}
                  {canFixHours && <CorrectShiftForm recordId={s.id} clockIn={s.clockIn} clockOut={s.clockOut} />}
                </li>
              );
            })}
          </ul>
        </section>

        {canDecide && <div className="mt-6"><DecisionControls entityType="timesheet" entityId={ts.id} /></div>}
        {ts.status === "Submitted" && !canDecide && (
          <p className="text-sm text-ink-soft mt-6">{mine ? "Waiting for a manager to approve this timesheet." : "Waiting for someone with permission to approve it."}</p>
        )}
        {ts.status === "Changes Requested" && mine && (
          <div className="mt-6 flex items-center gap-4">
            <SubmitWeekButton weekStart={ts.weekStart} label="Resubmit" />
            <p className="text-xs text-ink-soft">A manager will correct the hours you queried. Resubmit once they have.</p>
          </div>
        )}
        {ts.status === "Changes Requested" && !mine && !canFixHours && (
          <p className="text-sm text-ink-soft mt-6">Returned for changes. It comes back to the queue when it is resubmitted.</p>
        )}

        <ApprovalHistory events={history} />
      </div>
    </>
  );
}
