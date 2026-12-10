"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { friendlyDbError } from "@/lib/actions/errors";

type Result = { success: true } | { success: false; error: string };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const fail = (error: string): Result => ({ success: false, error });

// Thin on purpose: row-level security means every one of these can only ever
// touch the signed-in person's own notifications.
export async function setNotificationRead(id: string, read: boolean): Promise<Result> {
  if (!UUID.test(id)) return fail("That notification doesn't exist.");
  const { error } = await createClient().from("notifications").update({ read_at: read ? new Date().toISOString() : null }).eq("id", id);
  if (error) return fail(friendlyDbError(error));
  revalidatePath("/dashboard/notifications");
  return { success: true };
}

export async function markAllNotificationsRead(): Promise<Result> {
  const { error } = await createClient().from("notifications").update({ read_at: new Date().toISOString() }).is("read_at", null);
  if (error) return fail(friendlyDbError(error));
  revalidatePath("/dashboard/notifications");
  return { success: true };
}

export async function dismissNotification(id: string): Promise<Result> {
  if (!UUID.test(id)) return fail("That notification doesn't exist.");
  const { error } = await createClient().from("notifications").delete().eq("id", id);
  if (error) return fail(friendlyDbError(error));
  revalidatePath("/dashboard/notifications");
  return { success: true };
}

export async function clearReadNotifications(): Promise<Result> {
  const { error } = await createClient().from("notifications").delete().not("read_at", "is", null);
  if (error) return fail(friendlyDbError(error));
  revalidatePath("/dashboard/notifications");
  return { success: true };
}

export async function setNotificationPreference(typeKey: string, inApp: boolean): Promise<Result> {
  if (!/^[a-z_]{3,60}$/.test(typeKey)) return fail("Unknown notification type.");
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return fail("You need to be signed in.");
  const { error } = await supabase.from("notification_preferences")
    .upsert({ user_id: user.id, type_key: typeKey, in_app: inApp }, { onConflict: "user_id,type_key" });
  if (error) return fail(friendlyDbError(error));   // e.g. "can't be turned off" comes from the database itself
  revalidatePath("/dashboard/notifications/preferences");
  return { success: true };
}
