import { createClient } from "@/lib/supabase/server";
import { getAccess, can } from "@/lib/auth/access";
import { isDay, type ReportDef } from "@/lib/reports";

export const MAX_ROWS = 5000;

/** Rows for one report, or null if the person may not run it. RLS applies underneath. */
export async function runReport(def: ReportDef, from?: string | null, to?: string | null) {
  const access = await getAccess();
  if (!access.farmId || !def.needs.every((p) => can(access, p))) return null;
  let q = createClient().from(def.table as "orders").select(def.select).eq("farm_id", access.farmId).order(def.dateColumn).limit(MAX_ROWS);
  if (def.id === "sales") q = q.eq("payment_status", "Paid");
  if (def.dated && isDay(from)) q = q.gte(def.dateColumn, from);
  if (def.dated && isDay(to)) q = q.lte(def.dateColumn, `${to}T23:59:59`.slice(0, def.dateColumn === "order_date" ? 19 : 10));
  const { data, error } = await q;
  if (error) throw new Error("Couldn't build this report.");
  return (data ?? []) as unknown as Record<string, unknown>[];
}
