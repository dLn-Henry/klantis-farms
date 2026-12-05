"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getCurrentFarmId } from "@/lib/data/current-farm";
import { friendlyDbError } from "@/lib/actions/errors";
import { ALLOWED_MIME, MAX_UPLOAD_BYTES } from "@/lib/media/constants";
import { mimeMatches, sniffMime } from "@/lib/media/sniff";
import type { TaskPriority, TaskStatus } from "@/lib/data/repositories/tasks";

export type ActionResult = { success: true } | { success: false; error: string };
export type CreateResult = { success: true; id: string } | { success: false; error: string };

// Who may do what (edit, verify, complete only your own, never verify your own
// work...) is enforced by the database (migration 0022); these actions check
// the shape of the input and relay the database's plain-English refusals.

const PRIORITIES = ["Low", "Medium", "High"];
const isDate = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s));

function lines(raw: string, max = 30): string[] {
  return raw.split(/\r?\n/).map((l) => l.trim().replace(/^[-*•]\s*/, "")).filter(Boolean).slice(0, max).map((l) => l.slice(0, 200));
}

function refresh(taskId?: string) {
  revalidatePath("/dashboard/tasks");
  revalidatePath("/dashboard/calendar");
  if (taskId) revalidatePath(`/dashboard/tasks/${taskId}`);
}

export async function createTask(formData: FormData): Promise<CreateResult> {
  const title = String(formData.get("title") ?? "").trim();
  const description = String(formData.get("description") ?? "").trim();
  const priority = String(formData.get("priority") ?? "Medium");
  const startDate = String(formData.get("startDate") ?? "").trim();
  const dueDate = String(formData.get("dueDate") ?? "").trim();
  const assignees = Array.from(new Set(formData.getAll("assignees").map(String).filter(Boolean)));
  const checklist = lines(String(formData.get("checklist") ?? ""));
  const requiresVerification = formData.get("requiresVerification") === "on";
  const requiresEvidence = formData.get("requiresEvidence") === "on";

  if (!title) return { success: false, error: "A task needs a title." };
  if (title.length > 160) return { success: false, error: "That title is too long (160 characters at most)." };
  if (!PRIORITIES.includes(priority)) return { success: false, error: "Choose a priority." };
  if ((startDate && !isDate(startDate)) || (dueDate && !isDate(dueDate))) return { success: false, error: "Check the dates." };
  if (startDate && dueDate && startDate > dueDate) return { success: false, error: "The start date can't be after the due date." };
  if (assignees.length > 20) return { success: false, error: "A task can have up to 20 people assigned." };

  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { success: false, error: "You need to be signed in to create a task." };
  const farmId = await getCurrentFarmId();
  if (!farmId) return { success: false, error: "You're not a member of a farm yet." };

  const { data, error } = await supabase.from("tasks").insert({
    farm_id: farmId, title, description: description || null, priority: priority as TaskPriority,
    start_date: startDate || null, due_date: dueDate || null, created_by: user.id,
    requires_verification: requiresVerification, requires_evidence: requiresEvidence,
  }).select("id").single();
  if (error || !data) return { success: false, error: error ? friendlyDbError(error) : "Could not create the task." };

  // Children are separate inserts; if one fails, take the task back out so we
  // never leave a half-built task behind.
  const undo = async (message: string): Promise<CreateResult> => {
    await supabase.from("tasks").delete().eq("id", data.id);
    return { success: false, error: message };
  };
  if (assignees.length) {
    const { error: e } = await supabase.from("task_assignees").insert(assignees.map((u) => ({ task_id: data.id, user_id: u, assigned_by: user.id })));
    if (e) return undo(friendlyDbError(e));
  }
  if (checklist.length) {
    const { error: e } = await supabase.from("task_checklist_items").insert(checklist.map((label, i) => ({ task_id: data.id, label, sort_order: i + 1 })));
    if (e) return undo(friendlyDbError(e));
  }
  refresh();
  return { success: true, id: data.id };
}

