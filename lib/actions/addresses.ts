"use server";

// The customer's own address book. RLS limits every row to its owner.
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { friendlyDbError } from "@/lib/actions/errors";
import type { Address } from "@/lib/delivery";

export type AddressResult = { success: true; address: Address } | { success: false; error: string };

export async function saveAddress(id: string | null, input: Omit<Address, "id">): Promise<AddressResult> {
  const db = createClient();
  const row = {
    full_name: input.full_name.trim(), phone: input.phone.trim(), phone2: input.phone2.trim(), region: input.region,
    city: input.city.trim(), address: input.address.trim(), landmark: input.landmark.trim(), email: input.email.trim(), is_default: input.is_default,
  };
  const q = id ? db.from("customer_addresses").update(row).eq("id", id) : db.from("customer_addresses").insert(row);
  const { data, error } = await q.select("*").maybeSingle();
  if (error) {
    const check = (error as { code?: string }).code === "23514";
    return { success: false, error: check ? "Check the phone numbers, town and address." : friendlyDbError(error) };
  }
  if (!data) return { success: false, error: "Please sign in again." };
  revalidatePath("/account/addresses");
  return { success: true, address: data as unknown as Address };
}

export async function deleteAddress(id: string): Promise<{ success: true } | { success: false; error: string }> {
  const { error } = await createClient().from("customer_addresses").delete().eq("id", id);
  if (error) return { success: false, error: friendlyDbError(error) };
  revalidatePath("/account/addresses");
  return { success: true };
}
