import { createClient } from "@/lib/supabase/server";

export type StockRule = { id: string; cropTypeId: string; crop: string; unit: string; itemId: string; item: string; itemUnit: string; factor: number };

export async function getStockRules(farmId: string): Promise<StockRule[]> {
  const db = createClient();
  const [rules, crops, items] = await Promise.all([
    db.from("harvest_stock_rules").select("*").eq("farm_id", farmId),
    db.from("crop_types").select("id, name"),
    db.from("inventory_items").select("id, name, unit").eq("farm_id", farmId),
  ]);
  const crop = new Map((crops.data ?? []).map((c) => [c.id, c.name]));
  const item = new Map((items.data ?? []).map((i) => [i.id, i]));
  return (rules.data ?? []).map((r) => ({
    id: r.id as string, cropTypeId: r.crop_type_id as string, crop: (crop.get(r.crop_type_id as string) as string) ?? "Crop",
    unit: r.harvest_unit as string, itemId: r.inventory_item_id as string,
    item: (item.get(r.inventory_item_id as string)?.name as string) ?? "Stock item",
    itemUnit: (item.get(r.inventory_item_id as string)?.unit as string) ?? "", factor: Number(r.factor),
  }));
}

/** The rule that will apply when this harvest is approved, if any. */
export async function getRuleForHarvest(harvestId: string) {
  const db = createClient();
  const { data: h } = await db.from("harvests").select("farm_id, crop_cycle_id, unit, quantity, status").eq("id", harvestId).maybeSingle();
  if (!h) return null;
  const [{ data: cycle }, rules] = await Promise.all([
    db.from("crop_cycles").select("crop_type_id").eq("id", h.crop_cycle_id ?? "").maybeSingle(),
    getStockRules(h.farm_id),
  ]);
  const rule = rules.find((r) => r.cropTypeId === cycle?.crop_type_id && r.unit === h.unit.trim().toLowerCase()) ?? null;
  return { farmId: h.farm_id as string, status: h.status as string, unit: h.unit as string, quantity: Number(h.quantity), rule };
}
