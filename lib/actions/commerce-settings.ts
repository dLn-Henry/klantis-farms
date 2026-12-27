"use server";

// Shop settings, saved separately from the site settings so that neither form
// can break the other. guard_settings() (migration 0029) validates and
// RLS decides who may save.
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getCurrentFarmId } from "@/lib/data/current-farm";
import { friendlyDbError } from "@/lib/actions/errors";
import type { SettingsResult } from "@/lib/actions/site-settings";

export async function saveCommerceSettings(formData: FormData): Promise<SettingsResult> {
  const farmId = await getCurrentFarmId();
  if (!farmId) return { success: false, error: "You're not a member of a farm yet." };
  const value = (k: string) => String(formData.get(k) ?? "").trim();
  const fee = value("commerce.delivery_fee");
  if (fee && !/^[0-9]{1,4}(\.[0-9]{1,2})?$/.test(fee)) return { success: false, error: "The delivery fee must be an amount in GHS, like 15 or 12.50." };

  const rows = ["commerce.delivery_fee", "commerce.pickup_address", "commerce.pickup_hours", "commerce.delivery_areas"]
    .map((key) => ({ farm_id: farmId, key, value: value(key), is_public: true }));
  if (rows.some((r) => r.value.length > 600)) return { success: false, error: "Keep each field under 600 characters." };

  const { error } = await createClient().from("settings").upsert(rows, { onConflict: "farm_id,key" });
  if (error) return { success: false, error: friendlyDbError(error) };
  revalidatePath("/checkout");
  revalidatePath("/dashboard/settings");
  return { success: true };
}
