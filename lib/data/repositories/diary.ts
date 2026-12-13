import { createClient } from "@/lib/supabase/server";
import type { RelatedType } from "@/lib/diary";

export type DiaryEntry = {
  id: string; entryDate: string; category: string; title: string; body: string;
  authorId: string; authorName: string; relatedType: RelatedType | null; relatedId: string | null; relatedLabel: string | null;
  editedAt: string | null; createdAt: string;
};

type Row = {
  id: string; entry_date: string; category: string; title: string; body: string; author_id: string;
  related_type: string | null; related_id: string | null; edited_at: string | null; created_at: string;
};

async function authorNames(ids: string[]): Promise<Map<string, string>> {
  const names = new Map<string, string>();
  if (!ids.length) return names;
  const { data } = await createClient().from("profiles").select("id, display_name").in("id", ids);
  (data ?? []).forEach((p) => names.set(p.id, p.display_name ?? "Unknown"));
  return names;
}

// The label of a linked record is looked up as the READER, so someone who isn't
// allowed to see (say) a particular animal just sees "a linked record" instead.
async function relatedLabel(type: string | null, id: string | null): Promise<string | null> {
  if (!type || !id) return null;
  const s = createClient();
  if (type === "animal") { const { data } = await s.from("animals").select("tag").eq("id", id).maybeSingle(); return data?.tag ? `Animal ${data.tag}` : null; }
  if (type === "field") { const { data } = await s.from("fields").select("name").eq("id", id).maybeSingle(); return data?.name ? `Field ${data.name}` : null; }
  if (type === "equipment") { const { data } = await s.from("equipment").select("name").eq("id", id).maybeSingle(); return data?.name ? `Equipment ${data.name}` : null; }
  if (type === "crop_cycle") { const { data } = await s.from("crop_cycles").select("code").eq("id", id).maybeSingle(); return data?.code ? `Crop cycle ${data.code}` : null; }
  return null;
}

function toEntry(r: Row, names: Map<string, string>, label: string | null = null): DiaryEntry {
  return {
    id: r.id, entryDate: r.entry_date, category: r.category, title: r.title, body: r.body, authorId: r.author_id,
    authorName: names.get(r.author_id) ?? "Unknown", relatedType: (r.related_type as RelatedType | null), relatedId: r.related_id,
    relatedLabel: label, editedAt: r.edited_at, createdAt: r.created_at,
  };
}

export async function getDiaryEntries(opts: { category?: string; limit?: number } = {}): Promise<DiaryEntry[]> {
  let q = createClient().from("diary_entries")
    .select("id, entry_date, category, title, body, author_id, related_type, related_id, edited_at, created_at")
    .order("entry_date", { ascending: false }).order("created_at", { ascending: false }).limit(opts.limit ?? 100);
  if (opts.category) q = q.eq("category", opts.category);
  const { data } = await q;
  const rows = (data ?? []) as Row[];
  const names = await authorNames(Array.from(new Set(rows.map((r) => r.author_id))));
  return rows.map((r) => toEntry(r, names));
}

export async function getDiaryEntry(id: string): Promise<DiaryEntry | null> {
  const { data } = await createClient().from("diary_entries")
    .select("id, entry_date, category, title, body, author_id, related_type, related_id, edited_at, created_at").eq("id", id).maybeSingle();
  if (!data) return null;
  const r = data as Row;
  const [names, label] = await Promise.all([authorNames([r.author_id]), relatedLabel(r.related_type, r.related_id)]);
  return toEntry(r, names, label);
}

export type RelatedOptions = Record<RelatedType, { id: string; label: string }[]>;

// Only records the person may already see are offered.
export async function getRelatedOptions(): Promise<RelatedOptions> {
  const s = createClient();
  const [animals, fields, cycles, equipment] = await Promise.all([
    s.from("animals").select("id, tag").order("tag").limit(300),
    s.from("fields").select("id, name").order("name").limit(100),
    s.from("crop_cycles").select("id, code").order("code", { ascending: false }).limit(100),
    s.from("equipment").select("id, name").order("name").limit(100),
  ]);
  return {
    animal: (animals.data ?? []).map((a) => ({ id: a.id, label: a.tag })),
    field: (fields.data ?? []).map((f) => ({ id: f.id, label: f.name })),
    crop_cycle: (cycles.data ?? []).map((c) => ({ id: c.id, label: c.code })),
    equipment: (equipment.data ?? []).map((e) => ({ id: e.id, label: e.name })),
  };
}
