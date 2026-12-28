import type { Metadata } from "next";
import { DashboardTopbar } from "@/components/layout/DashboardTopbar";
import { VoucherManager } from "@/components/dashboard/VoucherManager";
import { NoAccess } from "@/components/dashboard/NoAccess";
import { getAccess, can } from "@/lib/auth/access";
import { getCurrentFarmId } from "@/lib/data/current-farm";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Vouchers" };
export const dynamic = "force-dynamic";

export default async function VouchersPage() {
  const [farm, access] = await Promise.all([getCurrentFarmId(), getAccess()]);
  if (!farm || !can(access, "vouchers.manage")) return <NoAccess section="Vouchers" roles={access.roles} />;
  const db = createClient();
  const [{ data, error }, { data: used }] = await Promise.all([
    db.from("vouchers").select("*").eq("farm_id", farm).order("created_at", { ascending: false }),
    db.from("orders").select("voucher_code, status").eq("farm_id", farm),
  ]);
  const rows = (data ?? []).map((v) => ({
    id: v.id as string, code: v.code as string, active: !!v.is_active,
    used: ((used ?? []) as { voucher_code: string | null; status: string }[]).filter((o) => o.voucher_code === v.code && o.status !== "Cancelled").length,
    summary: [v.kind === "percent" ? `${Number(v.value)}% off` : v.kind === "fixed" ? `GHS ${Number(v.value)} off` : "Free delivery",
      Number(v.min_subtotal) > 0 ? `orders from GHS ${Number(v.min_subtotal)}` : "", v.ends_at ? `ends ${new Date(v.ends_at).toLocaleDateString("en-GB")}` : "", v.is_active ? "" : "switched off"].filter(Boolean).join(", "),
  }));
  return (
    <>
      <DashboardTopbar title="Vouchers" />
      <div className="p-6 lg:p-8">
        {error ? <p role="alert" className="text-sm font-semibold">Couldn&apos;t load vouchers. Has migration 0032 been run?</p> : <VoucherManager vouchers={rows} />}
      </div>
    </>
  );
}
