// SERVER ONLY. Claims queued messages with the server key and sends them.
// Never throws: a message problem must not break an order or a payment.
import { createAdminClient } from "@/lib/supabase/admin";
import { configuredChannels, requestFor, type Message } from "@/lib/messaging-core";

/** Once a day: expiring documents and vaccinations due become notifications. */
export async function sendReminders(): Promise<number> {
  try {
    if (!process.env.SUPABASE_SERVICE_ROLE_KEY) return 0;
    const { data } = await createAdminClient().rpc("send_farm_reminders");
    return Number(data ?? 0);
  } catch {
    return 0;
  }
}

export async function dispatchMessages(limit = 10): Promise<number> {
  try {
    const channels = configuredChannels(process.env);
    if (!channels.length || !process.env.SUPABASE_SERVICE_ROLE_KEY) return 0;
    const admin = createAdminClient();
    const { data, error } = await admin.rpc("claim_messages", { p_channels: channels, p_limit: limit });
    if (error || !data) return 0;
    const results = await Promise.all((data as unknown as Message[]).map(async (m) => {
      const r = requestFor(m, process.env);
      let problem: string | null = null;
      try {
        const res = await fetch(r.url, {
          method: "POST", headers: { "Content-Type": "application/json", ...r.headers },
          body: JSON.stringify(r.body), signal: AbortSignal.timeout(8000), cache: "no-store",
        });
        if (!res.ok) problem = `Provider answered ${res.status}`;
      } catch { problem = "Provider couldn't be reached"; }
      await admin.rpc("finish_message", { p_id: m.id, p_ok: problem === null, p_error: problem ?? "" });
      return problem === null;
    }));
    return results.filter(Boolean).length;
  } catch {
    return 0;
  }
}
