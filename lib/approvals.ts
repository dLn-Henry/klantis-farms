// Pure helpers for the approval centre (no database access, so unit-testable).

export type EntityType = "vet_report" | "harvest" | "timesheet";
export type Decision = "Approved" | "Rejected" | "Changes Requested";

export const ENTITY_LABEL: Record<EntityType, string> = { vet_report: "Veterinary report", harvest: "Harvest", timesheet: "Timesheet" };
export const MIN_REASON = 3;
export const MAX_NOTE = 500;

/** Mirrors the database rule: returning or rejecting needs a reason. The database enforces it too. */
export function validateDecision(decision: Decision, note: string): string | null {
  const n = note.trim();
  if (n.length > MAX_NOTE) return `Keep the reason under ${MAX_NOTE} characters.`;
  if (decision !== "Approved" && n.length < MIN_REASON) {
    return decision === "Rejected"
      ? "Please say why you are rejecting this, so the person knows what happened."
      : "Please say what needs to change, so the person knows what to fix.";
  }
  return null;
}

export type QueueItem = {
  entityType: EntityType;
  entityId: string;
  code: string;
  summary: string;
  status: string;
  submittedBy: string | null;
  submitterName: string;
  submittedAt: string;
  reviewNote: string;
  link: string;
  canDecide: boolean;
};

export type QueueRow = {
  entity_type: string; entity_id: string; code: string; summary: string | null; status: string;
  submitted_by: string | null; submitter_name: string | null; submitted_at: string;
  review_note: string | null; link: string; can_decide: boolean;
};

export function toQueueItem(r: QueueRow): QueueItem {
  return {
    entityType: r.entity_type === "harvest" ? "harvest" : r.entity_type === "timesheet" ? "timesheet" : "vet_report",
    entityId: r.entity_id, code: r.code, summary: r.summary ?? "", status: r.status,
    submittedBy: r.submitted_by, submitterName: r.submitter_name ?? "Unknown",
    submittedAt: r.submitted_at, reviewNote: r.review_note ?? "", link: r.link, canDecide: r.can_decide,
  };
}

/** The three lists on the Approvals page. An item is never in two of them. */
export function splitQueue(items: QueueItem[], me: string | null) {
  const toDecide = items.filter((i) => i.canDecide);
  const returned = items.filter((i) => !i.canDecide && i.submittedBy === me && i.status === "Changes Requested");
  const waiting = items.filter((i) => !i.canDecide && i.submittedBy === me && i.status !== "Changes Requested");
  // oldest first: whoever has waited longest is at the top
  const oldest = (a: QueueItem, b: QueueItem) => a.submittedAt.localeCompare(b.submittedAt);
  return { toDecide: [...toDecide].sort(oldest), returned: [...returned].sort(oldest), waiting: [...waiting].sort(oldest) };
}

export type HistoryEvent = {
  id: string; entityType: EntityType; entityId: string; code: string;
  event: string; actorName: string; note: string; createdAt: string;
};

// Colour is never the only signal: every event also has its own word.
export const EVENT_TONE: Record<string, string> = {
  Submitted: "bg-[#E7F1F8] text-[#2878A8]",
  Resubmitted: "bg-[#E7F1F8] text-[#2878A8]",
  Edited: "bg-surface text-ink-soft",
  Approved: "bg-[#E8F5E9] text-[#2E7D32]",
  Rejected: "bg-[#FDECEA] text-[#C62828]",
  "Changes Requested": "bg-[#FFF4E0] text-[#B4801F]",
};

export function entityPath(type: EntityType, id: string): string {
  if (type === "timesheet") return `/dashboard/attendance/timesheets/${id}`;
  return type === "harvest" ? `/dashboard/harvests/${id}` : `/dashboard/veterinary/${id}`;
}
