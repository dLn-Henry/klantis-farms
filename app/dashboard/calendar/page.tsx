import type { Metadata } from "next";
import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { DashboardTopbar } from "@/components/layout/DashboardTopbar";
import { CalendarEventForm, DeleteEventButton } from "@/components/dashboard/CalendarEventForm";
import { getCalendarItems, iso, monthGrid, parseMonth, shiftMonth, type CalendarItem, type CalendarKind } from "@/lib/data/repositories/calendar";
import { ensureRecurringTasks } from "@/lib/data/repositories/tasks";
import { getAccess, can } from "@/lib/auth/access";

export const metadata: Metadata = { title: "Calendar" };

const KIND: Record<CalendarKind, { label: string; dot: string; chip: string }> = {
  task: { label: "Task due", dot: "bg-green", chip: "bg-mist text-green" },
  event: { label: "Event", dot: "bg-[#2878A8]", chip: "bg-[#EAF1F8] text-[#2878A8]" },
  appointment: { label: "Appointment", dot: "bg-[#6B4FA3]", chip: "bg-[#F1ECF9] text-[#6B4FA3]" },
  deadline: { label: "Deadline", dot: "bg-[#C62828]", chip: "bg-[#FDEDED] text-[#C62828]" },
  reminder: { label: "Reminder", dot: "bg-gold", chip: "bg-[#FDF3E3] text-[#8A5A00]" },
  vet: { label: "Vet visit", dot: "bg-[#1B8A8A]", chip: "bg-[#E6F4F4] text-[#1B8A8A]" },
  harvest: { label: "Expected harvest", dot: "bg-soil", chip: "bg-[#F3ECE8] text-soil" },
};
const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

function Item({ it, compact }: { it: CalendarItem; compact?: boolean }) {
  const k = KIND[it.kind];
  const body = (
    <span className={`flex items-center gap-1.5 ${it.muted ? "opacity-50 line-through" : ""}`}>
      <span className={`w-1.5 h-1.5 rounded-full flex-shrink-0 ${k.dot}`} aria-hidden="true" />
      <span className="truncate">{it.time && !compact ? `${it.time} ` : ""}{it.title}</span>
    </span>
  );
  return it.href ? <Link href={it.href} className="block hover:underline" title={`${k.label}: ${it.title}`}>{body}</Link> : <span className="block" title={`${k.label}: ${it.title}`}>{body}</span>;
}

