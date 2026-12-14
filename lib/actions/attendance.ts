"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getAccess } from "@/lib/auth/access";
import { friendlyDbError } from "@/lib/actions/errors";
import { localInputToIso, validateCorrection } from "@/lib/attendance";

type Result = { success: true } | { success: false; error: string };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const fail = (error: string): Result => ({ success: false, error });
const text = (f: FormData, k: string) => String(f.get(k) ?? "").trim();

function refresh() {
  ["/dashboard/attendance", "/dashboard/approvals"].forEach((p) => revalidatePath(p));
}

// Everything below is deliberately thin. The database uses ITS OWN clock, only lets
// you clock yourself, refuses overlaps and locked weeks, and keeps a history of
// every manager correction. These actions just call it and pass the answer back.
export async function clockIn(): Promise<Result> {
  const access = await getAccess();
  if (!access.farmId) return fail("No farm is selected.");
  const { error } = await createClient().rpc("clock_in", { p_farm: access.farmId });
  if (error) return fail(friendlyDbError(error));
  refresh();
  return { success: true };
}

export async function clockOut(): Promise<Result> {
  const access = await getAccess();
  if (!access.farmId) return fail("No farm is selected.");
  const { error } = await createClient().rpc("clock_out", { p_farm: access.farmId });
  if (error) return fail(friendlyDbError(error));
  refresh();
  return { success: true };
}

export async function submitTimesheet(weekStart: string): Promise<Result> {
  if (!DAY.test(weekStart)) return fail("Choose a week.");
  const access = await getAccess();
  if (!access.farmId) return fail("No farm is selected.");
  const { error } = await createClient().rpc("submit_timesheet", { p_farm: access.farmId, p_week: weekStart });
  if (error) return fail(friendlyDbError(error));
  refresh();
  return { success: true };
}

export async function addMissingShift(formData: FormData): Promise<Result> {
  const user = text(formData, "userId"), clockIn = localInputToIso(text(formData, "clockIn")), clockOut = localInputToIso(text(formData, "clockOut")), reason = text(formData, "reason");
  if (!UUID.test(user)) return fail("Choose a person.");
  const problem = validateCorrection(clockIn, clockOut, reason);
  if (problem) return fail(problem);
  const access = await getAccess();
  if (!access.farmId) return fail("No farm is selected.");
  const { error } = await createClient().rpc("add_manual_attendance", { p_farm: access.farmId, p_user: user, p_in: clockIn, p_out: clockOut, p_reason: reason });
  if (error) return fail(friendlyDbError(error));
  refresh();
  return { success: true };
}

export async function correctShift(formData: FormData): Promise<Result> {
  const record = text(formData, "recordId"), clockIn = localInputToIso(text(formData, "clockIn")), clockOut = localInputToIso(text(formData, "clockOut")), reason = text(formData, "reason");
  if (!UUID.test(record)) return fail("That shift doesn't exist.");
  const problem = validateCorrection(clockIn, clockOut, reason);
  if (problem) return fail(problem);
  const { error } = await createClient().rpc("adjust_attendance", { p_record: record, p_in: clockIn, p_out: clockOut, p_reason: reason });
  if (error) return fail(friendlyDbError(error));
  refresh();
  revalidatePath("/dashboard/attendance/timesheets", "layout");
  return { success: true };
}
