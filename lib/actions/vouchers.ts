"use server";

// Voucher codes. RLS (vouchers.manage) decides who may write; table checks validate.
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getCurrentFarmId } from "@/lib/data/current-farm";
import { friendlyDbError } from "@/lib/actions/errors";

type Result = { success: true } | { success: false; error: string };

export async function createVoucher(f: FormData): Promise<Result> {
  const farm = await getCurrentFarmId();
  if (!farm) return { success: false, error: "You're not a member of a farm yet." };
  const text = (k: string) => String(f.get(k) ?? "").trim();
  const num = (k: string) => (text(k) === "" ? null : Number(text(k)));
  // Ghana is UTC, so the form's local time is stored as it is.
  const when = (k: string) => (text(k) ? `${text(k)}:00Z` : null);
  const { error } = await createClient().from("vouchers").insert({
    farm_id: farm, code: text("code").toUpperCase(), kind: text("kind"), value: num("value") ?? 0, min_subtotal: num("min_subtotal") ?? 0,
    max_discount: num("max_discount"), usage_limit: num("usage_limit"), per_customer_limit: num("per_customer_limit") ?? 1,
    ends_at: when("ends_at"), ...(when("starts_at") ? { starts_at: when("starts_at") } : {}),
  });
  if (error) {
    const code = (error as { code?: string }).code;
    return { success: false, error: code === "23505" ? "That code already exists." : code === "23514" ? "Check the code (3 to 20 letters or numbers), the values and the dates." : friendlyDbError(error) };
  }
  revalidatePath("/dashboard/vouchers");
  return { success: true };
}

export async function setVoucherActive(id: string, active: boolean): Promise<Result> {
  const { data, error } = await createClient().from("vouchers").update({ is_active: active }).eq("id", id).select("id");
  if (error) return { success: false, error: friendlyDbError(error) };
  if (!data?.length) return { success: false, error: "You don't have permission to change vouchers." };
  revalidatePath("/dashboard/vouchers");
  return { success: true };
}
