// Run: npx tsx tests/notifications.test.mts
import fs from "node:fs";
import path from "node:path";
const n = await import("../lib/notifications");
const root = path.resolve(import.meta.dirname, "..");
let fails = 0;
const t = (name: string, ok: boolean, extra = "") => { console.log(ok ? "PASS" : "FAIL", name, ok ? "" : extra); if (!ok) fails++; };

// safeLink: only same-site dashboard paths
t("dashboard link ok", n.safeLink("/dashboard/tasks/abc") === "/dashboard/tasks/abc");
t("dashboard root ok", n.safeLink("/dashboard") === "/dashboard");
t("null stays null", n.safeLink(null) === null && n.safeLink("") === null);
t("external url refused", n.safeLink("https://evil.com") === null);
t("protocol-relative refused", n.safeLink("//evil.com/dashboard/x") === null);
t("non-dashboard path refused", n.safeLink("/account") === null);
t("javascript: refused", n.safeLink("javascript:alert(1)") === null);
t("embedded scheme refused", n.safeLink("/dashboard/x?next=https://evil.com") === null);
t("backslash refused", n.safeLink("/dashboard/\\evil") === null);

// timeAgo
const now = new Date("2026-08-11T12:00:00Z");
const ago = (s: number) => new Date(now.getTime() - s * 1000).toISOString();
t("just now", n.timeAgo(ago(20), now) === "just now");
t("minutes", n.timeAgo(ago(5 * 60), now) === "5 min ago");
t("1 hour singular", n.timeAgo(ago(3600), now) === "1 hour ago");
t("hours plural", n.timeAgo(ago(3 * 3600), now) === "3 hours ago");
t("1 day", n.timeAgo(ago(86400), now) === "1 day ago");
t("days", n.timeAgo(ago(3 * 86400), now) === "3 days ago");
t("older shows a date", /2026|2025/.test(n.timeAgo(ago(30 * 86400), now)));
t("future clamps to just now", n.timeAgo(new Date(now.getTime() + 5000).toISOString(), now) === "just now");

// badge
t("badge hides at zero", n.badgeText(0) === "" && n.badgeText(-3) === "" && n.badgeText(NaN) === "");
t("badge shows count", n.badgeText(7) === "7");
t("badge caps", n.badgeText(100) === "99+" && n.badgeText(99) === "99");

// row mapping
const row = { id: "1", type_key: "x", severity: "bogus", title: "T", body: null, link: "https://evil.com", created_at: "2026-01-01T00:00:00Z", read_at: null };
const m = n.toNotification(row);
t("unknown severity falls back to info", m.severity === "info");
t("unsafe stored link is dropped", m.link === null);
t("null body becomes empty text", m.body === "");

// every severity has a label and a colour (colour is never the only signal)
for (const s of ["info", "success", "warning", "critical"] as const) t(`severity ${s} has label+dot`, !!n.SEVERITY_LABEL[s] && !!n.SEVERITY_DOT[s]);

// ---- the SQL and the app agree ----
const sql = ["0023_notifications.sql", "0024_approval_centre.sql", "0026_farm_diary.sql", "0027_attendance_timesheets.sql", "0029_commerce.sql", "0037_documents_reminders.sql", "0038_limits_inbox_errors.sql"].map((f) => fs.readFileSync(path.join(root, "supabase/migrations", f), "utf8")).join("\n");
const catalogue = new Set(Array.from(sql.matchAll(/^\s*\('([a-z_]+)',\s*'[^']+',\s*'(Tasks|Approvals|Health|Inventory|Workforce|Orders|Documents|Messages|System)'/gm)).map((x) => x[1]));
t("catalogue parsed (26 types)", catalogue.size === 26, String(catalogue.size));
const used = new Set(Array.from(sql.matchAll(/(?:notify|notify_permission_holders)\([^;]*?'([a-z_]+)',\s*'(?:info|success|warning|critical)'/g)).map((x) => x[1]));
const caseUsed = ["vet_report_reviewed"]; caseUsed.forEach((k) => used.add(k));
const unknown = [...used].filter((k) => !catalogue.has(k));
t("every type the triggers send exists in the catalogue", unknown.length === 0, unknown.join(", "));
const cats = new Set(Array.from(sql.matchAll(/'(Tasks|Approvals|Health|Inventory|Workforce|Orders|Documents|Messages|System)'\s*\)?,\s*'[A-Z]/g)).map((x) => x[1]));
t("categories in SQL match the app's list", [...cats].every((c) => (n.CATEGORIES as readonly string[]).includes(c)));
t("no client insert policy in the migration", !/create policy[^;]*on notifications for insert/i.test(sql));

// the bell never uses innerHTML-style rendering
for (const f of ["components/notifications/NotificationBell.tsx", "components/notifications/NotificationList.tsx"]) {
  t(`${f} has no dangerouslySetInnerHTML`, !fs.readFileSync(path.join(root, f), "utf8").includes("dangerouslySetInnerHTML"));
}
process.exit(fails ? 1 : 0);
