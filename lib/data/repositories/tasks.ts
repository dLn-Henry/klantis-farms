import { createClient } from "@/lib/supabase/server";
import { getCurrentFarmId } from "@/lib/data/current-farm";

export type TaskPriority = "Low" | "Medium" | "High";
export type TaskStatus = "Pending" | "In Progress" | "Awaiting Verification" | "Completed" | "Cancelled";

export type Person = { id: string; name: string };

export type Task = {
  id: string;
  title: string;
  description: string;
  priority: TaskPriority;
  status: TaskStatus;
  startDate: string | null;
  dueDate: string | null;
  assignees: Person[];
  createdBy: string;
  completedAt: string | null;
  isOverdue: boolean;
  requiresVerification: boolean;
  requiresEvidence: boolean;
  submittedById: string | null;
  submittedBy: string;
  submittedAt: string | null;
  verifiedBy: string;
  verifiedAt: string | null;
  rejectionNote: string;
  isRecurring: boolean;
  checklistDone: number;
  checklistTotal: number;
};

type TaskRow = {
  id: string; title: string; description: string | null; priority: string; status: string;
  start_date: string | null; due_date: string | null; created_by: string | null; completed_at: string | null;
  requires_verification: boolean; requires_evidence: boolean; submitted_by: string | null; submitted_at: string | null;
  verified_by: string | null; verified_at: string | null; rejection_note: string | null; recurrence_id: string | null;
};

const TASK_COLUMNS =
  "id, title, description, priority, status, start_date, due_date, created_by, completed_at, requires_verification, requires_evidence, submitted_by, submitted_at, verified_by, verified_at, rejection_note, recurrence_id";

export async function getProfileNameMap(userIds: (string | null | undefined)[]): Promise<Map<string, string>> {
  const ids = Array.from(new Set(userIds.filter((x): x is string => !!x)));
  if (ids.length === 0) return new Map();
  const { data } = await createClient().from("profiles").select("id, display_name").in("id", ids);
  return new Map((data ?? []).map((p) => [p.id, p.display_name ?? "—"]));
}

export function isOverdue(dueDate: string | null, status: string): boolean {
  return !!dueDate && status !== "Completed" && status !== "Cancelled" && new Date(dueDate) < new Date(new Date().toDateString());
}

async function hydrate(rows: TaskRow[]): Promise<Task[]> {
  if (rows.length === 0) return [];
  const supabase = createClient();
  const ids = rows.map((r) => r.id);
  const [{ data: assigns }, { data: items }] = await Promise.all([
    supabase.from("task_assignees").select("task_id, user_id").in("task_id", ids),
    supabase.from("task_checklist_items").select("task_id, done").in("task_id", ids),
  ]);
  const names = await getProfileNameMap([
    ...(assigns ?? []).map((a) => a.user_id),
    ...rows.flatMap((r) => [r.created_by, r.submitted_by, r.verified_by]),
  ]);
  return rows.map((r) => {
    const mine = (items ?? []).filter((i) => i.task_id === r.id);
    return {
      id: r.id, title: r.title, description: r.description ?? "", priority: r.priority as TaskPriority,
      status: r.status as TaskStatus, startDate: r.start_date, dueDate: r.due_date,
      assignees: (assigns ?? []).filter((a) => a.task_id === r.id).map((a) => ({ id: a.user_id, name: names.get(a.user_id) ?? "—" })),
      createdBy: (r.created_by && names.get(r.created_by)) || "—",
      completedAt: r.completed_at, isOverdue: isOverdue(r.due_date, r.status),
      requiresVerification: r.requires_verification, requiresEvidence: r.requires_evidence,
      submittedById: r.submitted_by, submittedBy: (r.submitted_by && names.get(r.submitted_by)) || "",
      submittedAt: r.submitted_at, verifiedBy: (r.verified_by && names.get(r.verified_by)) || "",
      verifiedAt: r.verified_at, rejectionNote: r.rejection_note ?? "", isRecurring: !!r.recurrence_id,
      checklistDone: mine.filter((i) => i.done).length, checklistTotal: mine.length,
    };
  });
}

// Row-level security decides what comes back: managers get every task, everyone
// else only the tasks they are assigned to.
export async function getAllTasks(): Promise<Task[]> {
  const { data, error } = await createClient().from("tasks").select(TASK_COLUMNS)
    .order("due_date", { ascending: true, nullsFirst: false });
  if (error) throw error;
  return hydrate(data ?? []);
}

/** Tasks due inside a date range (calendar). */
export async function getTasksDueBetween(from: string, to: string): Promise<Task[]> {
  const { data } = await createClient().from("tasks").select(TASK_COLUMNS)
    .gte("due_date", from).lte("due_date", to).order("due_date");
  return hydrate(data ?? []);
}

