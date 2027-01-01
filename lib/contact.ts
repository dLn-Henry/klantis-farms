// SERVER ONLY. Saves website enquiries with the server key, so the rate limit uses an address
// the visitor can't fake. The address is stored only as a short hash.
import { createHash } from "node:crypto";
import { headers } from "next/headers";
import { createAdminClient } from "@/lib/supabase/admin";

export type Enquiry = { kind: "Enquiry" | "Newsletter"; name: string; phone: string; email: string; subject: string; message: string };

export async function saveEnquiry(e: Enquiry): Promise<string | null> {
  const unavailable = "We couldn't send that. Please call or email us instead.";
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) return unavailable;
  const h = await headers();
  const ip = h.get("x-forwarded-for")?.split(",")[0].trim() || h.get("x-real-ip") || "unknown";
  const { data, error } = await createAdminClient().rpc("submit_contact", {
    p_kind: e.kind, p_name: e.name, p_phone: e.phone, p_email: e.email, p_subject: e.subject, p_message: e.message,
    p_key: createHash("sha256").update(ip).digest("hex").slice(0, 24),
  });
  return error ? unavailable : ((data as string | null) ?? null);
}
