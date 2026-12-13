// Run: npx tsx tests/attendance.test.mts
import fs from "node:fs";
import path from "node:path";
const a = await import("../lib/attendance");
const root = path.resolve(import.meta.dirname, "..");
let fails = 0;
const t = (name: string, ok: boolean, extra = "") => { console.log(ok ? "PASS" : "FAIL", name, ok ? "" : extra); if (!ok) fails++; };

// durations
t("0 minutes", a.formatDuration(0) === "0h 00m" && a.formatDuration(-5) === "0h 00m" && a.formatDuration(NaN) === "0h 00m");
t("90 minutes", a.formatDuration(90) === "1h 30m");
t("pads minutes", a.formatDuration(125) === "2h 05m");
t("long totals", a.formatDuration(2340) === "39h 00m");
t("shift length", a.shiftMinutes("2026-08-10T08:00:00Z", "2026-08-10T16:30:00Z") === 510);
t("open shift uses now", a.shiftMinutes("2026-08-10T08:00:00Z", null, new Date("2026-08-10T09:15:00Z")) === 75);
t("never negative", a.shiftMinutes("2026-08-10T10:00:00Z", "2026-08-10T09:00:00Z") === 0);

// weeks (must agree with the database: Monday start, UTC)
t("Monday stays", a.weekStartOf("2026-08-10") === "2026-08-10");
t("Wednesday -> Monday", a.weekStartOf("2026-08-12") === "2026-08-10");
t("Sunday belongs to the week before", a.weekStartOf("2026-08-16") === "2026-08-10");
t("next Monday starts a new week", a.weekStartOf("2026-08-17") === "2026-08-17");
t("accepts a Date", a.weekStartOf(new Date("2026-08-14T23:59:59Z")) === "2026-08-10");
t("accepts a timestamp string", a.weekStartOf("2026-08-16T23:30:00Z") === "2026-08-10");
t("year boundary", a.weekStartOf("2027-01-01") === "2026-12-28");
t("addDays", a.addDays("2026-08-10", 7) === "2026-08-17" && a.addDays("2026-08-10", -1) === "2026-08-09");
t("recent weeks newest first", JSON.stringify(a.recentWeeks(new Date("2026-08-12T10:00:00Z"), 3)) === JSON.stringify(["2026-08-10", "2026-08-03", "2026-07-27"]));
t("week label", a.weekLabel("2026-08-10") === "10 Aug – 16 Aug");

// shifts belong to the week they STARTED in
const shifts = [
  { id: "1", clockIn: "2026-08-10T08:00:00Z", clockOut: "2026-08-10T16:00:00Z", source: "Clocked" },
  { id: "2", clockIn: "2026-08-16T22:00:00Z", clockOut: "2026-08-17T02:00:00Z", source: "Clocked" },   // Sunday night into Monday
  { id: "3", clockIn: "2026-08-17T08:00:00Z", clockOut: null, source: "Clocked" },
];
t("shifts grouped by start week", a.shiftsInWeek(shifts, "2026-08-10").length === 2 && a.shiftsInWeek(shifts, "2026-08-17").length === 1);
t("a shift over midnight counts wholly in its start week", a.weekTotalMinutes(shifts, "2026-08-10") === 480 + 240);
t("open shifts are not counted in totals", a.weekTotalMinutes(shifts, "2026-08-17") === 0);

// week state
t("approved", a.weekState(shifts, "2026-08-10", "Approved") === "approved");
t("rejected", a.weekState(shifts, "2026-08-10", "Rejected") === "rejected");
t("submitted", a.weekState(shifts, "2026-08-10", "Submitted") === "submitted");
t("changes requested", a.weekState(shifts, "2026-08-10", "Changes Requested") === "changes");
t("ready when closed shifts exist", a.weekState(shifts, "2026-08-10", null) === "ready");
t("open shift blocks submitting", a.weekState(shifts, "2026-08-17", null) === "open-shift");
t("empty week", a.weekState(shifts, "2026-08-03", null) === "empty");
t("every state has wording", (["empty", "open-shift", "ready", "submitted", "approved", "rejected", "changes"] as const).every((s) => !!a.WEEK_STATE_TEXT[s]));

