"use server";

// Reviews. The database checks the reviewer received the product, and who may moderate.
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { friendlyDbError } from "@/lib/actions/errors";

type Result = { success: true } | { success: false; error: string };

export async function submitReview(productId: string, rating: number, title: string, body: string): Promise<Result> {
  const { error } = await createClient().rpc("submit_review", { p_product: productId, p_rating: rating, p_title: title, p_body: body });
  if (error) return { success: false, error: friendlyDbError(error) };
  revalidatePath("/shop/[slug]", "page");
  revalidatePath("/shop");
  return { success: true };
}

export async function moderateReview(id: string, hidden: boolean, reply: string): Promise<Result> {
  const { error } = await createClient().rpc("moderate_review", { p_id: id, p_hidden: hidden, p_reply: reply });
  if (error) return { success: false, error: friendlyDbError(error) };
  revalidatePath("/dashboard/reviews");
  revalidatePath("/shop/[slug]", "page");
  return { success: true };
}
