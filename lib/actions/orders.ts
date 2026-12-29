"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { dispatchMessages } from "@/lib/messaging";
import { friendlyDbError } from "@/lib/actions/errors";

export type OrderStatus =
  | "Pending"
  | "Confirmed"
  | "Processing"
  | "Ready"
  | "Delivered"
  | "Cancelled";

export type UpdateOrderStatusResult =
  | { success: true }
  | { success: false; error: string };

// Updates order.status only, never payment_status (no client role can write it).
// Payments are confirmed by Paystack on the server, or recorded through the
// permission-checked database functions below (migration 0029).
export async function updateOrderStatus(
  orderId: string,
  status: OrderStatus
): Promise<UpdateOrderStatusResult> {
  const supabase = createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { success: false, error: "You need to be signed in to update an order." };
  }

  const { data, error } = await supabase
    .from("orders")
    .update({ status })
    .eq("id", orderId)
    .select("id");

  if (error) {
    return { success: false, error: friendlyDbError(error) };
  }
  // Row-level security hides the row instead of erroring: nothing updated is a refusal.
  if (!data?.length) {
    return { success: false, error: "You don't have permission to change this order." };
  }
  await dispatchMessages();

  revalidatePath(`/dashboard/orders/${orderId}`);
  revalidatePath("/dashboard/orders");

  return { success: true };
}

async function refresh(orderId: string) {
  await dispatchMessages();
  revalidatePath(`/dashboard/orders/${orderId}`);
  revalidatePath("/dashboard/orders");
}

export async function recordManualPayment(orderId: string, method: string, note: string): Promise<UpdateOrderStatusResult> {
  const { error } = await createClient().rpc("record_manual_payment", { p_order: orderId, p_method: method, p_note: note });
  if (error) return { success: false, error: friendlyDbError(error) };
  await refresh(orderId);
  return { success: true };
}

export async function recordRefund(orderId: string, reason: string, restock: boolean): Promise<UpdateOrderStatusResult> {
  const { error } = await createClient().rpc("record_refund", { p_order: orderId, p_reason: reason, p_restock: restock });
  if (error) return { success: false, error: friendlyDbError(error) };
  await refresh(orderId);
  return { success: true };
}

export async function recordCollection(orderId: string, method: string, note: string): Promise<UpdateOrderStatusResult> {
  const { error } = await createClient().rpc("record_cod_collection", { p_order: orderId, p_method: method, p_note: note });
  if (error) return { success: false, error: friendlyDbError(error) };
  await refresh(orderId);
  return { success: true };
}

export async function decideReturn(orderId: string, returnId: string, action: "approve" | "reject" | "refund", note: string, restock: boolean): Promise<UpdateOrderStatusResult> {
  const { error } = await createClient().rpc("decide_return", { p_id: returnId, p_action: action, p_note: note, p_restock: restock });
  if (error) return { success: false, error: friendlyDbError(error) };
  await refresh(orderId);
  return { success: true };
}
