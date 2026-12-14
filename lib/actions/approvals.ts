"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { friendlyDbError } from "@/lib/actions/errors";
import { validateDecision, type Decision, type EntityType } from "@/lib/approvals";

type Result = { success: true } | { success: false; error: string };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const fail = (error: string): Result => ({ success: false, error });
const TABLE: Record<EntityType, "veterinary_reports" | "harvests" | "timesheets"> = { vet_report: "veterinary_reports", harvest: "harvests", timesheet: "timesheets" };

function refresh() {
  ["/dashboard/approvals", "/dashboard/veterinary", "/dashboard/harvests", "/dashboard/attendance", "/dashboard/notifications"].forEach((p) => revalidatePath(p));
}

// Deliberately thin. The database decides who may decide what: no self-approval,
// a reason when rejecting or returning, who the reviewer is and when, and that a
// decided item is final. This only sends the decision and passes the answer back.
export async function decideApproval(entityType: EntityType, id: string, decision: Decision, note: string): Promise<Result> {
  if (!TABLE[entityType] || !UUID.test(id)) return fail("That item doesn't exist.");
  const problem = validateDecision(decision, note);
  if (problem) return fail(problem);
  const { data, error } = await createClient().from(TABLE[entityType])
    .update({ status: decision, review_note: note.trim() || null }).eq("id", id).select("id");
  if (error) return fail(friendlyDbError(error));
  if (!data || data.length === 0) return fail("You can't decide on this item, or it has already been decided.");
  refresh();
  return { success: true };
}

const text = (f: FormData, k: string) => String(f.get(k) ?? "").trim();

// The person who submitted a report fixes it and sends it back to the queue.
export async function resubmitVetReport(id: string, formData: FormData): Promise<Result> {
  if (!UUID.test(id)) return fail("That report doesn't exist.");
  const reason = text(formData, "reason"), findings = text(formData, "findings");
  if (!reason) return fail("Describe the reason for the visit.");
  if (!findings) return fail("Record your findings.");
  const { data, error } = await createClient().from("veterinary_reports").update({
    reason, findings, diagnosis: text(formData, "diagnosis") || null, treatment_plan: text(formData, "treatmentPlan") || null,
    status: "Submitted",
  }).eq("id", id).select("id");
  if (error) return fail(friendlyDbError(error));
  if (!data || data.length === 0) return fail("This report can't be resubmitted right now.");
  refresh();
  revalidatePath(`/dashboard/veterinary/${id}`);
  return { success: true };
}

export async function resubmitHarvest(id: string, formData: FormData): Promise<Result> {
  if (!UUID.test(id)) return fail("That harvest doesn't exist.");
  const quantity = Number(text(formData, "quantity")), unit = text(formData, "unit"), harvestDate = text(formData, "harvestDate");
  if (!Number.isFinite(quantity) || quantity <= 0) return fail("Quantity must be greater than zero.");
  if (!unit) return fail("Choose a unit.");
  if (!harvestDate) return fail("Enter the harvest date.");
  const { data, error } = await createClient().from("harvests").update({
    quantity, unit, harvest_date: harvestDate,
    quality_grade: text(formData, "qualityGrade") || null, destination: text(formData, "destination") || null,
    status: "Recorded",
  }).eq("id", id).select("id");
  if (error) return fail(friendlyDbError(error));
  if (!data || data.length === 0) return fail("This harvest can't be resubmitted right now.");
  refresh();
  revalidatePath(`/dashboard/harvests/${id}`);
  return { success: true };
}
