"use server";

// Animal records and flocks. RLS and triggers (migration 0036) enforce who may do what and move stock.
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getCurrentFarmId } from "@/lib/data/current-farm";
import { friendlyDbError } from "@/lib/actions/errors";

type Result = { success: true } | { success: false; error: string };
type Table = "animal_records" | "flocks" | "flock_logs";

const text = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const num = (f: FormData, k: string) => (text(f, k) === "" ? 0 : Number(text(f, k)));

async function insert(table: Table, row: Record<string, unknown>, duplicate: string): Promise<Result> {
  const db = createClient();
  const [{ data: { user } }, farm] = await Promise.all([db.auth.getUser(), getCurrentFarmId()]);
  if (!user || !farm) return { success: false, error: "Please sign in again." };
  const { error } = await db.from(table).insert({ ...row, farm_id: farm, ...(table === "flocks" ? {} : { recorded_by: user.id }) } as never);
  if (error) {
    const code = (error as { code?: string }).code;
    return { success: false, error: code === "23505" ? duplicate : code === "23514" ? "Check the values and dates." : friendlyDbError(error) };
  }
  revalidatePath("/dashboard/livestock", "layout");
  revalidatePath("/dashboard/inventory");
  return { success: true };
}

export async function addAnimalRecord(animalId: string, f: FormData): Promise<Result> {
  const kind = text(f, "kind");
  return insert("animal_records", {
    animal_id: animalId, kind, name: text(f, "name"), dose: text(f, "dose"), notes: text(f, "notes"),
    record_date: text(f, "record_date") || undefined, next_due: text(f, "next_due") || null,
    weight: kind === "Weight" ? num(f, "weight") || null : null,
  }, "That record already exists.");
}

export async function createFlock(f: FormData): Promise<Result> {
  const count = num(f, "opening_count");
  if (!Number.isInteger(count) || count < 1) return { success: false, error: "Enter how many animals are in the flock." };
  return insert("flocks", {
    name: text(f, "name"), species_id: text(f, "species_id"), opening_count: count, current_count: count, location: text(f, "location"),
    output_item_id: text(f, "output_item_id") || null, feed_item_id: text(f, "feed_item_id") || null,
  }, "You already have a flock with that name.");
}

export async function addFlockLog(flockId: string, f: FormData): Promise<Result> {
  const values = { deaths: num(f, "deaths"), removed: num(f, "removed"), added: num(f, "added"), output_qty: num(f, "output_qty"), feed_qty: num(f, "feed_qty") };
  if (Object.values(values).some((v) => !Number.isFinite(v) || v < 0)) return { success: false, error: "Numbers can't be negative." };
  if (![values.deaths, values.removed, values.added].every(Number.isInteger)) return { success: false, error: "Animals are counted in whole numbers." };
  return insert("flock_logs", { flock_id: flockId, log_date: text(f, "log_date") || undefined, note: text(f, "note"), ...values },
    "That day is already recorded. A manager can remove it so you can enter it again.");
}

export async function removeRecord(table: "animal_records" | "flock_logs", id: string): Promise<Result> {
  if (table !== "animal_records" && table !== "flock_logs") return { success: false, error: "Unknown record." };
  const { data, error } = await createClient().from(table).delete().eq("id", id).select("id");
  if (error) return { success: false, error: friendlyDbError(error) };
  if (!data?.length) return { success: false, error: "You don't have permission to remove records." };
  revalidatePath("/dashboard/livestock", "layout");
  return { success: true };
}

export async function setFlockActive(id: string, active: boolean): Promise<Result> {
  const { data, error } = await createClient().from("flocks").update({ is_active: active }).eq("id", id).select("id");
  if (error) return { success: false, error: friendlyDbError(error) };
  if (!data?.length) return { success: false, error: "You don't have permission to change flocks." };
  revalidatePath("/dashboard/livestock/flocks");
  return { success: true };
}