export async function updateTask(taskId: string, formData: FormData): Promise<ActionResult> {
  const title = String(formData.get("title") ?? "").trim();
  const priority = String(formData.get("priority") ?? "Medium");
  const startDate = String(formData.get("startDate") ?? "").trim();
  const dueDate = String(formData.get("dueDate") ?? "").trim();
  if (!title) return { success: false, error: "A task needs a title." };
  if (!PRIORITIES.includes(priority)) return { success: false, error: "Choose a priority." };
  if ((startDate && !isDate(startDate)) || (dueDate && !isDate(dueDate))) return { success: false, error: "Check the dates." };
  if (startDate && dueDate && startDate > dueDate) return { success: false, error: "The start date can't be after the due date." };

  const { data, error } = await createClient().from("tasks").update({
    title, description: String(formData.get("description") ?? "").trim() || null, priority: priority as TaskPriority,
    start_date: startDate || null, due_date: dueDate || null,
    requires_verification: formData.get("requiresVerification") === "on",
    requires_evidence: formData.get("requiresEvidence") === "on",
  }).eq("id", taskId).select("id");
  if (error) return { success: false, error: friendlyDbError(error) };
  if (!data || data.length === 0) return { success: false, error: "Only a Farm Owner or Manager can edit a task's details." };
  refresh(taskId);
  return { success: true };
}

// start / finish / submit for verification / approve / reject / cancel / reopen.
// The rules for each move (who, from which state, evidence needed, no
// self-verification) are in the database; its message comes straight back.
export async function setTaskStatus(taskId: string, status: TaskStatus, note?: string): Promise<ActionResult> {
  const { data, error } = await createClient().from("tasks")
    .update({ status, rejection_note: note ? note.trim().slice(0, 500) : null })
    .eq("id", taskId).select("id");
  if (error) return { success: false, error: friendlyDbError(error) };
  if (!data || data.length === 0) return { success: false, error: "You can't change that task." };
  refresh(taskId);
  return { success: true };
}

export async function addAssignee(taskId: string, userId: string): Promise<ActionResult> {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { success: false, error: "You need to be signed in." };
  const { error } = await supabase.from("task_assignees").insert({ task_id: taskId, user_id: userId, assigned_by: user.id });
  if (error) return { success: false, error: error.code === "23505" ? "They're already assigned." : friendlyDbError(error) };
  refresh(taskId);
  return { success: true };
}

export async function removeAssignee(taskId: string, userId: string): Promise<ActionResult> {
  const { data, error } = await createClient().from("task_assignees").delete().eq("task_id", taskId).eq("user_id", userId).select("user_id");
  if (error) return { success: false, error: friendlyDbError(error) };
  if (!data || data.length === 0) return { success: false, error: "You can't change who is assigned." };
  refresh(taskId);
  return { success: true };
}

export async function addChecklistItem(taskId: string, label: string): Promise<ActionResult> {
  const text = label.trim().slice(0, 200);
  if (!text) return { success: false, error: "Type the checklist item first." };
  const { error } = await createClient().from("task_checklist_items").insert({ task_id: taskId, label: text, sort_order: 1000 + Math.floor(Date.now() / 1000) % 100000 });
  if (error) return { success: false, error: friendlyDbError(error) };
  refresh(taskId);
  return { success: true };
}

export async function setChecklistItemDone(taskId: string, itemId: string, done: boolean): Promise<ActionResult> {
  const { data, error } = await createClient().from("task_checklist_items").update({ done }).eq("id", itemId).select("id");
  if (error) return { success: false, error: friendlyDbError(error) };
  if (!data || data.length === 0) return { success: false, error: "You can't tick this item (the task may be closed)." };
  refresh(taskId);
  return { success: true };
}

export async function removeChecklistItem(taskId: string, itemId: string): Promise<ActionResult> {
  const { data, error } = await createClient().from("task_checklist_items").delete().eq("id", itemId).select("id");
  if (error) return { success: false, error: friendlyDbError(error) };
  if (!data || data.length === 0) return { success: false, error: "You can't remove checklist items." };
  refresh(taskId);
  return { success: true };
}

