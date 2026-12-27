// The payment settlement decision, with its dependencies passed in so it can be tested
// with fakes (no network, no database). Real wiring lives in lib/payments.ts.
import { REFERENCE_RE, type VerifiedTransaction } from "@/lib/commerce";

export type SettleResult = "confirmed" | "already_confirmed" | "mismatch" | "duplicate" | "unknown_reference" | "failed" | "pending" | "error";

export type SettleDeps = {
  verify: (reference: string) => Promise<VerifiedTransaction | null>;
  confirm: (a: { reference: string; amountMinor: number; currency: string; channel: string; payload: Record<string, unknown> }) => Promise<string>;
  fail: (reference: string, payload: Record<string, unknown>) => Promise<void>;
};

const KNOWN: SettleResult[] = ["confirmed", "already_confirmed", "mismatch", "duplicate", "unknown_reference"];

/**
 * Paystack is the source of truth. We ask Paystack about the reference (never trusting the
 * webhook body or the browser), and pass ITS amount and currency to the database, which
 * compares them with what we asked for. A verify failure THROWS so the caller can answer
 * "try again later" and Paystack will retry the webhook.
 */
export async function settleReference(reference: string, deps: SettleDeps): Promise<SettleResult> {
  if (!REFERENCE_RE.test(reference)) return "unknown_reference";
  const tx = await deps.verify(reference);
  if (!tx || tx.reference !== reference) return "error";
  if (tx.status === "success") {
    const r = await deps.confirm({ reference, amountMinor: tx.amountMinor, currency: tx.currency, channel: tx.channel, payload: tx.data });
    return (KNOWN as string[]).includes(r) ? (r as SettleResult) : "error";
  }
  if (tx.status === "failed" || tx.status === "abandoned" || tx.status === "reversed") {
    await deps.fail(reference, tx.data);
    return "failed";
  }
  return "pending";     // ongoing / pending: nothing to do yet
}
