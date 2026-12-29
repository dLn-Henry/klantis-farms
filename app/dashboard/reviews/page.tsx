import type { Metadata } from "next";
import { DashboardTopbar } from "@/components/layout/DashboardTopbar";
import { ReviewModeration } from "@/components/dashboard/ReviewModeration";
import { NoAccess } from "@/components/dashboard/NoAccess";
import { getAccess, can } from "@/lib/auth/access";
import { getCurrentFarmId } from "@/lib/data/current-farm";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Reviews" };
export const dynamic = "force-dynamic";

export default async function ReviewsPage() {
  const [farm, access] = await Promise.all([getCurrentFarmId(), getAccess()]);
  if (!farm || !can(access, "reviews.moderate")) return <NoAccess section="Reviews" roles={access.roles} />;
  const db = createClient();
  const [{ data, error }, { data: products }] = await Promise.all([
    db.from("product_reviews").select("*").eq("farm_id", farm).order("created_at", { ascending: false }).limit(100),
    db.from("products").select("id, name").eq("farm_id", farm),
  ]);
  const names = new Map((products ?? []).map((p) => [p.id, p.name]));
  return (
    <>
      <DashboardTopbar title="Reviews" />
      <div className="p-6 lg:p-8">
        {error ? <p role="alert" className="text-sm font-semibold">Couldn&apos;t load reviews. Has migration 0032 been run?</p> : (
          <ul className="bg-white border border-border rounded-md divide-y divide-border">
            {!data?.length && <li className="p-5 text-sm text-ink-soft">No reviews yet. Buyers can review once an order is delivered.</li>}
            {data?.map((r) => (
              <li key={r.id} className="p-4 text-sm">
                <p><b>{names.get(r.product_id as string)}</b>, {r.rating}/5 from {r.reviewer_name}{r.hidden ? " (hidden)" : ""}</p>
                <p className="text-ink-soft">{r.title} {r.body}</p>
                <ReviewModeration id={r.id as string} hidden={!!r.hidden} reply={(r.farm_reply as string | null) ?? ""} />
              </li>
            ))}
          </ul>
        )}
      </div>
    </>
  );
}
