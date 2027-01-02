import type { Metadata } from "next";
import { DashboardTopbar } from "@/components/layout/DashboardTopbar";
import { DeliveryManager } from "@/components/dashboard/DeliveryManager";
import { NoAccess } from "@/components/dashboard/NoAccess";
import { getAccess, can } from "@/lib/auth/access";
import { getCurrentFarmId } from "@/lib/data/current-farm";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Delivery" };
export const dynamic = "force-dynamic";

export default async function DeliveryPage() {
  const [farm, access] = await Promise.all([getCurrentFarmId(), getAccess()]);
  if (!farm || !can(access, "delivery.manage")) return <NoAccess section="Delivery" roles={access.roles} />;
  const db = createClient();
  const [stations, zones, settings] = await Promise.all([
    db.from("pickup_stations").select("*").eq("farm_id", farm).order("region").order("city"),
    db.from("delivery_zones").select("*").eq("farm_id", farm).order("region").order("city"),
    db.from("delivery_settings").select("*").eq("farm_id", farm).maybeSingle(),
  ]);
  return (
    <>
      <DashboardTopbar title="Delivery" />
      <div className="p-6 lg:p-8">
        <h2 className="text-lg font-extrabold">Delivery and pickup</h2>
        <p className="text-sm text-ink-soft mt-0.5 mb-6">Customers only see what you set up here. A parcel is charged at the size of its largest item; set each product&apos;s size on its product page.</p>
        {stations.error || zones.error
          ? <p role="alert" className="text-sm font-semibold">Couldn&apos;t load delivery settings. Has migration 0031 been run?</p>
          : <DeliveryManager stations={(stations.data ?? []) as never} zones={(zones.data ?? []) as never} freeOver={settings.data?.free_over ?? null} cod={!!settings.data?.cod_enabled} codMax={settings.data?.cod_max ?? null} returnDays={settings.data?.return_days ?? 7} codGuests={!!settings.data?.cod_guests} />}
      </div>
    </>
  );
}
