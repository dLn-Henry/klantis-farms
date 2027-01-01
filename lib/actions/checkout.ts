"use server";

// Customer checkout. Thin on purpose: the database (migration 0029) sets the
// prices, holds the stock and decides who may pay or cancel which order.
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { friendlyDbError } from "@/lib/actions/errors";
import { getPublicProducts } from "@/lib/data/repositories/public-catalog";
import type { DeliveryOptions } from "@/lib/delivery";
import { dispatchMessages } from "@/lib/messaging";
import { initializeTransaction, isCheckoutReady } from "@/lib/paystack";
import { parseCart, priceCart, type CartView } from "@/lib/commerce";

export type PayResult = { success: true; url: string } | { success: false; error: string };
export type PlaceResult =
  | { success: true; orderId: string; url: string | null; problem?: "voucher" | "cod" }
  | { success: false; error: string };

const NOT_ON = "Online payment isn't switched on yet. Contact us and we'll help you order.";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function priceCartAction(items: unknown): Promise<CartView> {
  const cart = parseCart(items);
  return cart.length ? priceCart(cart, await getPublicProducts()) : { lines: [], missing: [] };
}

export type PayMethod = "mobile_money" | "card";

/** Fees and dates for this cart to a region. The database works them out. */
export async function deliveryOptionsAction(items: unknown, region: string, city: string): Promise<DeliveryOptions | null> {
  const cart = parseCart(items);
  if (!cart.length) return null;
  const { data, error } = await createClient().rpc("get_delivery_options", {
    p_items: cart.map((c) => ({ product_id: c.productId, quantity: c.quantity })), p_region: region, p_city: city.slice(0, 60),
  });
  if (error) throw new Error("Couldn't work out delivery.");
  return (data as DeliveryOptions | null) ?? null;
}

async function startPayment(orderId: string, method?: PayMethod): Promise<PayResult> {
  const { data, error } = await createClient().rpc("begin_payment", { p_order: orderId });
  if (error || !data) return { success: false, error: error ? friendlyDbError(error) : "We couldn't start the payment." };
  const p = data as { reference: string; amount_minor: number; currency: string; email: string };
  try {
    const { authorizationUrl } = await initializeTransaction({
      email: p.email, amountMinor: p.amount_minor, currency: p.currency, reference: p.reference,
      channels: method === "card" || method === "mobile_money" ? [method] : undefined,
      callbackUrl: `${process.env.NEXT_PUBLIC_SITE_URL!.replace(/\/+$/, "")}/checkout/return`,
    });
    return { success: true, url: authorizationUrl };
  } catch {
    return { success: false, error: "The payment page couldn't be opened. Please try again." };
  }
}

export type OrderInput = { addressId: string; option: "Door" | "Station"; stationId: string | null; notes: string; payWith: PayMethod | "on_delivery"; voucher: string };

export async function quoteVoucher(code: string, subtotal: number, fee: number): Promise<{ success: true; discount: number } | { success: false; error: string }> {
  const { data, error } = await createClient().rpc("quote_voucher", { p_code: code, p_subtotal: subtotal, p_fee: fee });
  if (error) return { success: false, error: friendlyDbError(error) };
  const r = (data ?? {}) as { discount?: number; error?: string };
  if (r.error || r.discount === undefined) return { success: false, error: r.error ?? "That voucher code isn't valid." };
  return { success: true, discount: Number(r.discount) };
}

export async function placeOrderAndStartPayment(input: OrderInput, items: unknown): Promise<PlaceResult> {
  // Checked first: without payments we must not create orders nobody can pay.
  const onDelivery = input.payWith === "on_delivery";
  if (!onDelivery && !isCheckoutReady()) return { success: false, error: NOT_ON };
  if (!UUID.test(input.addressId)) return { success: false, error: "Choose a delivery address." };
  if (input.option === "Station" && !UUID.test(input.stationId ?? "")) return { success: false, error: "Choose a pickup station." };
  const cart = parseCart(items);
  if (!cart.length) return { success: false, error: "Your cart is empty." };

  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { success: false, error: "Please sign in to place your order." };

  const { data, error } = await supabase.rpc("place_order", {
    p_items: cart.map((c) => ({ product_id: c.productId, quantity: c.quantity })),
    p_address: input.addressId, p_option: input.option,
    p_station: input.option === "Station" ? input.stationId : null, p_notes: input.notes.trim(),
  });
  if (error || !data) return { success: false, error: error ? friendlyDbError(error) : "We couldn't place your order." };
  const orderId = (data as { order_id: string }).order_id;
  revalidatePath("/account/orders");

  // The order exists now. A voucher or pay-on-delivery choice that fails is reported on the order page.
  if (input.voucher.trim()) {
    const v = await supabase.rpc("apply_voucher", { p_order: orderId, p_code: input.voucher });
    // Don't take payment at a price the customer wasn't shown.
    if (v.error || v.data) return { success: true, orderId, url: null, problem: "voucher" };
  }
  if (input.payWith === "on_delivery") {
    const c = await supabase.rpc("choose_pay_on_delivery", { p_order: orderId });
    await dispatchMessages();
    return { success: true, orderId, url: null, problem: c.error ? "cod" : undefined };
  }
  const pay = await startPayment(orderId, input.payWith);
  return { success: true, orderId, url: pay.success ? pay.url : null };
}

export async function payForOrder(orderId: string): Promise<PayResult> {
  if (!isCheckoutReady()) return { success: false, error: NOT_ON };
  if (!UUID.test(orderId)) return { success: false, error: "That order doesn't exist." };
  return startPayment(orderId);
}

export async function cancelMyOrder(orderId: string): Promise<{ success: true } | { success: false; error: string }> {
  if (!UUID.test(orderId)) return { success: false, error: "That order doesn't exist." };
  const { error } = await createClient().rpc("cancel_my_order", { p_order: orderId });
  if (error) return { success: false, error: friendlyDbError(error) };
  await dispatchMessages();
  revalidatePath(`/account/orders/${orderId}`);
  revalidatePath("/account/orders");
  return { success: true };
}

export async function requestReturn(orderId: string, reason: string, details: string, items: { order_item_id: string; quantity: number }[]): Promise<{ success: true } | { success: false; error: string }> {
  if (!UUID.test(orderId)) return { success: false, error: "That order doesn't exist." };
  const { error } = await createClient().rpc("request_return", { p_order: orderId, p_reason: reason, p_details: details, p_items: items });
  if (error) return { success: false, error: friendlyDbError(error) };
  revalidatePath(`/account/orders/${orderId}`);
  return { success: true };
}