export async function getTaskById(id: string): Promise<Task | undefined> {
  const { data, error } = await createClient().from("tasks").select(TASK_COLUMNS).eq("id", id).maybeSingle();
  if (error || !data) return undefined;
  return (await hydrate([data]))[0];
}

export type ChecklistItem = { id: string; label: string; done: boolean; doneBy: string; doneAt: string | null };
export type TaskFile = { id: string; name: string; mime: string; size: number; kind: "Instruction" | "Evidence"; url: string | null; uploadedBy: string };
export type TaskEvent = { id: string; event: string; detail: string; actor: string; at: string };

export async function getTaskExtras(taskId: string): Promise<{ checklist: ChecklistItem[]; files: TaskFile[]; events: TaskEvent[]; farmId: string | null }> {
  const supabase = createClient();
  const [{ data: items }, { data: files }, { data: events }, farmId] = await Promise.all([
    supabase.from("task_checklist_items").select("id, label, done, done_by, done_at").eq("task_id", taskId).order("sort_order").order("created_at"),
    supabase.from("task_attachments").select("id, path, file_name, mime_type, size_bytes, kind, uploaded_by").eq("task_id", taskId).order("created_at"),
    supabase.from("task_events").select("id, event, detail, actor, created_at").eq("task_id", taskId).order("created_at", { ascending: false }),
    getCurrentFarmId(),
  ]);
  const names = await getProfileNameMap([
    ...(items ?? []).map((i) => i.done_by), ...(files ?? []).map((f) => f.uploaded_by), ...(events ?? []).map((e) => e.actor),
  ]);
  const paths = (files ?? []).map((f) => f.path);
  const signed = new Map<string, string>();
  if (paths.length) {
    const { data } = await supabase.storage.from("task-files").createSignedUrls(paths, 3600);
    (data ?? []).forEach((d) => d.path && d.signedUrl && signed.set(d.path, d.signedUrl));
  }
  return {
    farmId,
    checklist: (items ?? []).map((i) => ({ id: i.id, label: i.label, done: i.done, doneBy: (i.done_by && names.get(i.done_by)) || "", doneAt: i.done_at })),
    files: (files ?? []).map((f) => ({
      id: f.id, name: f.file_name, mime: f.mime_type, size: Number(f.size_bytes), kind: f.kind as "Instruction" | "Evidence",
      url: signed.get(f.path) ?? null, uploadedBy: (f.uploaded_by && names.get(f.uploaded_by)) || "—",
    })),
    events: (events ?? []).map((e) => ({ id: e.id, event: e.event, detail: e.detail ?? "", actor: (e.actor && names.get(e.actor)) || "System", at: e.created_at })),
  };
}

// Farm members available to assign (active members only).
export async function getAssignableFarmMembers(): Promise<Person[]> {
  const supabase = createClient();
  const { data: memberships } = await supabase.from("farm_members").select("user_id").eq("status", "active");
  const userIds = Array.from(new Set((memberships ?? []).map((m) => m.user_id)));
  if (userIds.length === 0) return [];
  const { data: profiles } = await supabase.from("profiles").select("id, display_name").in("id", userIds);
  return (profiles ?? []).map((p) => ({ id: p.id, name: p.display_name ?? "—" })).sort((a, b) => a.name.localeCompare(b.name));
}

export type RecurringTemplate = {
  id: string; title: string; description: string; priority: string; frequency: "daily" | "weekly" | "monthly";
  weekday: number | null; dayOfMonth: number | null; startDate: string; endDate: string | null; active: boolean;
  assignees: Person[]; requiresVerification: boolean; requiresEvidence: boolean; checklist: string[];
};

export async function getRecurrences(): Promise<RecurringTemplate[]> {
  const { data } = await createClient().from("task_recurrences").select("*").order("created_at", { ascending: false });
  const rows = data ?? [];
  const names = await getProfileNameMap(rows.flatMap((r) => r.assignee_ids));
  return rows.map((r) => ({
    id: r.id, title: r.title, description: r.description ?? "", priority: r.priority, frequency: r.frequency as RecurringTemplate["frequency"],
    weekday: r.weekday, dayOfMonth: r.day_of_month, startDate: r.start_date, endDate: r.end_date, active: r.active,
    assignees: r.assignee_ids.map((id) => ({ id, name: names.get(id) ?? "—" })),
    requiresVerification: r.requires_verification, requiresEvidence: r.requires_evidence, checklist: r.checklist,
  }));
}

/** Creates any recurring occurrences that are due soon. Idempotent and cheap. */
export async function ensureRecurringTasks(): Promise<void> {
  const farmId = await getCurrentFarmId();
  if (!farmId) return;
  try { await createClient().rpc("generate_recurring_tasks", { p_farm_id: farmId, p_horizon_days: 14 }); } catch { /* never block a page */ }
}
