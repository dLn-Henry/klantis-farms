// Run: npx tsx tests/overview.test.mts
import fs from "node:fs";
import path from "node:path";
const o = await import("../lib/overview");
const root = path.resolve(import.meta.dirname, "..");
let fails = 0;
const t = (name: string, ok: boolean, extra = "") => { console.log(ok ? "PASS" : "FAIL", name, ok ? "" : extra); if (!ok) fails++; };

const full = {
  animals: { total: 12, unwell: 2 }, crops: { active: 3 }, inventory: { items: 20, low: 2, out: 1 },
  tasks: { open: 9, overdue: 3, due_today: 2, awaiting_verification: 1 }, orders: { today: 4, to_fulfil: 5 },
  equipment: { attention: 1 }, approvals: { to_decide: 2 },
  finance: { income_month: 1000, expense_month: 400, months: [
    { month: "2026-07", income: 500, expenses: 300 }, { month: "2026-08", income: 1000, expenses: 400 } ] },
};

// parseOverview
const p = o.parseOverview(full);
t("well-formed data passes through", p.animals?.total === 12 && p.finance?.months.length === 2);
t("numeric strings (Postgres numerics) are accepted", o.parseOverview({ finance: { income_month: "250.5", expense_month: "40", months: [] } }).finance?.income_month === 250.5);
t("garbage in gives an empty overview, not a crash", Object.keys(o.parseOverview(null)).length === 0 && Object.keys(o.parseOverview("x")).length === 0 && Object.keys(o.parseOverview([])).length === 0);
t("a section with a missing number is dropped, never half-shown", o.parseOverview({ animals: { total: 5 } }).animals === undefined);
t("a non-numeric number is dropped", o.parseOverview({ crops: { active: "lots" } }).crops === undefined);
t("absent section stays absent (no fake zero)", o.parseOverview({ animals: { total: 1, unwell: 0 } }).finance === undefined);
t("awaiting_verification null for non-verifiers", o.parseOverview({ tasks: { open: 1, overdue: 0, due_today: 0, awaiting_verification: null } }).tasks?.awaiting_verification === null);
t("bad month keys are filtered out", o.parseOverview({ finance: { income_month: 1, expense_month: 1, months: [{ month: "junk" }, { month: "2026-01", income: 1, expenses: 2 }] } }).finance?.months.length === 1);

// attention: order, wording, gating
const a = o.buildAttention(p);
t("critical items come first", a[0].severity === "critical" && a[1].severity === "critical");
t("out of stock before overdue before approvals", a.map((x) => x.key).slice(0, 3).join() === "out,overdue,approvals");
t("singular wording", o.buildAttention({ inventory: { items: 1, low: 0, out: 1 } })[0].text === "1 item is out of stock");
t("plural wording", o.buildAttention({ tasks: { open: 5, overdue: 3, due_today: 0, awaiting_verification: null } })[0].text === "3 tasks are overdue");
t("nothing when all zero", o.buildAttention({ inventory: { items: 5, low: 0, out: 0 }, tasks: { open: 2, overdue: 0, due_today: 1, awaiting_verification: 0 }, approvals: { to_decide: 0 } }).length === 0);
t("empty overview gives no items", o.buildAttention({}).length === 0);
t("no verify item for someone who can't verify", !o.buildAttention({ tasks: { open: 3, overdue: 0, due_today: 0, awaiting_verification: null } }).some((x) => x.key === "verify"));
t("every item links into the dashboard", a.every((x) => x.href.startsWith("/dashboard")));
t("no approvals item without that section", !o.buildAttention({ animals: { total: 3, unwell: 1 } }).some((x) => x.key === "approvals"));