// forgotten shifts
const now = new Date("2026-08-12T20:00:00Z");
t("forgotten after 12h", a.looksForgotten("2026-08-12T07:59:00Z", now));
t("not forgotten at 11h", !a.looksForgotten("2026-08-12T09:00:00Z", now));

// correction pre-check mirrors the database
const n = new Date("2026-08-12T12:00:00Z");
t("a good correction", a.validateCorrection("2026-08-12T06:00:00Z", "2026-08-12T10:00:00Z", "Forgot to clock", n) === null);
t("missing times", a.validateCorrection("", "2026-08-12T10:00:00Z", "why", n) !== null);
t("ends before it starts", a.validateCorrection("2026-08-12T10:00:00Z", "2026-08-12T09:00:00Z", "why", n) !== null);
t("cannot end in the future", a.validateCorrection("2026-08-12T10:00:00Z", "2026-08-12T13:00:00Z", "why", n) !== null);
t("over 16 hours refused", a.validateCorrection("2026-08-11T10:00:00Z", "2026-08-12T03:00:00Z", "why", n) !== null);
t("exactly 16 hours allowed", a.validateCorrection("2026-08-11T20:00:00Z", "2026-08-12T12:00:00Z", "why", n) === null);
t("older than 90 days refused", a.validateCorrection("2026-04-01T08:00:00Z", "2026-04-01T12:00:00Z", "why", n) !== null);
t("a reason is required", a.validateCorrection("2026-08-12T06:00:00Z", "2026-08-12T10:00:00Z", "  ", n) !== null);
t("two-letter reason is too short", a.validateCorrection("2026-08-12T06:00:00Z", "2026-08-12T10:00:00Z", "ok", n) !== null);

// datetime-local conversions (the farm runs on UTC)
t("datetime-local to ISO", a.localInputToIso("2026-08-12T06:30") === "2026-08-12T06:30:00Z");
t("bad input gives empty", a.localInputToIso("12/08/2026 6:30") === "" && a.localInputToIso("") === "");
t("ISO to datetime-local", a.isoToLocalInput("2026-08-12T06:30:00Z") === "2026-08-12T06:30");
t("round trip", a.isoToLocalInput(a.localInputToIso("2026-08-12T06:30")) === "2026-08-12T06:30");
t("clock formatting", a.formatClock("2026-08-12T06:05:00Z") === "06:05");

// agrees with the SQL
const sql = fs.readFileSync(path.join(root, "supabase/migrations/0027_attendance_timesheets.sql"), "utf8");
t("16-hour cap matches", sql.includes("interval '16 hours'") && a.MAX_SHIFT_HOURS === 16);
t("12-hour reminder matches", sql.includes("interval '12 hours'") && a.OPEN_SHIFT_WARN_HOURS === 12);
t("90-day limit matches", sql.includes("interval '90 days'"));
t("no client write policies on attendance records", !/create policy[^;]*on attendance_records for (insert|update|delete)/i.test(sql));
t("no client insert policy on timesheets", !/create policy[^;]*on timesheets for (insert|delete)/i.test(sql));
t("times come from the database clock", /values \(p_farm, uid, now\(\), 'Clocked'/.test(sql));
const actions = fs.readFileSync(path.join(root, "lib/actions/attendance.ts"), "utf8");
t("actions never send a clock-in or clock-out time for the clock buttons", !/p_in:[^\n]*now|new Date\(\)\.toISOString\(\)/.test(actions.split("export async function addMissingShift")[0]));
t("actions call the database functions rather than writing tables", !/\.from\("attendance_records"\)|\.from\("timesheets"\)/.test(actions));
for (const f of ["components/attendance/ClockCard.tsx", "components/attendance/CorrectionForms.tsx", "app/dashboard/attendance/page.tsx", "app/dashboard/attendance/timesheets/[id]/page.tsx"]) {
  t(`${f} has no dangerouslySetInnerHTML`, !fs.readFileSync(path.join(root, f), "utf8").includes("dangerouslySetInnerHTML"));
}
process.exit(fails ? 1 : 0);
