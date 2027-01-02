// SERVER ONLY. Order lookup by number and phone/email, limited per visitor.
import { createHash } from "node:crypto";
import { headers } from "next/headers";
import { createAdminClient } from "@/lib/supabase/admin";

export type Progress = { order_number: string; status: string; payment_status: string; eta_from: string | null; eta_to: string | null; error?: string };

export async function lookupOrder(orderNumber: string, contact: string): Promise<Progress | { error: string }> {
  const unavailable = { error: "Tracking is unavailable just now. Use the link in your order email, or contact us." };
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) return unavailable;
  const h = await headers();
  const ip = h.get("x-forwarded-for")?.split(",")[0].trim() || "unknown";
  const { data, error } = await createAdminClient().rpc("track_lookup", {
    p_number: orderNumber.slice(0, 30), p_contact: contact.slice(0, 160), p_key: createHash("sha256").update(ip).digest("hex").slice(0, 24),
  });
  return error || !data ? unavailable : (data as Progress);
}
