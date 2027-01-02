"use server";

// Delivery setup. RLS (delivery.manage) decides who may write; table checks validate.
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getCurrentFarmId } from "@/lib/data/current-farm";
import { friendlyDbError } from "@/lib/actions/errors";
import { FEE_KEYS } from "@/lib/delivery";

type Result = { success: true } | { success: false; error: string };
type Kind = "pickup_stations" | "delivery_zones";

const text = (f: FormData, k: string) => String(f.get(k) ?? "").trim();

export async function saveDeliveryPlace(kind: Kind, id: string | null, form: FormData): Promise<Result> {
  if (kind !== "pickup_stations" && kind !== "delivery_zones") return { success: false, error: "Unknown delivery type." };
  const farm = await getCurrentFarmId();
  if (!farm) return { success: false, error: "You're not a member of a farm yet." };

  const row: Record<string, unknown> = {
    farm_id: farm, region: text(form, "region"), city: text(form, "city"),
    is_active: form.get("is_active") === "on",
  };
  for (const k of FEE_KEYS) {
    const v = text(form, k);
    if (v && !/^\d{1,5}(\.\d{1,2})?$/.test(v)) return { success: false, error: "Fees must be amounts in GHS, like 15 or 12.50." };
    row[k] = v ? Number(v) : null;
  }
  if (row.fee_small === null) return { success: false, error: "Enter the fee for a small parcel (0 if free)." };
  const min = Number(text(form, "min_days")), max = Number(text(form, "max_days"));
  if (![min, max].every((n) => Number.isInteger(n) && n >= 0 && n <= 60) || max < min) {
    return { success: false, error: "Delivery days must be whole numbers from 0 to 60, the second not less than the first." };
  }
  row.min_days = min; row.max_days = max;
  if (kind === "pickup_stations") {
    for (const k of ["name", "address", "landmark", "phone", "opening_hours", "map_url"]) row[k] = text(form, k);
  }

  const db = createClient();
  const q = id
    ? db.from(kind).update(row as never).eq("id", id).select("id")
    : db.from(kind).insert(row as never).select("id");
  const { data, error } = await q;
  if (error) {
    const dup = (error as { code?: string }).code === "23505";
    return { success: false, error: dup ? "There is already a zone for that region and town." : friendlyDbError(error) };
  }
  if (!data?.length) return { success: false, error: "You don't have permission to change delivery settings." };
  revalidatePath("/dashboard/delivery");
  return { success: true };
}

export async function deleteDeliveryPlace(kind: Kind, id: string): Promise<Result> {
  if (kind !== "pickup_stations" && kind !== "delivery_zones") return { success: false, error: "Unknown delivery type." };
  const { data, error } = await createClient().from(kind).delete().eq("id", id).select("id");
  if (error) return { success: false, error: friendlyDbError(error) };
  if (!data?.length) return { success: false, error: "You don't have permission to change delivery settings." };
  revalidatePath("/dashboard/delivery");
  return { success: true };
}

export async function saveFreeDelivery(form: FormData): Promise<Result> {
  const farm = await getCurrentFarmId();
  if (!farm) return { success: false, error: "You're not a member of a farm yet." };
  const v = text(form, "free_over");
  if (v && !(Number(v) > 0 && /^\d{1,7}(\.\d{1,2})?$/.test(v))) return { success: false, error: "Enter an amount above 0, or leave it empty." };
  const max = text(form, "cod_max"), days = Number(text(form, "return_days") || "7");
  if (max && !(Number(max) > 0)) return { success: false, error: "The pay-on-delivery limit must be above 0, or empty." };
  if (!Number.isInteger(days) || days < 0 || days > 90) return { success: false, error: "The return period is 0 to 90 days." };
  const { error } = await createClient().from("delivery_settings").upsert(
    { farm_id: farm, free_over: v ? Number(v) : null, cod_enabled: form.get("cod_enabled") === "on", cod_max: max ? Number(max) : null, return_days: days, cod_guests: form.get("cod_guests") === "on" },
    { onConflict: "farm_id" });
  if (error) return { success: false, error: friendlyDbError(error) };
  revalidatePath("/dashboard/delivery");
  return { success: true };
}
