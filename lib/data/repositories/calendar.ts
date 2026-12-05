import { createClient } from "@/lib/supabase/server";
import { getCurrentFarmId } from "@/lib/data/current-farm";

export type CalendarKind = "task" | "event" | "appointment" | "deadline" | "reminder" | "vet" | "harvest";

export type CalendarItem = {
  key: string;
  date: string;          // YYYY-MM-DD (one entry per day a multi-day event covers)
  title: string;
  kind: CalendarKind;
  time: string;          // "09:00–17:00", or ""
  href: string | null;
  muted: boolean;        // completed / cancelled
  eventId?: string;      // calendar events can be deleted by managers
  location?: string;
};

// ---- date helpers (UTC arithmetic on plain dates: no timezone surprises) ----
const pad = (n: number) => String(n).padStart(2, "0");
export const iso = (d: Date) => `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
export function parseMonth(m?: string): { year: number; month: number } {
  const match = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(m ?? "");
  if (match) return { year: Number(match[1]), month: Number(match[2]) };
  const now = new Date();
  return { year: now.getUTCFullYear(), month: now.getUTCMonth() + 1 };
}
export function shiftMonth(year: number, month: number, delta: number): string {
  const d = new Date(Date.UTC(year, month - 1 + delta, 1));
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}`;
}
/** 6 weeks (42 days), weeks starting Monday, covering the month. */
export function monthGrid(year: number, month: number): string[] {
  const first = new Date(Date.UTC(year, month - 1, 1));
  const offset = (first.getUTCDay() + 6) % 7;          // Monday = 0
  const start = new Date(Date.UTC(year, month - 1, 1 - offset));
  return Array.from({ length: 42 }, (_, i) => iso(new Date(start.getTime() + i * 86400000)));
}
function eachDay(from: string, to: string, min: string, max: string): string[] {
  const out: string[] = [];
  let d = new Date(`${from < min ? min : from}T00:00:00Z`);
  const end = new Date(`${to > max ? max : to}T00:00:00Z`);
  while (d <= end && out.length < 62) { out.push(iso(d)); d = new Date(d.getTime() + 86400000); }
  return out;
}
const hm = (t: string | null) => (t ? t.slice(0, 5) : "");

export async function getCalendarItems(from: string, to: string): Promise<CalendarItem[]> {
  const supabase = createClient();
  const farmId = await getCurrentFarmId();
  if (!farmId) return [];
  const { data: { user } } = await supabase.auth.getUser();

  // Each source is read through row-level security: a worker sees only their
  // own tasks, a vet only their own visits, and so on.
  const [tasks, events, visits, harvests] = await Promise.all([
    supabase.from("tasks").select("id, title, status, due_date").gte("due_date", from).lte("due_date", to),
    supabase.from("calendar_events").select("id, title, kind, starts_on, ends_on, start_time, end_time, location")
      .lte("starts_on", to).or(`ends_on.gte.${from},and(ends_on.is.null,starts_on.gte.${from})`),
    supabase.from("vet_assignments").select("id, animal_id, vet_user_id, due_date").eq("status", "Open").gte("due_date", from).lte("due_date", to),
    supabase.from("crop_cycles").select("id, code, expected_harvest_date, status").gte("expected_harvest_date", from).lte("expected_harvest_date", to).neq("status", "Completed"),
  ]);

  const items: CalendarItem[] = [];
  for (const t of tasks.data ?? []) {
    if (!t.due_date) continue;
    items.push({ key: `t:${t.id}`, date: t.due_date, title: t.title, kind: "task", time: "", href: `/dashboard/tasks/${t.id}`, muted: t.status === "Completed" || t.status === "Cancelled" });
  }
  for (const e of events.data ?? []) {
    const kind = (e.kind === "Appointment" ? "appointment" : e.kind === "Deadline" ? "deadline" : e.kind === "Reminder" ? "reminder" : "event") as CalendarKind;
    const time = e.start_time ? `${hm(e.start_time)}${e.end_time ? `–${hm(e.end_time)}` : ""}` : "";
    for (const d of eachDay(e.starts_on, e.ends_on ?? e.starts_on, from, to)) {
      items.push({ key: `e:${e.id}:${d}`, date: d, title: e.title, kind, time, href: null, muted: false, eventId: e.id, location: e.location ?? undefined });
    }
  }
  if ((visits.data ?? []).length) {
    const ids = (visits.data ?? []).map((v) => v.animal_id);
    const { data: animals } = await supabase.from("animals").select("id, tag").in("id", ids);
    const tag = new Map((animals ?? []).map((a) => [a.id, a.tag]));
    for (const v of visits.data ?? []) {
      if (!v.due_date) continue;
      const mine = user?.id === v.vet_user_id;
      items.push({ key: `v:${v.id}`, date: v.due_date, title: `Vet visit: ${tag.get(v.animal_id) ?? "animal"}`, kind: "vet", time: "",
        href: mine ? `/dashboard/veterinary/animals/${v.animal_id}` : "/dashboard/veterinary", muted: false });
    }
  }
  for (const h of harvests.data ?? []) {
    if (!h.expected_harvest_date) continue;
    items.push({ key: `h:${h.id}`, date: h.expected_harvest_date, title: `Expected harvest: ${h.code}`, kind: "harvest", time: "", href: `/dashboard/crops/${h.id}`, muted: false });
  }
  return items.sort((a, b) => a.date.localeCompare(b.date) || a.time.localeCompare(b.time) || a.title.localeCompare(b.title));
}
