// SERVER ONLY. Records server errors. Never throws.
import { createAdminClient } from "@/lib/supabase/admin";
import { redact } from "@/lib/redact";

export async function reportError(error: unknown, path: string): Promise<void> {
  try {
    if (!process.env.SUPABASE_SERVICE_ROLE_KEY) return;
    const e = error as { message?: string; digest?: string };
    // "Not found" and redirects are how Next.js works, not faults.
    if (e.digest?.startsWith("NEXT_")) return;
    await createAdminClient().rpc("record_error", { p_message: redact(e.message ?? String(error)), p_path: redact(path.split("?")[0]), p_digest: e.digest ?? "" });
  } catch {
    /* monitoring must never make things worse */
  }
}