export default async function CalendarPage(props: { searchParams: Promise<{ m?: string }> }) {
  const searchParams = await props.searchParams;
  await ensureRecurringTasks();
  const { year, month } = parseMonth(searchParams.m);
  const grid = monthGrid(year, month);
  const [items, access] = await Promise.all([getCalendarItems(grid[0], grid[41]), getAccess()]);
  const today = iso(new Date());
  const canManage = can(access, "calendar.manage");

  const byDay = new Map<string, CalendarItem[]>();
  for (const it of items) byDay.set(it.date, [...(byDay.get(it.date) ?? []), it]);
  const inMonth = (d: string) => d.startsWith(`${year}-${String(month).padStart(2, "0")}`);
  const monthEvents = items.filter((i) => i.eventId && inMonth(i.date));
  const seenEvents = new Set<string>();
  const uniqueEvents = monthEvents.filter((e) => (seenEvents.has(e.eventId!) ? false : (seenEvents.add(e.eventId!), true)));
  const agendaDays = grid.filter((d) => inMonth(d) && byDay.has(d));
  const used = new Set(items.map((i) => i.kind));

  return (
    <>
      <DashboardTopbar title="Calendar" />
      <div className="p-6 lg:p-8">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
          <h2 className="text-lg font-extrabold">{MONTHS[month - 1]} {year}</h2>
          <div className="flex items-center gap-2">
            <Link href={`/dashboard/calendar?m=${shiftMonth(year, month, -1)}`} aria-label="Previous month" className="btn-outline !px-3"><ChevronLeft size={16} /></Link>
            <Link href="/dashboard/calendar" className="btn-outline">Today</Link>
            <Link href={`/dashboard/calendar?m=${shiftMonth(year, month, 1)}`} aria-label="Next month" className="btn-outline !px-3"><ChevronRight size={16} /></Link>
          </div>
        </div>

        {canManage && <CalendarEventForm defaultDate={inMonth(today) ? today : `${year}-${String(month).padStart(2, "0")}-01`} />}

        <div className="flex flex-wrap gap-x-5 gap-y-1.5 mb-4 text-[11.5px] text-ink-soft">
          {(Object.keys(KIND) as CalendarKind[]).map((k) => <span key={k} className="inline-flex items-center gap-1.5"><span className={`w-2 h-2 rounded-full ${KIND[k].dot}`} /> {KIND[k].label}</span>)}
        </div>

        {/* Month grid (tablet and up) */}
        <div className="hidden md:block bg-white border border-border rounded-md overflow-hidden">
          <div className="grid grid-cols-7 bg-surface text-[11px] font-bold uppercase tracking-wide text-ink-soft">
            {WEEKDAYS.map((d) => <div key={d} className="px-3 py-2">{d}</div>)}
          </div>
          <div className="grid grid-cols-7">
            {grid.map((d) => {
              const list = byDay.get(d) ?? [];
              const isToday = d === today;
              return (
                <div key={d} className={`min-h-[104px] border-t border-l border-border first:border-l-0 px-2 py-1.5 ${inMonth(d) ? "bg-white" : "bg-surface/60"}`}>
                  <div className={`text-xs font-bold mb-1 ${isToday ? "inline-flex w-6 h-6 rounded-full bg-green text-white items-center justify-center" : inMonth(d) ? "" : "text-ink-soft"}`}>{Number(d.slice(8))}</div>
                  <div className="space-y-0.5 text-[11.5px]">
                    {list.slice(0, 3).map((it) => <Item key={it.key} it={it} compact />)}
                    {list.length > 3 && <span className="text-[10.5px] font-bold text-ink-soft">+{list.length - 3} more</span>}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Agenda (phones) */}
        <div className="md:hidden space-y-3">
          {agendaDays.length === 0 ? <p className="text-sm text-ink-soft bg-white border border-border rounded-md p-5">Nothing scheduled this month.</p> : agendaDays.map((d) => (
            <section key={d} className={`bg-white border rounded-md p-4 ${d === today ? "border-green" : "border-border"}`}>
              <h3 className="text-xs font-extrabold uppercase tracking-wide mb-2">{new Date(`${d}T00:00:00Z`).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "short", timeZone: "UTC" })}{d === today ? " · Today" : ""}</h3>
              <div className="space-y-1.5 text-sm">{byDay.get(d)!.map((it) => <Item key={it.key} it={it} />)}</div>
            </section>
          ))}
        </div>

        {uniqueEvents.length > 0 && (
          <section className="mt-8">
            <h3 className="text-sm font-extrabold uppercase tracking-wide mb-3">Events this month</h3>
            <ul className="bg-white border border-border rounded-md divide-y divide-border">
              {uniqueEvents.map((e) => (
                <li key={e.eventId} className="px-5 py-3 flex items-center justify-between gap-3">
                  <div className="min-w-0"><p className="text-sm font-bold truncate">{e.title}</p>
                    <p className="text-xs text-ink-soft">{new Date(`${e.date}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" })}{e.time ? ` · ${e.time}` : ""}{e.location ? ` · ${e.location}` : ""}</p></div>
                  <span className="flex items-center gap-2"><span className={`text-[10.5px] font-bold px-2 py-0.5 rounded ${KIND[e.kind].chip}`}>{KIND[e.kind].label}</span>{canManage && <DeleteEventButton id={e.eventId!} title={e.title} />}</span>
                </li>
              ))}
            </ul>
          </section>
        )}
        {used.size === 0 && <p className="text-xs text-ink-soft mt-6">Tasks with a due date, vet visits, expected harvests and farm events appear here automatically.</p>}
      </div>
    </>
  );
}
