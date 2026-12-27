"use server";

// Customer checkout. Thin on purpose: the database (migration 0029) sets the
// prices, holds the stock and decides who may pay or cancel which order.
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { friendlyDbError } from "@/lib/actions/errors";
import { getPublicProducts } from "@/lib/data/repositories/public-catalog";
import { initializeTransaction, isCheckoutReady } from "@/lib/paystack";
import { normalizePhone, parseCart, priceCart, validateCheckout, type CartView, type CheckoutInput } from "@/lib/commerce";

export type PayResult = { success: true; url: string } | { success: false; error: string };
export type PlaceResult =
  | { success: true; orderId: string; url: string | null }
  | { success: false; error: string };

const NOT_ON = "Online payment isn't switched on yet. Contact us and we'll help you order.";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function priceCartAction(items: unknown): Promise<CartView> {
  const cart = parseCart(items);
  return cart.length ? priceCart(cart, await getPublicProducts()) : { lines: [], missing: [] };
}

async function startPayment(orderId: string): Promise<PayResult> {
  const { data, error } = await createClient().rpc("begin_payment", { p_order: orderId });
  if (error || !data) return { success: false, error: error ? friendlyDbError(error) : "We couldn't start the payment." };
  const p = data as { reference: string; amount_minor: number; currency: string; email: string };
  try {
    const { authorizationUrl } = await initializeTransaction({
      email: p.email, amountMinor: p.amount_minor, currency: p.currency, reference: p.reference,
      callbackUrl: `${process.env.NEXT_PUBLIC_SITE_URL!.replace(/\/+$/, "")}/checkout/return`,
    });
    return { success: true, url: authorizationUrl };
  } catch {
    return { success: false, error: "The payment page couldn't be opened. Please try again." };
  }
}

export async function placeOrderAndStartPayment(input: CheckoutInput, items: unknown): Promise<PlaceResult> {
  // Checked first: without payments we must not create orders nobody can pay.
  if (!isCheckoutReady()) return { success: false, error: NOT_ON };
  const problem = validateCheckout(input);
  if (problem) return { success: false, error: problem };
  const cart = parseCart(items);
  if (!cart.length) return { success: false, error: "Your cart is empty." };

  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { success: false, error: "Please sign in to place your order." };

  const { data, error } = await supabase.rpc("place_order", {
    p_items: cart.map((c) => ({ product_id: c.productId, quantity: c.quantity })),
    p_method: input.method, p_name: input.name.trim(), p_phone: normalizePhone(input.phone),
    p_address: input.address.trim(), p_notes: input.notes.trim(),
  });
  if (error || !data) return { success: false, error: error ? friendlyDbError(error) : "We couldn't place your order." };
  const orderId = (data as { order_id: string }).order_id;
  revalidatePath("/account/orders");

  // The order exists now. If Paystack can't be reached, the order page offers "Pay now".
  const pay = await startPayment(orderId);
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
  revalidatePath(`/account/orders/${orderId}`);
  revalidatePath("/account/orders");
  return { success: true };
}
