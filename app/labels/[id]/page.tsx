import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { batchQr } from "@/lib/traceability";
import { PrintButton } from "@/components/shop/PrintButton";

export const metadata: Metadata = { title: "Batch labels", robots: { index: false } };
export const dynamic = "force-dynamic";

// Outside the dashboard layout so only the labels print. RLS limits this to staff with harvests.view.
export default async function LabelsPage(props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  const db = createClient();
  const { data: batch } = await db.from("harvest_batches").select("code, is_public").eq("harvest_id", params.id).maybeSingle();
  if (!batch) notFound();
  const { data: harvest } = await db.from("harvests").select("harvest_date").eq("id", params.id).maybeSingle();
  const svg = batch.is_public ? await batchQr(batch.code as string) : null;

  if (!svg) return <p className="p-10 text-sm font-semibold">{batch.is_public ? "Set NEXT_PUBLIC_SITE_URL to make QR codes." : "Publish the batch before printing labels."}</p>;
  return (
    <main className="p-6 bg-white text-black">
      <div className="mb-4"><PrintButton label="Print labels" /></div>
      <div className="grid grid-cols-3 gap-3">
        {Array.from({ length: 24 }, (_, i) => (
          <div key={i} className="border border-black/40 p-2 flex items-center gap-2 break-inside-avoid">
            <div className="w-20 h-20 shrink-0" dangerouslySetInnerHTML={{ __html: svg }} />
            <div className="text-[10px] leading-tight"><b>Scan to see where this came from</b><br />{batch.code as string}<br />Harvested {harvest?.harvest_date as string}</div>
          </div>
        ))}
      </div>
    </main>
  );
}
