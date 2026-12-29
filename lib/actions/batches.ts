"use server";

// Publishing a batch. RLS (harvests.approve) decides who; only these columns are writable.
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { friendlyDbError } from "@/lib/actions/errors";

export async function saveBatch(id: string, isPublic: boolean, showActivities: boolean, note: string): Promise<{ success: true } | { success: false; error: string }> {
  if (note.length > 600) return { success: false, error: "Keep the note under 600 characters." };
  const { data, error } = await createClient().from("harvest_batches")
    .update({ is_public: isPublic, show_activities: showActivities, public_note: note.trim() }).eq("id", id).select("code");
  if (error) return { success: false, error: friendlyDbError(error) };
  if (!data?.length) return { success: false, error: "You don't have permission to publish batches." };
  revalidatePath(`/traceability/${data[0].code}`);
  revalidatePath("/dashboard/harvests/[id]", "page");
  revalidatePath("/shop/[slug]", "page");
  return { success: true };
}
