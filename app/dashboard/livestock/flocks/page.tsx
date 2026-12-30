import type { Metadata } from "next";
import { DashboardTopbar } from "@/components/layout/DashboardTopbar";
import { FlockManager } from "@/components/dashboard/FlockManager";
import { getAccess, can } from "@/lib/auth/access";
import { getCurrentFarmId } from "@/lib/data/current-farm";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Flocks and herds" };
export const dynamic = "force-dynamic";

export default async function FlocksPage() {
  const [farm, access] = await Promise.all([getCurrentFarmId(), getAccess()]);
  const db = createClient();
  const [flocks, logs, species, items] = await Promise.all([
    db.from("flocks").select("*").eq("farm_id", farm ?? "").order("is_active", { ascending: false }).order("name"),
    db.from("flock_logs").select("*").eq("farm_id", farm ?? "").order("log_date", { ascending: false }).limit(200),
    db.from("species").select("id, name").order("name"),
    db.from("inventory_items").select("id, name, category").eq("farm_id", farm ?? "").order("name"),
  ]);
  const stock = (items.data ?? []) as { id: string; name: string; category: string }[];
  const itemName = new Map(stock.map((i) => [i.id, i.name]));
  const cards = (flocks.data ?? []).map((f) => ({
    id: f.id as string, name: f.name as string, count: Number(f.current_count), active: !!f.is_active,
    // Workers can't read inventory, so fall back to a plain label when a link exists.
    output: f.output_item_id ? itemName.get(f.output_item_id as string) ?? "stock" : null,
    feed: f.feed_item_id ? itemName.get(f.feed_item_id as string) ?? "stock" : null,
    logs: (logs.data ?? []).filter((l) => l.flock_id === f.id).slice(0, 7).map((l) => ({
      id: l.id as string, date: l.log_date as string,
      summary: [Number(l.output_qty) && `${l.output_qty} produced`, Number(l.feed_qty) && `${l.feed_qty} feed`, l.deaths && `${l.deaths} died`, l.removed && `${l.removed} sold or culled`, l.added && `${l.added} added`, l.note].filter(Boolean).join(", ") || "Nothing to report",
    })),
  }));
  return (
    <>
      <DashboardTopbar title="Flocks and herds" />
      <div className="p-6 lg:p-8 max-w-[1000px]">
        {flocks.error ? <p role="alert" className="text-sm font-semibold">Couldn&apos;t load flocks. Has migration 0036 been run?</p> : (
          <FlockManager flocks={cards} species={(species.data ?? []) as { id: string; name: string }[]}
            produce={stock.filter((i) => i.category === "Produce")} inputs={stock.filter((i) => i.category === "Input")}
            canSetUp={can(access, "livestock.edit") && can(access, "inventory.adjust")} canRecord={can(access, "livestock.create")} canRemove={can(access, "livestock.delete")} />
        )}
      </div>
    </>
  );
}
