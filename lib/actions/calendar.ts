"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getCurrentFarmId } from "@/lib/data/current-farm";
import { friendlyDbError } from "@/lib/actions/errors";

export type CalendarResult = { success: true } | { success: false; error: string };

const KINDS = ["Event", "Appointment", "Deadline", "Reminder"];
const isDate = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s));
const isTime = (s: string) => /^([01]\d|2[0-3]):[0-5]\d$/.test(s);

export async function createCalendarEvent(formData: FormData): Promise<CalendarResult> {
  const title = String(formData.get("title") ?? "").trim();
  const kind = String(formData.get("kind") ?? "Event");
  const startsOn = String(formData.get("startsOn") ?? "").trim();
  const endsOn = String(formData.get("endsOn") ?? "").trim();
  const startTime = String(formData.get("startTime") ?? "").trim();
  const endTime = String(formData.get("endTime") ?? "").trim();
  const location = String(formData.get("location") ?? "").trim().slice(0, 120);
  const description = String(formData.get("description") ?? "").trim().slice(0, 1000);

  if (!title) return { success: false, error: "Give the event a title." };
  if (title.length > 120) return { success: false, error: "That title is too long (120 characters at most)." };
  if (!KINDS.includes(kind)) return { success: false, error: "Choose a type." };
  if (!isDate(startsOn) || (endsOn && !isDate(endsOn))) return { success: false, error: "Check the dates." };
  if (endsOn && endsOn < startsOn) return { success: false, error: "The end date can't be before the start date." };
  if ((startTime && !isTime(startTime)) || (endTime && !isTime(endTime))) return { success: false, error: "Check the times." };
  if (startTime && endTime && !endsOn && endTime < startTime) return { success: false, error: "The end time can't be before the start time." };

  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { success: false, error: "You need to be signed in." };
  const farmId = await getCurrentFarmId();
  if (!farmId) return { success: false, error: "You're not a member of a farm yet." };

  const { error } = await supabase.from("calendar_events").insert({
    farm_id: farmId, title, kind, starts_on: startsOn, ends_on: endsOn || null,
    start_time: startTime || null, end_time: endTime || null, location: location || null,
    description: description || null, created_by: user.id,
  });
  if (error) {
    if (error.code === "42501") return { success: false, error: "Only a Farm Owner or Manager can add calendar events." };
    return { success: false, error: friendlyDbError(error) };
  }
  revalidatePath("/dashboard/calendar");
  return { success: true };
}

export async function deleteCalendarEvent(id: string): Promise<CalendarResult> {
  const { data, error } = await createClient().from("calendar_events").delete().eq("id", id).select("id");
  if (error) return { success: false, error: friendlyDbError(error) };
  if (!data || data.length === 0) return { success: false, error: "You can't delete that event." };
  revalidatePath("/dashboard/calendar");
  return { success: true };
}
