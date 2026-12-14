import { createClient } from "@/lib/supabase/server";
import type { Shift } from "@/lib/attendance";

export type MyTimesheet = { id: string; weekStart: string; status: string; totalMinutes: number; reviewNote: string; code: string };

export async function getMyShifts(userId: string, days = 40): Promise<Shift[]> {
  const since = new Date(Date.now() - days * 86_400_000).toISOString();
  const { data } = await createClient().from("attendance_records")
    .select("id, clock_in, clock_out, source").eq("user_id", userId).gte("clock_in", since).order("clock_in", { ascending: false });
  return (data ?? []).map((r) => ({ id: r.id, clockIn: r.clock_in, clockOut: r.clock_out, source: r.source }));
}

export async function getMyTimesheets(userId: string): Promise<MyTimesheet[]> {
  const { data } = await createClient().from("timesheets")
    .select("id, week_start, status, total_minutes, review_note, code").eq("user_id", userId).order("week_start", { ascending: false }).limit(12);
  return (data ?? []).map((t) => ({ id: t.id, weekStart: t.week_start, status: t.status, totalMinutes: t.total_minutes, reviewNote: t.review_note ?? "", code: t.code }));
}

export type TeamName = { userId: string; name: string };
export async function getTeamNames(farmId: string): Promise<TeamName[]> {
  const { data } = await createClient().rpc("list_farm_team", { p_farm_id: farmId });
  return (data ?? []).filter((m) => m.status === "active").map((m) => ({ userId: m.user_id, name: m.display_name }));
}

export type OpenShift = { id: string; userId: string; name: string; clockIn: string };
// Who is on the clock right now (Owner / Manager / Auditor only: row-level security does the gating).
export async function getOpenShifts(names: TeamName[]): Promise<OpenShift[]> {
  const { data } = await createClient().from("attendance_records").select("id, user_id, clock_in").is("clock_out", null).order("clock_in");
  const map = new Map(names.map((n) => [n.userId, n.name]));
  return (data ?? []).map((r) => ({ id: r.id, userId: r.user_id, name: map.get(r.user_id) ?? "Unknown", clockIn: r.clock_in }));
}

export type Adjustment = { id: string; recordId: string; actorName: string; kind: string; reason: string; createdAt: string; oldIn: string | null; oldOut: string | null; newIn: string; newOut: string };
export type TimesheetDetail = {
  id: string; farmId: string; userId: string; personName: string; weekStart: string; code: string; status: string;
  totalMinutes: number; submittedAt: string; reviewNote: string; reviewerName: string; reviewedAt: string | null;
  shifts: Shift[]; adjustments: Adjustment[];
};

export async function getTimesheetDetail(id: string): Promise<TimesheetDetail | null> {
  const s = createClient();
  const { data: t } = await s.from("timesheets").select("*").eq("id", id).maybeSingle();
  if (!t) return null;
  const weekEnd = new Date(`${t.week_start}T00:00:00Z`); weekEnd.setUTCDate(weekEnd.getUTCDate() + 7);
  const { data: recs } = await s.from("attendance_records").select("id, clock_in, clock_out, source")
    .eq("user_id", t.user_id).gte("clock_in", `${t.week_start}T00:00:00Z`).lt("clock_in", weekEnd.toISOString()).order("clock_in");
  const recordIds = (recs ?? []).map((r) => r.id);
  const { data: adj } = recordIds.length
    ? await s.from("attendance_adjustments").select("*").in("record_id", recordIds).order("created_at")
    : { data: [] as never[] };
  const ids = Array.from(new Set([t.user_id, t.reviewed_by, ...(adj ?? []).map((a) => a.actor_id)].filter((x): x is string => !!x)));
  const names = new Map<string, string>();
  if (ids.length) {
    const { data: ps } = await s.from("profiles").select("id, display_name").in("id", ids);
    (ps ?? []).forEach((p) => names.set(p.id, p.display_name ?? "Unknown"));
  }
  return {
    id: t.id, farmId: t.farm_id, userId: t.user_id, personName: names.get(t.user_id) ?? "Unknown", weekStart: t.week_start, code: t.code,
    status: t.status, totalMinutes: t.total_minutes, submittedAt: t.submitted_at, reviewNote: t.review_note ?? "",
    reviewerName: (t.reviewed_by && names.get(t.reviewed_by)) || "", reviewedAt: t.reviewed_at,
    shifts: (recs ?? []).map((r) => ({ id: r.id, clockIn: r.clock_in, clockOut: r.clock_out, source: r.source })),
    adjustments: (adj ?? []).map((a) => ({
      id: a.id, recordId: a.record_id, actorName: (a.actor_id && names.get(a.actor_id)) || "Unknown", kind: a.kind, reason: a.reason,
      createdAt: a.created_at, oldIn: a.old_clock_in, oldOut: a.old_clock_out, newIn: a.new_clock_in, newOut: a.new_clock_out,
    })),
  };
}

export type TeamTimesheet = { id: string; userId: string; name: string; weekStart: string; status: string; totalMinutes: number };
export async function getTeamTimesheets(names: TeamName[], limit = 30): Promise<TeamTimesheet[]> {
  const { data } = await createClient().from("timesheets").select("id, user_id, week_start, status, total_minutes")
    .order("week_start", { ascending: false }).order("submitted_at", { ascending: false }).limit(limit);
  const map = new Map(names.map((n) => [n.userId, n.name]));
  return (data ?? []).map((t) => ({ id: t.id, userId: t.user_id, name: map.get(t.user_id) ?? "Unknown", weekStart: t.week_start, status: t.status, totalMinutes: t.total_minutes }));
}
