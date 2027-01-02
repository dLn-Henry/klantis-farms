"use server";

// Website pages. RLS (pages.manage) decides who; the database blocks publishing unfinished drafts.
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getCurrentFarmId } from "@/lib/data/current-farm";
import { friendlyDbError } from "@/lib/actions/errors";
import { FIXED_PAGES, slugify } from "@/lib/pages";

type Result = { success: true; id: string } | { success: false; error: string };

export async function savePage(id: string | null, input: { title: string; body: string; footer: boolean; publish: boolean }): Promise<Result> {
  const farm = await getCurrentFarmId();
  if (!farm) return { success: false, error: "Please sign in again." };
  const db = createClient();
  const row = { title: input.title.trim(), body: input.body, show_in_footer: input.footer, is_published: input.publish };
  const slug = slugify(input.title);
  if (!id && (!slug || ["track", ...FIXED_PAGES].includes(slug))) return { success: false, error: "Choose a different title." };
  const q = id ? db.from("site_pages").update(row).eq("id", id) : db.from("site_pages").insert({ ...row, farm_id: farm, slug });
  const { data, error } = await q.select("id").maybeSingle();
  if (error) {
    const code = (error as { code?: string }).code;
    return { success: false, error: code === "23505" ? "A page with that title already exists." : code === "23514" ? "Check the title and length." : friendlyDbError(error) };
  }
  if (!data) return { success: false, error: "You don't have permission to edit pages." };
  revalidatePath("/", "layout");
  return { success: true, id: data.id as string };
}

export async function deletePage(id: string): Promise<{ success: true } | { success: false; error: string }> {
  const { data, error } = await createClient().from("site_pages").delete().eq("id", id).not("slug", "in", `(${FIXED_PAGES.join(",")})`).select("id");
  if (error) return { success: false, error: friendlyDbError(error) };
  if (!data?.length) return { success: false, error: "The standard pages can't be deleted. Unpublish instead." };
  revalidatePath("/", "layout");
  return { success: true };
}
