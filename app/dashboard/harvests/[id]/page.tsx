import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronLeft, ArrowRight } from "lucide-react";
import { DashboardTopbar } from "@/components/layout/DashboardTopbar";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { getHarvestById } from "@/lib/data/repositories/harvests";
import { getCropCycleById } from "@/lib/data/repositories/crop-cycles";
import { getAllInventoryItems } from "@/lib/data/repositories/inventory";
import { getRuleForHarvest } from "@/lib/data/repositories/harvest-stock";
import { BatchPanel } from "@/components/harvests/BatchPanel";
import { AddToStockForm } from "@/components/harvests/HarvestStock";
import { DecisionControls } from "@/components/approvals/DecisionControls";
import { ApprovalHistory } from "@/components/approvals/ApprovalHistory";
import { HarvestResubmitForm } from "@/components/approvals/ResubmitForms";
import { getHarvestReviewInfo, getHistoryFor } from "@/lib/data/repositories/approvals";
import { getAccess, can } from "@/lib/auth/access";
import { createClient } from "@/lib/supabase/server";

type Props = { params: Promise<{ id: string }> };

export async function generateMetadata(props: Props): Promise<Metadata> {
  const params = await props.params;
  const harvest = await getHarvestById(params.id);
  return { title: harvest?.code ?? "Harvest" };
}

export default async function HarvestDetailPage(props: Props) {
  const params = await props.params;
  const harvest = await getHarvestById(params.id);
  if (!harvest) return notFound();

  const cycle = await getCropCycleById(harvest.cropCycleId);
  const items = await getAllInventoryItems();
  const linkedItem = items.find((i) => i.transactions.some((t) => t.reference === harvest.code));
  const [info, history, access, { data: { user } }] = await Promise.all([
    getHarvestReviewInfo(params.id), getHistoryFor("harvest", params.id), getAccess(), createClient().auth.getUser(),
  ]);
  const mine = !!info && info.recordedBy === user?.id;
  const canDecide = !!info && info.status === "Recorded" && !mine && can(access, "harvests.approve");
  const canFix = !!info && info.status === "Changes Requested" && (mine || can(access, "harvests.edit"));

  const stock = await getRuleForHarvest(params.id);
  const { data: produce } = await createClient().from("inventory_items").select("id, name, unit").eq("farm_id", stock?.farmId ?? "").eq("category", "Produce").order("name");

  const { data: batch } = await createClient().from("harvest_batches").select("id, code, is_public, show_activities, public_note").eq("harvest_id", params.id).maybeSingle();

  return (
    <>
      <DashboardTopbar title="Harvests" />

      <div className="p-6 lg:p-8 max-w-[800px]">
        <Link href="/dashboard/harvests" className="inline-flex items-center gap-1 text-xs font-bold text-ink-soft hover:text-green mb-5">
          <ChevronLeft size={14} /> Back to Harvests
        </Link>

        <div className="flex items-center gap-3 mb-1">
          <h2 className="text-xl font-extrabold">{harvest.code}</h2>
          <StatusBadge status={harvest.status} />
        </div>
        <p className="text-sm text-ink-soft mb-7">{harvest.crop} · {harvest.field} · {harvest.date}</p>

        <div className="grid sm:grid-cols-2 gap-4 mb-6">
          {[
            ["Quantity", harvest.quantity],
            ["Quality Grade", harvest.qualityGrade],
            ["Destination", harvest.destination],
            ["Recorded By", harvest.recordedBy],
          ].map(([label, value]) => (
            <div key={label} className="bg-white border border-border rounded-md p-4">
              <span className="text-[11px] font-bold text-ink-soft uppercase tracking-wide">{label}</span>
              <p className="text-sm font-bold mt-1">{value}</p>
            </div>
          ))}
        </div>

        {info?.reviewNote && (info.status === "Changes Requested" || info.status === "Rejected") && (
          <p className="text-sm mb-6 bg-[#FFF4E0] border border-[#F0D9A8] rounded-md px-4 py-3 whitespace-pre-wrap"><span className="font-bold">Reviewer&apos;s note: </span>{info.reviewNote}</p>
        )}

        {stock?.status === "Recorded" && (
          <p className="text-sm mb-3 text-ink-soft">{stock.rule
            ? `Approving adds ${+(stock.quantity * stock.rule.factor).toFixed(3)} ${stock.rule.itemUnit} to ${stock.rule.item}.`
            : "No stock rule for this crop and unit yet. After approval you can add it to stock here."}</p>
        )}
        {stock?.status === "Approved" && can(access, "harvests.approve") && !linkedItem && (
          <AddToStockForm harvestId={params.id} quantity={stock.quantity} unit={stock.unit} items={produce ?? []} canRemember={can(access, "inventory.adjust")} />
        )}
        {canDecide && <div className="mb-6"><DecisionControls entityType="harvest" entityId={params.id} /></div>}
        {info?.status === "Recorded" && !canDecide && (
          <p className="text-sm text-ink-soft mb-6">{mine ? "Waiting for someone else to approve this harvest." : "Waiting for someone with permission to approve this harvest."}</p>
        )}
        {canFix && info && (
          <HarvestResubmitForm id={params.id} note={info.reviewNote} initial={{ harvestDate: info.harvestDate, quantity: info.quantity, unit: info.unit, qualityGrade: info.qualityGrade, destination: info.destination }} />
        )}

        <div className="grid sm:grid-cols-1 gap-3 mb-6">
          {cycle && (
            <Link
              href={`/dashboard/crops/${cycle.id}`}
              className="flex items-center justify-between bg-mist border border-border rounded-md px-5 py-4"
            >
              <div>
                <span className="text-xs font-bold text-ink-soft uppercase tracking-wide">Source Crop Cycle</span>
                <p className="text-sm font-bold mt-0.5">{cycle.code} — {cycle.crop} ({cycle.variety})</p>
              </div>
              <ArrowRight size={16} className="stroke-green flex-shrink-0" />
            </Link>
          )}

          {linkedItem && (
            <Link
              href={`/dashboard/inventory/${linkedItem.id}`}
              className="flex items-center justify-between bg-mist border border-border rounded-md px-5 py-4"
            >
              <div>
                <span className="text-xs font-bold text-ink-soft uppercase tracking-wide">Added to Inventory As</span>
                <p className="text-sm font-bold mt-0.5">{linkedItem.name} — {linkedItem.quantity.toLocaleString()} {linkedItem.unit} in stock</p>
              </div>
              <ArrowRight size={16} className="stroke-green flex-shrink-0" />
            </Link>
          )}
        </div>

        {batch && <BatchPanel harvestId={params.id} batch={batch as never} canPublish={can(access, "harvests.approve")} />}

        <ApprovalHistory events={history} />
      </div>
    </>
  );
}
