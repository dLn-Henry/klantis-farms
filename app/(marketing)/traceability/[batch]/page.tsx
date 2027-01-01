import type { Metadata } from "next";
import Link from "next/link";
import { PageIntro } from "@/components/marketing/PageIntro";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Batch record" };

type Batch = {
  code: string; farm: string; location: string | null; crop: string | null; variety: string | null; field: string | null;
  planted: string | null; harvested: string; grade: string | null; note: string; checked: string | null;
  activities: { date: string; type: string }[]; products: { name: string; slug: string }[];
};

export default async function BatchPage(props: { params: Promise<{ batch: string }> }) {
  const params = await props.params;
  const { data, error } = await createClient().rpc("get_public_batch", { p_code: params.batch.slice(0, 30) });
  const b = data as unknown as Batch | null;
  const crumbs = [{ label: "Home", href: "/" }, { label: "Traceability", href: "/traceability" }, { label: b?.code ?? "Not found" }];

  if (!b) {
    return (
      <>
        <PageIntro title={error ? "We couldn't check that code" : "No published record"} breadcrumbs={crumbs} />
        <p className="text-center text-sm font-semibold py-14">{error ? "Please try again shortly." : "Check the code on your label."} <Link href="/traceability" className="text-green">Try another code</Link></p>
      </>
    );
  }
  const steps = [
    ...(b.planted ? [{ date: b.planted, type: "Planted" }] : []),
    ...b.activities,
    { date: b.harvested, type: "Harvested" },
    ...(b.checked ? [{ date: b.checked, type: "Harvest record approved by a second person" }] : []),
  ];
  const facts = [["Farm", b.farm], ["Location", b.location], ["Field", b.field], ["Variety", b.variety], ["Grade", b.grade], ["Batch", b.code]].filter((f) => f[1]);

  return (
    <>
      <PageIntro title={`${b.crop ?? "Farm produce"}, harvested ${b.harvested}`} breadcrumbs={crumbs} />
      <section className="py-12">
        <div className="max-w-[720px] mx-auto px-6 space-y-8">
          <dl className="grid sm:grid-cols-3 gap-3">
            {facts.map(([k, v]) => <div key={k} className="border border-border rounded-md p-3"><dt className="text-[11px] font-bold text-ink-soft uppercase">{k}</dt><dd className="text-sm font-bold">{v}</dd></div>)}
          </dl>
          {b.note && <p className="text-sm whitespace-pre-wrap">{b.note}</p>}
          <ol className="border-l-2 border-green pl-5 space-y-4">
            {steps.map((s, i) => <li key={i} className="text-sm"><b>{s.type}</b><span className="block text-xs text-ink-soft">{s.date}</span></li>)}
          </ol>
          {b.products.length > 0 && <p className="text-sm">Sold as: {b.products.map((p) => <Link key={p.slug} href={`/shop/${p.slug}`} className="font-bold text-green underline mr-3">{p.name}</Link>)}</p>}
        </div>
      </section>
    </>
  );
}
