import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PageIntro } from "@/components/marketing/PageIntro";
import { createClient } from "@/lib/supabase/server";
import { formatMoney, toMinor, trackingSteps } from "@/lib/commerce";
import { etaText } from "@/lib/delivery";

export const dynamic = "force-dynamic";
// The address is a secret, so keep it out of search engines and other sites' logs.
export const metadata: Metadata = { title: "Your order", robots: { index: false }, referrer: "no-referrer" };

type Tracked = {
  order_number: string; status: string; payment_status: string; payment_method: string; delivery_method: string; total: number;
  eta_from: string | null; eta_to: string | null; station: Record<string, string> | null; pickup_code: string | null; items: { name: string; quantity: number }[];
};

export default async function TrackedOrder({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const { data } = await createClient().rpc("track_order", { p_token: token.slice(0, 40) });
  const o = data as unknown as Tracked | null;
  if (!o) notFound();
  return (
    <>
      <PageIntro title={`Order ${o.order_number}`} breadcrumbs={[{ label: "Home", href: "/" }, { label: "Your order" }]} />
      <section className="py-12">
        <div className="max-w-[640px] mx-auto px-6 space-y-5 text-sm">
          <ol className="flex flex-wrap gap-x-5 gap-y-2">
            {trackingSteps(o as never).map((s) => <li key={s.key} className={`text-xs font-bold pb-1 border-b-2 ${s.done ? "text-green border-green" : s.current ? "border-gold" : "text-ink-soft border-border"}`}>{s.done ? "✓ " : ""}{s.label}</li>)}
          </ol>
          {o.eta_from && o.eta_to && !["Delivered", "Cancelled"].includes(o.status) && <p className="font-bold">Expected {etaText(o.eta_from, o.eta_to)}</p>}
          {o.station && (
            <div className="border border-border rounded-md p-4">
              <p className="font-extrabold">{o.station.name}</p><p>{o.station.address}, {o.station.city}</p><p className="text-ink-soft">{o.station.opening_hours} {o.station.phone}</p>
              {o.pickup_code && <p className="mt-2">Collection code: <b className="text-lg tracking-widest">{o.pickup_code}</b></p>}
            </div>
          )}
          <ul className="border-y border-border divide-y divide-border">{o.items.map((i, k) => <li key={k} className="py-2">{Number(i.quantity)} × {i.name}</li>)}</ul>
          <p className="font-extrabold">Total {formatMoney(toMinor(o.total))} · {o.payment_status === "Pending Payment" && o.payment_method === "OnDelivery" ? "Pay on delivery" : o.payment_status}</p>
        </div>
      </section>
    </>
  );
}
