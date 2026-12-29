// SERVER ONLY. Verifies a payment with Paystack and records it through the database.
import { createAdminClient } from "@/lib/supabase/admin";
import { dispatchMessages } from "@/lib/messaging";
import { verifyTransaction } from "@/lib/paystack";
import { settleReference, type SettleResult } from "@/lib/payments-core";

export async function settlePaymentByReference(reference: string): Promise<SettleResult> {
  const admin = createAdminClient();
  const result = await settleReference(reference, {
    verify: (ref) => verifyTransaction(ref),
    confirm: async (a) => {
      const { data, error } = await admin.rpc("confirm_payment", {
        p_reference: a.reference, p_amount_minor: a.amountMinor, p_currency: a.currency, p_channel: a.channel, p_payload: a.payload as never,
      });
      if (error) throw new Error("Couldn't record the payment.");      // thrown so Paystack retries the webhook
      return String(data);
    },
    fail: async (ref, payload) => {
      const { error } = await admin.rpc("fail_payment", { p_reference: ref, p_payload: payload as never });
      if (error) throw new Error("Couldn't record the failed payment.");
    },
  });
  await dispatchMessages();
  return result;
}

/** For the return page: which order does this payment belong to? (looked up with the server key) */
export async function orderIdForReference(reference: string): Promise<string | null> {
  const { data } = await createAdminClient().from("payments").select("order_id").eq("reference", reference).maybeSingle();
  return data?.order_id ?? null;
}
