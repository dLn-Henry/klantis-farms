import { createClient } from "@/lib/supabase/server";
import { toNotification, type AppNotification, type Row } from "@/lib/notifications";

export type NotificationType = { key: string; label: string; category: string; description: string; canMute: boolean; inApp: boolean };

// Creates any "due soon / overdue" reminders for the signed-in person, then
// tidies old read ones. Idempotent; the database only ever acts on the caller's
// own items. A failure here must never break the page, so it is swallowed.
export async function refreshMyNotifications(): Promise<void> {
  try { await createClient().rpc("refresh_my_notifications"); } catch { /* reminders are best-effort */ }
}

export async function getMyNotifications(opts: { unreadOnly?: boolean; category?: string; limit?: number } = {}): Promise<AppNotification[]> {
  const supabase = createClient();
  let q = supabase.from("notifications")
    .select("id, type_key, severity, title, body, link, created_at, read_at")
    .order("created_at", { ascending: false }).limit(opts.limit ?? 100);
  if (opts.unreadOnly) q = q.is("read_at", null);
  if (opts.category) {
    const { data: keys } = await supabase.from("notification_types").select("key").eq("category", opts.category);
    q = q.in("type_key", (keys ?? []).map((k) => k.key));
  }
  const { data } = await q;
  return ((data ?? []) as Row[]).map(toNotification);
}

export async function getUnreadCount(): Promise<number> {
  const { count } = await createClient().from("notifications").select("id", { count: "exact", head: true }).is("read_at", null);
  return count ?? 0;
}

export async function getNotificationTypesWithPrefs(): Promise<NotificationType[]> {
  const supabase = createClient();
  const [{ data: types }, { data: prefs }] = await Promise.all([
    supabase.from("notification_types").select("key, label, category, description, can_mute, sort_order").order("sort_order"),
    supabase.from("notification_preferences").select("type_key, in_app"),
  ]);
  const off = new Set((prefs ?? []).filter((p) => p.in_app === false).map((p) => p.type_key));
  return (types ?? []).map((t) => ({ key: t.key, label: t.label, category: t.category, description: t.description, canMute: t.can_mute, inApp: !off.has(t.key) }));
}
