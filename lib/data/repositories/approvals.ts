import { createClient } from "@/lib/supabase/server";
import { toQueueItem, type EntityType, type HistoryEvent, type QueueItem, type QueueRow } from "@/lib/approvals";

// Everything here goes through row-level security (the queue is a
// security-invoker view), so it can only show what the caller may already see.
export async function getApprovalQueue(): Promise<QueueItem[]> {
  const { data } = await createClient().from("approval_queue").select("*").order("submitted_at", { ascending: true }).limit(200);
  return ((data ?? []) as QueueRow[]).map(toQueueItem);
}

async function withActorNames(rows: { id: string; entity_type: string; entity_id: string; entity_code: string; event: string; actor_id: string | null; note: string | null; created_at: string }[]): Promise<HistoryEvent[]> {
  const ids = Array.from(new Set(rows.map((r) => r.actor_id).filter((x): x is string => !!x)));
  const names = new Map<string, string>();
  if (ids.length) {
    const { data } = await createClient().from("profiles").select("id, display_name").in("id", ids);
    (data ?? []).forEach((p) => names.set(p.id, p.display_name ?? "Unknown"));
  }
  return rows.map((r) => ({
    id: r.id, entityType: r.entity_type === "harvest" ? "harvest" : r.entity_type === "timesheet" ? "timesheet" : "vet_report", entityId: r.entity_id, code: r.entity_code,
    event: r.event, actorName: r.actor_id ? names.get(r.actor_id) ?? "Unknown" : "System", note: r.note ?? "", createdAt: r.created_at,
  }));
}

export async function getRecentDecisions(limit = 50): Promise<HistoryEvent[]> {
  const { data } = await createClient().from("approval_events").select("*")
    .in("event", ["Approved", "Rejected", "Changes Requested"]).order("created_at", { ascending: false }).limit(limit);
  return withActorNames(data ?? []);
}

export async function getHistoryFor(type: EntityType, id: string): Promise<HistoryEvent[]> {
  const { data } = await createClient().from("approval_events").select("*")
    .eq("entity_type", type).eq("entity_id", id).order("created_at", { ascending: true });
  return withActorNames(data ?? []);
}

// What the harvest page needs to review or resubmit (the older repository
// returns display strings only).
export type HarvestReviewInfo = {
  status: string; recordedBy: string | null; reviewNote: string;
  harvestDate: string; quantity: number; unit: string; qualityGrade: string; destination: string;
};
export async function getHarvestReviewInfo(id: string): Promise<HarvestReviewInfo | null> {
  const { data } = await createClient().from("harvests")
    .select("status, recorded_by, review_note, harvest_date, quantity, unit, quality_grade, destination").eq("id", id).single();
  if (!data) return null;
  return {
    status: data.status, recordedBy: data.recorded_by, reviewNote: data.review_note ?? "", harvestDate: data.harvest_date,
    quantity: Number(data.quantity), unit: data.unit, qualityGrade: data.quality_grade ?? "", destination: data.destination ?? "",
  };
}
