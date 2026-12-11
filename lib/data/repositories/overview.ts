import { createClient } from "@/lib/supabase/server";
import { parseOverview, type Overview } from "@/lib/overview";

export async function getFarmOverview(farmId: string): Promise<{ overview: Overview; failed: boolean }> {
  const { data, error } = await createClient().rpc("get_farm_overview", { p_farm: farmId });
  if (error) return { overview: {}, failed: true };   // never fall back to made-up numbers
  return { overview: parseOverview(data), failed: false };
}

export type TodayTask = { id: string; title: string; status: string; dueDate: string; overdue: boolean };

// Open tasks due today or already overdue (RLS limits this to what the person may see).
export async function getTasksDueNow(limit = 6): Promise<TodayTask[]> {
  const today = new Date().toISOString().slice(0, 10);
  const { data } = await createClient().from("tasks").select("id, title, status, due_date")
    .in("status", ["Pending", "In Progress", "Awaiting Verification"]).lte("due_date", today)
    .order("due_date", { ascending: true }).limit(limit);
  return (data ?? []).filter((t) => !!t.due_date).map((t) => ({ id: t.id, title: t.title, status: t.status, dueDate: t.due_date as string, overdue: (t.due_date as string) < today }));
}

export type ActivityItem = { id: string; who: string; entityType: string; entityLabel: string; action: string; createdAt: string };

export async function getRecentActivity(limit = 8): Promise<ActivityItem[]> {
  const supabase = createClient();
  const { data } = await supabase.from("audit_log").select("id, user_id, action, entity_type, entity_label, created_at")
    .order("created_at", { ascending: false }).limit(limit);
  const ids = Array.from(new Set((data ?? []).map((r) => r.user_id).filter((x): x is string => !!x)));
  const names = new Map<string, string>();
  if (ids.length) {
    const { data: ps } = await supabase.from("profiles").select("id, display_name").in("id", ids);
    (ps ?? []).forEach((p) => names.set(p.id, p.display_name ?? "Someone"));
  }
  return (data ?? []).map((r) => ({ id: r.id, who: (r.user_id && names.get(r.user_id)) || "System", entityType: r.entity_type, entityLabel: r.entity_label, action: r.action, createdAt: r.created_at }));
}
