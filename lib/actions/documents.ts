"use server";

// Farm documents. The file is uploaded from the browser to a private bucket (storage rules apply),
// then recorded here. RLS needs documents.manage for both.
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getCurrentFarmId } from "@/lib/data/current-farm";
import { friendlyDbError } from "@/lib/actions/errors";

type Result = { success: true } | { success: false; error: string };

export async function recordDocument(input: { title: string; category: string; path: string; fileName: string; issuedOn: string; expiresOn: string; notes: string }): Promise<Result> {
  const farm = await getCurrentFarmId();
  if (!farm) return { success: false, error: "Please sign in again." };
  const { error } = await createClient().from("farm_documents").insert({
    farm_id: farm, title: input.title.trim(), category: input.category, storage_path: input.path, file_name: input.fileName.slice(0, 160),
    issued_on: input.issuedOn || null, expires_on: input.expiresOn || null, notes: input.notes.trim(),
  });
  if (error) return { success: false, error: (error as { code?: string }).code === "23514" ? "Check the title and dates." : friendlyDbError(error) };
  revalidatePath("/dashboard/documents");
  return { success: true };
}

export async function deleteDocument(id: string): Promise<Result> {
  const db = createClient();
  const { data, error } = await db.from("farm_documents").delete().eq("id", id).select("storage_path");
  if (error) return { success: false, error: friendlyDbError(error) };
  if (!data?.length) return { success: false, error: "You don't have permission to remove documents." };
  await db.storage.from("farm-documents").remove([data[0].storage_path as string]);
  revalidatePath("/dashboard/documents");
  return { success: true };
}
