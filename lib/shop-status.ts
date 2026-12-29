import { createClient } from "@/lib/supabase/server";
import { isCheckoutReady } from "@/lib/paystack";

/** Ordering is open when there is at least one way to pay. */
export async function canOrderOnline(): Promise<boolean> {
  if (isCheckoutReady()) return true;
  const { data } = await createClient().rpc("get_checkout_rules");
  return !!(data as { cod_enabled?: boolean } | null)?.cod_enabled;
}
