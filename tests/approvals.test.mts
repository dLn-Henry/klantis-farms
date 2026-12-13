// Run: npx tsx tests/approvals.test.mts
import fs from "node:fs";
import path from "node:path";
const a = await import("../lib/approvals");
const root = path.resolve(import.meta.dirname, "..");
let fails = 0;
const t = (name: string, ok: boolean, extra = "") => { console.log(ok ? "PASS" : "FAIL", name, ok ? "" : extra); if (!ok) fails++; };

// validateDecision mirrors the database rule
t("approve needs no reason", a.validateDecision("Approved", "") === null);
t("reject needs a reason", a.validateDecision("Rejected", "") !== null);
t("changes needs a reason", a.validateDecision("Changes Requested", "   ") !== null);
t("2 characters is too short", a.validateDecision("Rejected", "no") !== null);
t("3 characters is enough", a.validateDecision("Rejected", "Bad") === null);
t("reason is trimmed before counting", a.validateDecision("Changes Requested", "  ab  ") !== null);
t("over-long note refused", a.validateDecision("Approved", "x".repeat(501)) !== null);
t("500 characters allowed", a.validateDecision("Approved", "x".repeat(500)) === null);
t("messages differ by decision", a.validateDecision("Rejected", "") !== a.validateDecision("Changes Requested", ""));

// queue mapping and splitting
const row = (o: Partial<import("../lib/approvals").QueueRow>) => ({
  entity_type: "harvest", entity_id: "1", code: "HAR-1", summary: "10 kg", status: "Recorded", submitted_by: "u1",
  submitter_name: "Ama", submitted_at: "2026-08-01T10:00:00Z", review_note: null, link: "/dashboard/harvests/1", can_decide: false, ...o,
});
const item = (o = {}) => a.toQueueItem(row(o));
t("harvest type mapped", item().entityType === "harvest");
t("timesheet type mapped", item({ entity_type: "timesheet" }).entityType === "timesheet");
t("timesheet path", a.entityPath("timesheet", "x") === "/dashboard/attendance/timesheets/x" && a.ENTITY_LABEL.timesheet === "Timesheet");
t("unknown type falls back to vet_report", item({ entity_type: "zzz" }).entityType === "vet_report");
t("null name becomes Unknown", item({ submitter_name: null }).submitterName === "Unknown");
t("null note becomes empty", item().reviewNote === "");

const items = [
  item({ entity_id: "a", can_decide: true, submitted_at: "2026-08-03T00:00:00Z" }),
  item({ entity_id: "b", can_decide: true, submitted_at: "2026-08-01T00:00:00Z" }),
  item({ entity_id: "c", submitted_by: "me", status: "Changes Requested" }),
  item({ entity_id: "d", submitted_by: "me", status: "Recorded" }),
  item({ entity_id: "e", submitted_by: "other", status: "Recorded" }),
];
const s = a.splitQueue(items, "me");
t("to decide holds only decidable items", s.toDecide.length === 2 && s.toDecide.every((i) => i.canDecide));
t("oldest first", s.toDecide[0].entityId === "b");
t("returned = mine and sent back", s.returned.length === 1 && s.returned[0].entityId === "c");
t("waiting = mine and pending", s.waiting.length === 1 && s.waiting[0].entityId === "d");
t("someone else's non-decidable item is in no list", ![...s.toDecide, ...s.returned, ...s.waiting].some((i) => i.entityId === "e"));
t("no item in two lists", new Set([...s.toDecide, ...s.returned, ...s.waiting].map((i) => i.entityId)).size === 4);
t("signed-out user has no personal lists", (() => { const r = a.splitQueue(items, null); return r.returned.length === 0 && r.waiting.length === 0; })());

// every history event the database can write has a visible label and tone
const sql = fs.readFileSync(path.join(root, "supabase/migrations/0024_approval_centre.sql"), "utf8");
const sql27 = fs.readFileSync(path.join(root, "supabase/migrations/0027_attendance_timesheets.sql"), "utf8");
t("approval history accepts timesheets", sql27.includes("'vet_report', 'harvest', 'timesheet'"));
t("approval queue includes timesheets", /select 'timesheet'::text/.test(sql27));
const m = sql.match(/event text not null check \(event in \(([^)]*)\)\)/);
const events = m ? Array.from(m[1].matchAll(/'([^']+)'/g)).map((x) => x[1]) : [];
t("history events parsed from the SQL", events.length === 6, events.join(","));
t("every event has a tone", events.every((e) => !!a.EVENT_TONE[e]), events.filter((e) => !a.EVENT_TONE[e]).join(","));
t("SQL decision statuses match the app's", ["Approved", "Rejected", "Changes Requested"].every((d) => events.includes(d)));
t("paths", a.entityPath("harvest", "x") === "/dashboard/harvests/x" && a.entityPath("vet_report", "x") === "/dashboard/veterinary/x");

// safety: nothing can write history or skip the database's rules from the client
t("no write policy on approval_events", !/create policy[^;]*on approval_events for (insert|update|delete)/i.test(sql));
const actions = fs.readFileSync(path.join(root, "lib/actions/approvals.ts"), "utf8");
t("actions never set the reviewer or time (the database stamps them)", !/reviewed_by|reviewed_at/.test(actions));
t("actions never write approval_events", !/approval_events/.test(actions));
for (const f of ["components/approvals/DecisionControls.tsx", "components/approvals/ApprovalHistory.tsx", "components/approvals/QueueList.tsx", "components/approvals/ResubmitForms.tsx"]) {
  t(`${f} has no dangerouslySetInnerHTML`, !fs.readFileSync(path.join(root, f), "utf8").includes("dangerouslySetInnerHTML"));
}
process.exit(fails ? 1 : 0);
