// Run: npx tsx tests/diary.test.mts
import fs from "node:fs";
import path from "node:path";
const d = await import("../lib/diary");
const root = path.resolve(import.meta.dirname, "..");
let fails = 0;
const t = (name: string, ok: boolean, extra = "") => { console.log(ok ? "PASS" : "FAIL", name, ok ? "" : extra); if (!ok) fails++; };

const now = new Date("2026-08-12T10:00:00Z");
const ok = { title: "Field B dry", body: "Soil is dry near the gate", category: "Observation", entryDate: "2026-08-12", relatedType: "", relatedId: "" };

t("a good entry passes", d.validateDiary(ok, now) === null);
t("short title refused", d.validateDiary({ ...ok, title: "x" }, now) !== null);
t("blank title refused", d.validateDiary({ ...ok, title: "   " }, now) !== null);
t("long title refused", d.validateDiary({ ...ok, title: "x".repeat(121) }, now) !== null);
t("120-char title allowed", d.validateDiary({ ...ok, title: "x".repeat(120) }, now) === null);
t("short body refused", d.validateDiary({ ...ok, body: "ab" }, now) !== null);
t("4001-char body refused", d.validateDiary({ ...ok, body: "x".repeat(4001) }, now) !== null);
t("4000-char body allowed", d.validateDiary({ ...ok, body: "x".repeat(4000) }, now) === null);
t("unknown category refused", d.validateDiary({ ...ok, category: "Gossip" }, now) !== null);
for (const c of d.DIARY_CATEGORIES) t(`category ${c} allowed and has a tone`, d.validateDiary({ ...ok, category: c }, now) === null && !!d.CATEGORY_TONE[c]);

// dates
t("future date refused", d.validateDiary({ ...ok, entryDate: "2026-08-13" }, now) !== null);
t("today allowed", d.validateDiary({ ...ok, entryDate: "2026-08-12" }, now) === null);
t("7 days back allowed", d.validateDiary({ ...ok, entryDate: "2026-08-05" }, now) === null);
t("8 days back refused", d.validateDiary({ ...ok, entryDate: "2026-08-04" }, now) !== null);
t("garbage date refused", d.validateDiary({ ...ok, entryDate: "tomorrow" }, now) !== null);
t("date not checked when editing", d.validateDiary({ ...ok, entryDate: "" }, now, false) === null);
t("date bounds", JSON.stringify(d.dateBounds(now)) === JSON.stringify({ min: "2026-08-05", max: "2026-08-12" }));

// links
t("link needs both parts (type only)", d.validateDiary({ ...ok, relatedType: "animal" }, now) !== null);
t("link needs both parts (id only)", d.validateDiary({ ...ok, relatedId: "x" }, now) !== null);
t("a full link passes", d.validateDiary({ ...ok, relatedType: "animal", relatedId: "abc" }, now) === null);
t("unknown link type refused", d.validateDiary({ ...ok, relatedType: "order", relatedId: "abc" }, now) !== null);
t("every link type has a label", d.RELATED_TYPES.every((x) => !!d.RELATED_LABEL[x]));

// edit window
const e = { authorId: "me", createdAt: "2026-08-12T08:00:00Z" };
t("author can edit within 24h", d.canEditEntry(e, "me", now));
t("exactly 24h still allowed", d.canEditEntry({ ...e, createdAt: "2026-08-11T10:00:00Z" }, "me", now));
t("over 24h is locked", !d.canEditEntry({ ...e, createdAt: "2026-08-11T09:59:00Z" }, "me", now));
t("someone else cannot edit", !d.canEditEntry(e, "other", now));
t("signed-out cannot edit", !d.canEditEntry(e, null, now));
t("time-left wording", d.editTimeLeft("2026-08-12T08:00:00Z", now) === "22h 0m left to edit");
t("locked wording", d.editTimeLeft("2026-08-10T08:00:00Z", now) === "locked");
t("minutes only near the end", /^\d+m left to edit$/.test(d.editTimeLeft("2026-08-11T10:30:00Z", now)));
t("date formatting", /Wed/.test(d.formatDiaryDate("2026-08-12")) && /2026/.test(d.formatDiaryDate("2026-08-12")));

// the limits agree with the SQL
const sql = fs.readFileSync(path.join(root, "supabase/migrations/0026_farm_diary.sql"), "utf8");
const sqlCats = Array.from((sql.match(/category text not null check \(category in \(([^)]*)\)\)/) ?? [])[1]?.matchAll(/'([^']+)'/g) ?? []).map((m) => m[1]);
t("categories match the database", JSON.stringify(sqlCats) === JSON.stringify([...d.DIARY_CATEGORIES]), sqlCats.join());
t("title limit matches the database", sql.includes("between 2 and 120") && d.TITLE_MAX === 120);
t("body limit matches the database", sql.includes("between 3 and 4000") && d.BODY_MAX === 4000);
t("backdating limit matches the database", sql.includes("current_date - 7") && d.BACKDATE_DAYS === 7);
t("edit window matches the database", sql.includes("interval '24 hours'") && d.EDIT_WINDOW_HOURS === 24);
t("link types match the database", ["animal", "field", "crop_cycle", "equipment"].every((x) => sql.includes(`'${x}'`)));
t("no delete policy in the migration", !/create policy[^;]*on diary_entries for delete/i.test(sql));

// the screens don't render markup from entries
for (const f of ["components/diary/DiaryForm.tsx", "app/dashboard/diary/page.tsx", "app/dashboard/diary/[id]/page.tsx"]) {
  t(`${f} has no dangerouslySetInnerHTML`, !fs.readFileSync(path.join(root, f), "utf8").includes("dangerouslySetInnerHTML"));
}
process.exit(fails ? 1 : 0);
