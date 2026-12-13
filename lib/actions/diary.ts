"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getAccess } from "@/lib/auth/access";
import { friendlyDbError } from "@/lib/actions/errors";
import { validateDiary } from "@/lib/diary";

type Result = { success: true; id?: string } | { success: false; error: string };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const text = (f: FormData, k: string) => String(f.get(k) ?? "").trim();

function read(f: FormData) {
  return { title: text(f, "title"), body: text(f, "body"), category: text(f, "category"), entryDate: text(f, "entryDate"), relatedType: text(f, "relatedType"), relatedId: text(f, "relatedId") };
}

// Thin: the database makes the signed-in person the author, limits the date to the
// last 7 days, checks the link belongs to this farm, and locks entries after 24 hours.
export async function createDiaryEntry(formData: FormData): Promise<Result> {
  const input = read(formData);
  const problem = validateDiary(input);
  if (problem) return { success: false, error: problem };
  if (input.relatedId && !UUID.test(input.relatedId)) return { success: false, error: "That link isn't valid." };
  const access = await getAccess();
  if (!access.farmId) return { success: false, error: "No farm is selected." };
  const { data, error } = await createClient().from("diary_entries").insert({
    farm_id: access.farmId, category: input.category, title: input.title, body: input.body, entry_date: input.entryDate,
    related_type: input.relatedType || null, related_id: input.relatedId || null,
  }).select("id").single();
  if (error) return { success: false, error: friendlyDbError(error) };
  revalidatePath("/dashboard/diary");
  return { success: true, id: data.id };
}

export async function updateDiaryEntry(id: string, formData: FormData): Promise<Result> {
  if (!UUID.test(id)) return { success: false, error: "That entry doesn't exist." };
  const input = read(formData);
  const problem = validateDiary(input, new Date(), false);
  if (problem) return { success: false, error: problem };
  const { data, error } = await createClient().from("diary_entries")
    .update({ title: input.title, body: input.body, category: input.category }).eq("id", id).select("id");
  if (error) return { success: false, error: friendlyDbError(error) };
  if (!data || data.length === 0) return { success: false, error: "You can't edit this entry." };
  revalidatePath("/dashboard/diary");
  revalidatePath(`/dashboard/diary/${id}`);
  return { success: true, id };
}