// Files: the browser uploads straight to the private `task-files` bucket (the
// bucket rules decide who may); this step re-checks the real bytes and records
// the file as an Instruction (set by a manager) or Evidence (the assignee's proof).
export async function registerTaskFile(input: { taskId: string; path: string; fileName: string; kind: "Instruction" | "Evidence" }): Promise<ActionResult> {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { success: false, error: "You need to be signed in." };
  const { data: task } = await supabase.from("tasks").select("id, farm_id").eq("id", input.taskId).maybeSingle();
  if (!task) return { success: false, error: "That task wasn't found." };
  if (!input.path.startsWith(`${task.farm_id}/${task.id}/`) || input.path.includes("..")) {
    return { success: false, error: "That file isn't in this task's folder." };
  }
  if (input.kind !== "Instruction" && input.kind !== "Evidence") return { success: false, error: "Unknown file type." };

  const reject = async (error: string): Promise<ActionResult> => {
    await supabase.storage.from("task-files").remove([input.path]);
    return { success: false, error };
  };
  const { data: blob, error: dl } = await supabase.storage.from("task-files").download(input.path);
  if (dl || !blob) return { success: false, error: "The upload didn't complete. Please try again." };
  if (blob.size > MAX_UPLOAD_BYTES) return reject("That file is larger than 5 MB.");
  const real = sniffMime(new Uint8Array(await blob.slice(0, 16).arrayBuffer()));
  if (!real || !ALLOWED_MIME["private-media"].includes(real)) return reject("Use a JPG, PNG, WebP or PDF file.");
  if (blob.type && !mimeMatches(blob.type, real)) return reject("The file's contents don't match its type.");

  const fileName = input.fileName.replace(/[\u0000-\u001f<>:"\\|?*]/g, "").slice(0, 200) || "file";
  const { error } = await supabase.from("task_attachments").insert({
    farm_id: task.farm_id, task_id: task.id, kind: input.kind, path: input.path,
    file_name: fileName, mime_type: real, size_bytes: blob.size, uploaded_by: user.id,
  });
  if (error) return reject(friendlyDbError(error));
  refresh(task.id);
  return { success: true };
}

export async function deleteTaskFile(fileId: string): Promise<ActionResult> {
  const supabase = createClient();
  const { data: row } = await supabase.from("task_attachments").select("path, task_id").eq("id", fileId).maybeSingle();
  if (!row) return { success: false, error: "That file no longer exists." };
  const { data, error } = await supabase.from("task_attachments").delete().eq("id", fileId).select("id");
  if (error) return { success: false, error: friendlyDbError(error) };
  if (!data || data.length === 0) return { success: false, error: "You can only remove your own evidence while the task is open." };
  await supabase.storage.from("task-files").remove([row.path]);
  refresh(row.task_id);
  return { success: true };
}

// ---- recurring tasks -------------------------------------------------------
export async function createRecurrence(formData: FormData): Promise<ActionResult> {
  const title = String(formData.get("title") ?? "").trim();
  const frequency = String(formData.get("frequency") ?? "");
  const priority = String(formData.get("priority") ?? "Medium");
  const startDate = String(formData.get("startDate") ?? "").trim();
  const endDate = String(formData.get("endDate") ?? "").trim();
  const weekday = frequency === "weekly" ? Number(formData.get("weekday")) : null;
  const dayOfMonth = frequency === "monthly" ? Number(formData.get("dayOfMonth")) : null;
  const assignees = Array.from(new Set(formData.getAll("assignees").map(String).filter(Boolean)));

  if (!title) return { success: false, error: "Give the recurring task a title." };
  if (!["daily", "weekly", "monthly"].includes(frequency)) return { success: false, error: "Choose how often it repeats." };
  if (!PRIORITIES.includes(priority)) return { success: false, error: "Choose a priority." };
  if (!isDate(startDate) || (endDate && !isDate(endDate))) return { success: false, error: "Check the dates." };
  if (endDate && endDate < startDate) return { success: false, error: "The end date can't be before the start date." };
  if (frequency === "weekly" && !(Number.isInteger(weekday) && weekday! >= 0 && weekday! <= 6)) return { success: false, error: "Choose the day of the week." };
  if (frequency === "monthly" && !(Number.isInteger(dayOfMonth) && dayOfMonth! >= 1 && dayOfMonth! <= 28)) return { success: false, error: "Choose a day of the month (1–28)." };

  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { success: false, error: "You need to be signed in." };
  const farmId = await getCurrentFarmId();
  if (!farmId) return { success: false, error: "You're not a member of a farm yet." };

  const { error } = await supabase.from("task_recurrences").insert({
    farm_id: farmId, title, description: String(formData.get("description") ?? "").trim() || null, priority,
    frequency, weekday, day_of_month: dayOfMonth, start_date: startDate, end_date: endDate || null,
    assignee_ids: assignees, requires_verification: formData.get("requiresVerification") === "on",
    requires_evidence: formData.get("requiresEvidence") === "on", checklist: lines(String(formData.get("checklist") ?? "")),
    created_by: user.id,
  });
  if (error) return { success: false, error: friendlyDbError(error) };
  revalidatePath("/dashboard/tasks/recurring");
  return { success: true };
}

export async function setRecurrenceActive(id: string, active: boolean): Promise<ActionResult> {
  const { data, error } = await createClient().from("task_recurrences").update({ active }).eq("id", id).select("id");
  if (error) return { success: false, error: friendlyDbError(error) };
  if (!data || data.length === 0) return { success: false, error: "You can't change that." };
  revalidatePath("/dashboard/tasks/recurring");
  return { success: true };
}
