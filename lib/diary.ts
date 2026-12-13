// Pure helpers for the farm diary (no database access, so they are unit-tested).
// The database enforces every rule below too; this only makes the screens friendly.

export const DIARY_CATEGORIES = ["Observation", "Weather", "Livestock", "Crops", "Equipment", "Visitor", "Incident", "Other"] as const;
export type DiaryCategory = (typeof DIARY_CATEGORIES)[number];
export const RELATED_TYPES = ["animal", "field", "crop_cycle", "equipment"] as const;
export type RelatedType = (typeof RELATED_TYPES)[number];
export const RELATED_LABEL: Record<RelatedType, string> = { animal: "Animal", field: "Field", crop_cycle: "Crop cycle", equipment: "Equipment" };

export const TITLE_MAX = 120;
export const BODY_MAX = 4000;
export const BACKDATE_DAYS = 7;
export const EDIT_WINDOW_HOURS = 24;

// Incidents stand out; colour is never the only signal (the word is always shown).
export const CATEGORY_TONE: Record<DiaryCategory, string> = {
  Observation: "bg-[#E7F1F8] text-[#2878A8]",
  Weather: "bg-[#E7F1F8] text-[#2878A8]",
  Livestock: "bg-[#E8F5E9] text-[#2E7D32]",
  Crops: "bg-[#E8F5E9] text-[#2E7D32]",
  Equipment: "bg-surface text-ink-soft",
  Visitor: "bg-surface text-ink-soft",
  Incident: "bg-[#FDECEA] text-[#C62828]",
  Other: "bg-surface text-ink-soft",
};

export type DiaryInput = { title: string; body: string; category: string; entryDate: string; relatedType: string; relatedId: string };

const isoDay = (d: Date) => d.toISOString().slice(0, 10);

/** The earliest and latest dates a new entry may carry (the farm is on UTC, like Ghana). */
export function dateBounds(now: Date = new Date()): { min: string; max: string } {
  const max = isoDay(now);
  const min = isoDay(new Date(now.getTime() - BACKDATE_DAYS * 86_400_000));
  return { min, max };
}

export function validateDiary(input: DiaryInput, now: Date = new Date(), creating = true): string | null {
  const title = input.title.trim(), body = input.body.trim();
  if (title.length < 2) return "Give the entry a short title.";
  if (title.length > TITLE_MAX) return `Keep the title under ${TITLE_MAX} characters.`;
  if (body.length < 3) return "Write what you saw or did.";
  if (body.length > BODY_MAX) return `Keep the entry under ${BODY_MAX} characters.`;
  if (!(DIARY_CATEGORIES as readonly string[]).includes(input.category)) return "Choose a category.";
  if (creating) {
    const { min, max } = dateBounds(now);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(input.entryDate)) return "Choose the date.";
    if (input.entryDate > max) return "An entry can't be dated in the future.";
    if (input.entryDate < min) return `Entries can only be written for the last ${BACKDATE_DAYS} days.`;
  }
  const hasType = !!input.relatedType, hasId = !!input.relatedId;
  if (hasType !== hasId) return "Choose both what to link to and which one.";
  if (hasType && !(RELATED_TYPES as readonly string[]).includes(input.relatedType)) return "That link isn't supported.";
  return null;
}

/** Only the author, and only for 24 hours after writing it. */
export function canEditEntry(e: { authorId: string; createdAt: string }, me: string | null, now: Date = new Date()): boolean {
  if (!me || e.authorId !== me) return false;
  return now.getTime() - new Date(e.createdAt).getTime() <= EDIT_WINDOW_HOURS * 3_600_000;
}

export function editTimeLeft(createdAt: string, now: Date = new Date()): string {
  const ms = EDIT_WINDOW_HOURS * 3_600_000 - (now.getTime() - new Date(createdAt).getTime());
  if (ms <= 0) return "locked";
  const h = Math.floor(ms / 3_600_000), m = Math.floor((ms % 3_600_000) / 60_000);
  return h > 0 ? `${h}h ${m}m left to edit` : `${m}m left to edit`;
}

export function formatDiaryDate(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
}
