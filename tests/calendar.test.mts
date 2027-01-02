// Run: npx tsx tests/calendar.test.mts
process.env.NEXT_PUBLIC_SUPABASE_URL = "https://abc.supabase.co";
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "x";
const { parseMonth, shiftMonth, monthGrid, iso } = await import("../lib/data/repositories/calendar");
let fails = 0;
const t = (n: string, ok: boolean, extra = "") => { console.log(ok ? "PASS" : "FAIL", n, ok ? "" : extra); if (!ok) fails++; };

t("parses a valid month", JSON.stringify(parseMonth("2026-03")) === JSON.stringify({ year: 2026, month: 3 }));
const cur = parseMonth(undefined);
t("no/invalid input falls back to the current month", cur.month >= 1 && cur.month <= 12 && cur.year >= 2024);
for (const bad of ["2026-13", "2026-00", "abc", "2026-3", "26-03", "2026-03-01", "'; drop table"]) {
  const r = parseMonth(bad);
  t(`rejects "${bad}"`, r.month >= 1 && r.month <= 12 && String(r.year).length === 4);
}
t("next month", shiftMonth(2026, 3, 1) === "2026-04");
t("previous month", shiftMonth(2026, 3, -1) === "2026-02");
t("December -> January rolls the year", shiftMonth(2026, 12, 1) === "2027-01");
t("January -> December rolls back", shiftMonth(2026, 1, -1) === "2025-12");

for (const [y, m] of [[2026, 2], [2026, 3], [2028, 2], [2026, 11], [2026, 12], [2027, 1]] as [number, number][]) {
  const g = monthGrid(y, m);
  const first = `${y}-${String(m).padStart(2, "0")}-01`;
  t(`${y}-${m}: 42 days`, g.length === 42);
  t(`${y}-${m}: starts on a Monday`, new Date(`${g[0]}T00:00:00Z`).getUTCDay() === 1, g[0]);
  t(`${y}-${m}: contains the 1st exactly once`, g.filter((d) => d === first).length === 1);
  t(`${y}-${m}: consecutive days, no gaps or repeats`, g.every((d, i) => i === 0 || new Date(`${d}T00:00:00Z`).getTime() - new Date(`${g[i - 1]}T00:00:00Z`).getTime() === 86400000));
  const last = iso(new Date(Date.UTC(y, m, 0)));
  t(`${y}-${m}: contains the last day of the month`, g.includes(last), last);
}
t("Feb 2028 (leap) has the 29th", monthGrid(2028, 2).includes("2028-02-29"));
t("Feb 2026 (not leap) has no 29th", !monthGrid(2026, 2).includes("2026-02-29"));
t("a month starting on Monday begins on the 1st (June 2026)", monthGrid(2026, 6)[0] === "2026-06-01");
{
  const { dueRecords } = await import("../lib/livestock");
  const r = (record_date: string, next_due: string | null, name = "Newcastle") => ({ animal_id: "a", kind: "Vaccination", name, record_date, next_due });
  const due = (list: ReturnType<typeof r>[]) => dueRecords(list, "2026-12-30").map((x) => `${x.next_due}${x.overdue ? "!" : ""}`).join();
  t("vaccinations due within 14 days are listed, overdue first", due([r("2026-06-01", "2027-01-05"), r("2026-06-01", "2026-12-01", "Gumboro"), r("2026-06-01", "2027-03-01", "Pox")]) === "2026-12-01!,2027-01-05");
  t("a later dose clears the reminder", due([r("2026-06-01", "2026-12-01"), r("2026-12-02", "2027-06-01", " newcastle ")]) === "");
}
{
  const { toCsv, safeText, cell, isDay } = await import("../lib/reports");
  const csv = toCsv([{ key: "a", label: "Name" }, { key: "b.c", label: "Qty" }], [{ a: 'Eggs, "large"', b: { c: -5 } }, { a: "=HYPERLINK(1)", b: null }]);
  t("CSV quotes commas and quotes, keeps negative numbers", csv.includes('"Eggs, ""large""",-5'));
  t("formula-like text is neutralised", csv.includes("'=HYPERLINK(1)") && safeText("@x") === "'@x" && safeText(-2) === -2);
  t("nested and missing values, and date check", cell({ x: null }, "x.y") === "" && isDay("2026-12-30") && !isDay("30/12/2026"));
}
{
  const { buildXlsx } = await import("../lib/xlsx");
  const { unzipSync, strFromU8 } = await import("fflate");
  const sheet = strFromU8(unzipSync(buildXlsx("A/B", ["Item", "Qty"], [["=1+1 <x>", -5]]))["xl/worksheets/sheet1.xml"]);
  t("Excel keeps numbers as numbers and formula-like text as text", sheet.includes("<v>-5</v>") && sheet.includes("=1+1 &lt;x&gt;") && !sheet.includes("<f>"));
}
{
  const { redact } = await import("../lib/redact");
  const out = redact("failed for ama@example.com on 024 123 4567 with sk_test_abcdefgh12345 eyJab.cd-e.fg");
  t("stored errors carry no email, phone, key or token", out === "failed for [email] on [number] with [key] [token]");
}
{
  const { blanks, slugify, pageHref } = await import("../lib/pages");
  const { withLinks } = await import("../lib/messaging-core");
  t("unfinished blanks are found, markdown links are not", blanks("Call [phone]. See [terms](/terms).").join() === "[phone]");
  t("page addresses", slugify("  Bulk & Wholesale! ") === "bulk-wholesale" && pageHref("privacy") === "/privacy" && pageHref("bulk") === "/pages/bulk");
  t("tracking placeholders become full links", withLinks("See {track:0123456789abcdef0123456789abcdef}", "https://x.gh/") === "See https://x.gh/track/0123456789abcdef0123456789abcdef");
}
process.exitCode = fails ? 1 : 0;
