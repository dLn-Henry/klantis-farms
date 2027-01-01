import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { REFERENCE_RE } from "@/lib/commerce";
import { orderIdForReference, settlePaymentByReference } from "@/lib/payments";

export const dynamic = "force-dynamic";

// Paystack sends the customer back here after paying. We don't trust the URL either: we ask
// Paystack about the reference (same path as the webhook, safely repeatable), then send the
// customer to THEIR order, only if it really is theirs.
export default async function CheckoutReturnPage(props: { searchParams: Promise<{ reference?: string; trxref?: string }> }) {
  const searchParams = await props.searchParams;
  const reference = searchParams.reference ?? searchParams.trxref ?? "";
  if (!REFERENCE_RE.test(reference)) redirect("/account/orders");

  let result = "error";
  try { result = await settlePaymentByReference(reference); } catch { result = "error"; }

  const orderId = await orderIdForReference(reference).catch(() => null);
  if (orderId) {
    const { data } = await createClient().rpc("get_my_order", { p_order: orderId });
    if (data) redirect(`/account/orders/${orderId}?payment=${encodeURIComponent(result)}`);
  }
  redirect("/account/orders");
}
