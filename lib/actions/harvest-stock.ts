"use server";

// Harvest to stock. The database (migration 0033) checks permissions and prevents double adds.
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { friendlyDbError } from "@/lib/actions/errors";

type Result = { success: true } | { success: false; error: string };

export async function addHarvestToStock(harvestId: string, itemId: string, quantity: number, remember: boolean): Promise<Result> {
  if (!itemId) return { success: false, error: "Choose a stock item." };
  if (!Number.isFinite(quantity) || quantity <= 0) return { success: false, error: "Enter a quantity above zero." };
  const { error } = await createClient().rpc("add_harvest_to_stock", { p_harvest: harvestId, p_item: itemId, p_quantity: quantity, p_remember: remember });
  if (error) return { success: false, error: friendlyDbError(error) };
  revalidatePath("/dashboard/harvests");
  revalidatePath(`/dashboard/harvests/${harvestId}`);
  revalidatePath("/dashboard/inventory");
  return { success: true };
}

export async function deleteStockRule(id: string): Promise<Result> {
  const { data, error } = await createClient().from("harvest_stock_rules").delete().eq("id", id).select("id");
  if (error) return { success: false, error: friendlyDbError(error) };
  if (!data?.length) return { success: false, error: "You don't have permission to change stock rules." };
  revalidatePath("/dashboard/harvests");
  return { success: true };
}
