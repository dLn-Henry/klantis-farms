// Pure helpers for attendance and timesheets (no database access; unit-tested).
// The database owns the real rules (database clock, no overlaps, 16-hour cap,
// locked weeks, no self-approval). This only formats and pre-checks.
// All times are UTC, which is Ghana time.

export const MAX_SHIFT_HOURS = 16;
export const OPEN_SHIFT_WARN_HOURS = 12;

export function formatDuration(minutes: number): string {
  if (!Number.isFinite(minutes) || minutes <= 0) return "0h 00m";
  const m = Math.round(minutes);
  return `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, "0")}m`;
}

export function shiftMinutes(clockIn: string, clockOut: string | null, now: Date = new Date()): number {
  const end = clockOut ? new Date(clockOut).getTime() : now.getTime();
  return Math.max(0, Math.round((end - new Date(clockIn).getTime()) / 60_000));
}

/** Monday of the week containing the given UTC date, as YYYY-MM-DD (the same rule as the database). */
export function weekStartOf(date: string | Date): string {
  const d = typeof date === "string" ? new Date(`${date.slice(0, 10)}T00:00:00Z`) : new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  const iso = d.getUTCDay() === 0 ? 7 : d.getUTCDay();   // Monday=1 ... Sunday=7
  d.setUTCDate(d.getUTCDate() - (iso - 1));
  return d.toISOString().slice(0, 10);
}

export function addDays(day: string, n: number): string {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** This week and the previous (count - 1) weeks, newest first. */
export function recentWeeks(now: Date = new Date(), count = 4): string[] {
  const start = weekStartOf(now);
  return Array.from({ length: count }, (_, i) => addDays(start, -7 * i));
}

export function weekLabel(weekStart: string): string {
  const fmt = (s: string) => new Date(`${s}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
  return `${fmt(weekStart)} – ${fmt(addDays(weekStart, 6))}`;
}

export type Shift = { id: string; clockIn: string; clockOut: string | null; source: string };

/** Which week a shift belongs to: the week it STARTED in (matches the database). */
export function shiftsInWeek(shifts: Shift[], weekStart: string): Shift[] {
  return shifts.filter((s) => weekStartOf(s.clockIn) === weekStart).sort((a, b) => a.clockIn.localeCompare(b.clockIn));
}

/** Total of CLOSED shifts only (an open shift has no end yet and can't be submitted). */
export function weekTotalMinutes(shifts: Shift[], weekStart: string): number {
  return shiftsInWeek(shifts, weekStart).filter((s) => s.clockOut).reduce((sum, s) => sum + shiftMinutes(s.clockIn, s.clockOut), 0);
}

export type WeekState = "empty" | "open-shift" | "ready" | "submitted" | "approved" | "rejected" | "changes";
export function weekState(shifts: Shift[], weekStart: string, status: string | null): WeekState {
  if (status === "Approved") return "approved";
  if (status === "Rejected") return "rejected";
  if (status === "Submitted") return "submitted";
  if (status === "Changes Requested") return "changes";
  const inWeek = shiftsInWeek(shifts, weekStart);
  if (inWeek.some((s) => !s.clockOut)) return "open-shift";
  return inWeek.length === 0 || weekTotalMinutes(shifts, weekStart) <= 0 ? "empty" : "ready";
}

export const WEEK_STATE_TEXT: Record<WeekState, string> = {
  empty: "No hours recorded",
  "open-shift": "Clock out before submitting",
  ready: "Ready to submit",
  submitted: "Submitted, waiting for approval",
  approved: "Approved",
  rejected: "Rejected",
  changes: "Changes requested",
};

/** Is someone's open shift long enough that it was probably forgotten? */
export function looksForgotten(clockIn: string, now: Date = new Date()): boolean {
  return now.getTime() - new Date(clockIn).getTime() > OPEN_SHIFT_WARN_HOURS * 3_600_000;
}

/** A pre-check for the correction form; the database checks again. */
export function validateCorrection(clockIn: string, clockOut: string, reason: string, now: Date = new Date()): string | null {
  const a = Date.parse(clockIn), b = Date.parse(clockOut);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return "Enter both the start and the end of the shift.";
  if (b <= a) return "The shift must end after it starts.";
  if (b > now.getTime()) return "A shift can't end in the future.";
  if (b - a > MAX_SHIFT_HOURS * 3_600_000) return `A shift can't be longer than ${MAX_SHIFT_HOURS} hours.`;
  if (a < now.getTime() - 90 * 86_400_000) return "Shifts older than 90 days can't be changed here.";
  if (reason.trim().length < 3) return "Please give a reason. It is kept on the record.";
  return null;
}

/** <input type="datetime-local"> gives "YYYY-MM-DDTHH:mm" with no zone; the farm runs on UTC. */
export function localInputToIso(value: string): string {
  return /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value) ? `${value}:00Z` : "";
}
export function isoToLocalInput(iso: string): string {
  return new Date(iso).toISOString().slice(0, 16);
}

export function formatClock(iso: string): string {
  return new Date(iso).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "UTC" });
}
export function formatDay(iso: string): string {
  return new Date(iso).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
}
