import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/types";

// SERVER ONLY. This client uses the service-role key, which bypasses row-level security.
// Used only through functions the server role alone may execute: confirming payments,
// sending messages and reminders, saving website enquiries and recording server errors. Never import it
// from a component or a page that runs in the browser (a test checks this).
export function createAdminClient() {
  if (typeof window !== "undefined") throw new Error("The admin client must never be created in the browser.");
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("SUPABASE_SERVICE_ROLE_KEY is not configured.");
  return createClient<Database>(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}
