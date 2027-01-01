"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { saveEnquiry } from "@/lib/contact";
import { friendlyDbError } from "@/lib/actions/errors";

type Result = { success: true } | { success: false; error: string };

export async function sendEnquiry(f: FormData): Promise<Result> {
  const t = (k: string) => String(f.get(k) ?? "").slice(0, 2000);
  // A hidden field people never see; only form-filling bots complete it.
  if (t("website")) return { success: true };
  const problem = await saveEnquiry({
    kind: t("kind") === "Newsletter" ? "Newsletter" : "Enquiry",
    name: t("name"), phone: t("phone"), email: t("email"), subject: t("subject"), message: t("message"),
  });
  return problem ? { success: false, error: problem } : { success: true };
}

export async function setHandled(id: string, handled: boolean): Promise<Result> {
  const { data, error } = await createClient().from("contact_messages").update({ handled }).eq("id", id).select("id");
  if (error) return { success: false, error: friendlyDbError(error) };
  if (!data?.length) return { success: false, error: "You don't have permission to change enquiries." };
  revalidatePath("/dashboard/messages");
  return { success: true };
}

export async function deleteEnquiry(id: string): Promise<Result> {
  const { data, error } = await createClient().from("contact_messages").delete().eq("id", id).select("id");
  if (error) return { success: false, error: friendlyDbError(error) };
  if (!data?.length) return { success: false, error: "You don't have permission to delete enquiries." };
  revalidatePath("/dashboard/messages");
  return { success: true };
}

export async function clearError(id: string): Promise<Result> {
  const { data, error } = await createClient().from("app_errors").delete().eq("id", id).select("id");
  if (error) return { success: false, error: friendlyDbError(error) };
  if (!data?.length) return { success: false, error: "Only an Owner or Manager can clear errors." };
  revalidatePath("/dashboard/health");
  return { success: true };
}
