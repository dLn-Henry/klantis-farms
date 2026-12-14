import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Clock } from "lucide-react";
import { DashboardTopbar } from "@/components/layout/DashboardTopbar";
import { ClockCard } from "@/components/attendance/ClockCard";
import { SubmitWeekButton } from "@/components/attendance/SubmitWeekButton";
import { AddShiftForm, CorrectShiftForm } from "@/components/attendance/CorrectionForms";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { getAccess, can } from "@/lib/auth/access";
import { createClient } from "@/lib/supabase/server";
import { getMyShifts, getMyTimesheets, getOpenShifts, getTeamNames, getTeamTimesheets } from "@/lib/data/repositories/attendance";
import {
  WEEK_STATE_TEXT, formatClock, formatDay, formatDuration, looksForgotten, recentWeeks, shiftMinutes, shiftsInWeek, weekLabel, weekState, weekTotalMinutes,
} from "@/lib/attendance";

export const metadata: Metadata = { title: "Attendance & Timesheets" };
export const dynamic = "force-dynamic";

export default async function AttendancePage() {
  const access = await getAccess();
  const clocker = can(access, "attendance.clock");
  const viewAll = can(access, "attendance.view_all");
  if (!clocker && !viewAll) redirect("/dashboard");
  const { data: { user } } = await createClient().auth.getUser();
  const me = user?.id ?? "";

  const [shifts, timesheets, names] = await Promise.all([
    clocker ? getMyShifts(me) : Promise.resolve([]),
    clocker ? getMyTimesheets(me) : Promise.resolve([]),
    viewAll && access.farmId ? getTeamNames(access.farmId) : Promise.resolve([]),
  ]);
  const [openShifts, teamSheets] = viewAll ? await Promise.all([getOpenShifts(names), getTeamTimesheets(names)]) : [[], []];
  const myOpen = shifts.find((s) => !s.clockOut) ?? null;
  const weeks = recentWeeks(new Date(), 4);
  const canAdjust = can(access, "attendance.adjust");
  const others = names.filter((n) => n.userId !== me);

  return (
    <>
      <DashboardTopbar title="Attendance & Timesheets" />
      <div className="p-6 lg:p-8 max-w-[900px] space-y-8">
        <div>
          <h2 className="text-lg font-extrabold flex items-center gap-2"><Clock size={20} className="stroke-green" /> Attendance &amp; Timesheets</h2>
          <p className="text-sm text-ink-soft mt-0.5">Clock in and out, and send each week&apos;s hours for approval. Times are Ghana time (UTC).</p>
        </div>

        {clocker && (
          <>
            <ClockCard openSince={myOpen?.clockIn ?? null} />

            <section aria-label="My weeks">
              <h3 className="text-sm font-extrabold uppercase tracking-wide mb-3">My weeks</h3>
              <ul className="bg-white border border-border rounded-md divide-y divide-border">
                {weeks.map((w) => {
                  const ts = timesheets.find((t) => t.weekStart === w) ?? null;
                  const state = weekState(shifts, w, ts?.status ?? null);
                  const inWeek = shiftsInWeek(shifts, w);
                  return (
                    <li key={w} className="px-5 py-4">
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div>
                          <p className="text-sm font-extrabold">{weekLabel(w)}{w === weeks[0] && <span className="ml-2 text-xs font-bold text-green">This week</span>}</p>
                          <p className="text-xs text-ink-soft mt-0.5">{formatDuration(ts ? ts.totalMinutes : weekTotalMinutes(shifts, w))} · {WEEK_STATE_TEXT[state]}</p>
                        </div>
                        <div className="flex items-center gap-3">
                          {ts && <StatusBadge status={ts.status} />}
                          {ts && <Link href={`/dashboard/attendance/timesheets/${ts.id}`} className="text-xs font-bold text-green hover:underline">Open</Link>}
                          {state === "ready" && <SubmitWeekButton weekStart={w} />}
                          {state === "changes" && <SubmitWeekButton weekStart={w} label="Resubmit" />}
                        </div>
                      </div>
                      {ts?.status === "Changes Requested" && ts.reviewNote && (
                        <p className="mt-3 text-sm bg-[#FFF4E0] border border-[#F0D9A8] rounded-md px-3 py-2 whitespace-pre-wrap"><span className="font-bold">Changes requested: </span>{ts.reviewNote}</p>
                      )}
                      {inWeek.length > 0 && (
                        <ul className="mt-3 text-xs text-ink-soft space-y-1">
                          {inWeek.map((s) => (
                            <li key={s.id}>{formatDay(s.clockIn)} · {formatClock(s.clockIn)} – {s.clockOut ? formatClock(s.clockOut) : "now"} · {formatDuration(shiftMinutes(s.clockIn, s.clockOut))}{s.source === "Manual" ? " · added by a manager" : ""}</li>
                          ))}
                        </ul>
                      )}
                    </li>
                  );
                })}
              </ul>
              <p className="text-xs text-ink-soft mt-2">Submit a week when you are done with it: once it is sent, its hours are locked until it is approved or returned.</p>
            </section>
          </>
        )}

        {viewAll && (
          <>
            <section aria-label="On the clock now">
              <h3 className="text-sm font-extrabold uppercase tracking-wide mb-3">On the clock now ({openShifts.length})</h3>
              {openShifts.length === 0 ? (
                <p className="bg-white border border-border rounded-md px-5 py-6 text-sm text-ink-soft">Nobody is clocked in.</p>
              ) : (
                <ul className="bg-white border border-border rounded-md divide-y divide-border">
                  {openShifts.map((o) => {
                    const forgotten = looksForgotten(o.clockIn);
                    return (
                      <li key={o.id} className="px-5 py-3.5">
                        <div className="flex items-center justify-between gap-3">
                          <span className="text-sm font-bold">{o.name}</span>
                          <span className={`text-xs ${forgotten ? "font-bold text-[#B4801F]" : "text-ink-soft"}`}>
                            Since {formatDay(o.clockIn)} {formatClock(o.clockIn)} · {formatDuration(shiftMinutes(o.clockIn, null))}{forgotten ? " · probably forgot to clock out" : ""}
                          </span>
                        </div>
                        {forgotten && canAdjust && o.userId !== me && (
                          <CorrectShiftForm recordId={o.id} clockIn={o.clockIn} clockOut={null} />
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>

            <section aria-label="Team timesheets">
              <div className="flex items-center justify-between mb-3">
                <h3 className="text-sm font-extrabold uppercase tracking-wide">Team timesheets</h3>
                {can(access, "timesheets.approve") && <Link href="/dashboard/approvals" className="text-xs font-bold text-green hover:underline">Open approvals</Link>}
              </div>
              {teamSheets.length === 0 ? (
                <p className="bg-white border border-border rounded-md px-5 py-6 text-sm text-ink-soft">No timesheets have been submitted yet.</p>
              ) : (
                <ul className="bg-white border border-border rounded-md divide-y divide-border">
                  {teamSheets.map((t) => (
                    <li key={t.id}>
                      <Link href={`/dashboard/attendance/timesheets/${t.id}`} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 hover:bg-surface">
                        <span><span className="text-sm font-bold">{t.name}</span> <span className="text-xs text-ink-soft">· {weekLabel(t.weekStart)}</span></span>
                        <span className="flex items-center gap-3 text-xs"><span className="text-ink-soft">{formatDuration(t.totalMinutes)}</span><StatusBadge status={t.status} /></span>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            {canAdjust && (
              <section aria-label="Add a missed shift">
                <h3 className="text-sm font-extrabold uppercase tracking-wide mb-3">Add a missed shift</h3>
                <AddShiftForm people={others} />
              </section>
            )}
          </>
        )}
      </div>
    </>
  );
}