// KPIs
const k = o.buildKpis(p);
t("one card per visible section", k.map((x) => x.key).join() === "animals,crops,inventory,tasks,orders,net");
t("no cards for a role with no sections", o.buildKpis({}).length === 0);
t("an accountant-style overview shows only finance", o.buildKpis({ finance: full.finance }).map((x) => x.key).join() === "net");
t("net is income minus expenses", k.find((x) => x.key === "net")?.value === "GHS 600.00");
t("loss shows a minus sign and bad tone", (() => { const x = o.buildKpis({ finance: { income_month: 100, expense_month: 350, months: [] } })[0]; return x.value === "-GHS 250.00" && x.tone === "bad"; })());
t("real zero stays zero with a helpful hint", (() => { const x = o.buildKpis({ animals: { total: 0, unwell: 0 } })[0]; return x.value === "0" && /first animal/i.test(x.hint ?? ""); })());
t("no records says so instead of implying zero profit", /No income or expenses/.test(o.buildKpis({ finance: { income_month: 0, expense_month: 0, months: [] } })[0].hint ?? ""));
t("overdue tasks are flagged bad", o.buildKpis(p).find((x) => x.key === "tasks")?.tone === "bad");
t("large numbers are grouped", o.buildKpis({ animals: { total: 1248, unwell: 0 } })[0].value === "1,248");

t("on-the-clock card appears only when the section does", o.buildKpis({ workforce: { clocked_in: 3 } })[0].value === "3" && o.buildKpis(p).every((x) => x.key !== "workforce"));
t("workforce section parsed", o.parseOverview({ workforce: { clocked_in: 2 } }).workforce?.clocked_in === 2 && o.parseOverview({ workforce: {} }).workforce === undefined);
t("nobody clocked in is a real zero with a hint", o.buildKpis({ workforce: { clocked_in: 0 } })[0].hint === "Nobody is clocked in");

// chart reliability
t("no chart without data", !o.chartIsReliable(undefined) && !o.chartIsReliable([]));
t("no chart from a single month", !o.chartIsReliable([{ month: "2026-08", income: 5, expenses: 1 }]));
t("no chart when months are empty", !o.chartIsReliable([{ month: "2026-07", income: 0, expenses: 0 }, { month: "2026-08", income: 0, expenses: 0 }]));
t("chart once two months have data", o.chartIsReliable(full.finance.months));
t("chart month labels", o.chartData(full.finance.months)[0].month === "Jul");

// greeting / names / activity
t("morning", o.greeting(new Date("2026-08-11T08:00:00Z")) === "Good morning");
t("afternoon", o.greeting(new Date("2026-08-11T13:00:00Z")) === "Good afternoon");
t("evening", o.greeting(new Date("2026-08-11T19:00:00Z")) === "Good evening");
t("first name from display name", o.firstName("henry owusu", null) === "Henry");
t("falls back to email", o.firstName(null, "kofi.m@x.com") === "Kofi.m");
t("falls back to 'there'", o.firstName("", null) === "there");
t("activity line", o.activityLine({ entityType: "Task", entityLabel: "Irrigate", action: "Completed" }) === "Task Irrigate — completed");

// the page itself: no sample data left, and it asks the database
const page = fs.readFileSync(path.join(root, "app/dashboard/page.tsx"), "utf8");
for (const fake of ["1,248", "Poultry house 2 inspected", "150 trays", "Good morning, Farm Manager", "mock"]) t(`page has no leftover sample text: ${fake}`, !page.includes(fake));
t("page reads the real overview", page.includes("getFarmOverview"));
const sql = fs.readFileSync(path.join(root, "supabase/migrations/0027_attendance_timesheets.sql"), "utf8");
const fnText = (src: string) => src.slice(src.indexOf("create or replace function get_farm_overview"), src.indexOf("revoke execute on function get_farm_overview"));
for (const f of ["0025_farm_overview.sql", "0027_attendance_timesheets.sql"]) {
  const body = fnText(f === "0027_attendance_timesheets.sql" ? sql : fs.readFileSync(path.join(root, "supabase/migrations", f), "utf8"));
  t(`get_farm_overview in ${f} is security invoker`, /security invoker/i.test(body) && !/security definer/i.test(body));
}
t("every section in the SQL is one the app understands", ["animals", "crops", "inventory", "tasks", "orders", "equipment", "finance", "approvals", "workforce"].every((s) => sql.includes(`'${s}'`)));
process.exit(fails ? 1 : 0);
