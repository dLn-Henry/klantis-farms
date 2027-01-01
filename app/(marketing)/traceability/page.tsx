import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { PageIntro } from "@/components/marketing/PageIntro";

export const metadata: Metadata = { title: "Trace your food", description: "Enter the batch code on your label to see the harvest it came from." };

export default async function TraceabilityPage(props: { searchParams: Promise<{ code?: string }> }) {
  const searchParams = await props.searchParams;
  const code = (searchParams.code ?? "").trim().toUpperCase();
  if (/^[A-Z0-9-]{6,30}$/.test(code)) redirect(`/traceability/${code}`);
  return (
    <>
      <PageIntro title="Trace your food" description="Scan the QR code on your pack, or type the batch code from the label." breadcrumbs={[{ label: "Home", href: "/" }, { label: "Traceability" }]} />
      <section className="py-16">
        <form method="get" className="max-w-[420px] mx-auto px-6 flex gap-2">
          <input name="code" required minLength={6} maxLength={30} aria-label="Batch code" placeholder="Batch code" className="flex-1 border border-border rounded-md px-3 py-2.5 text-sm uppercase" />
          <button className="btn-solid">Look up</button>
        </form>
        {code && <p role="alert" className="text-center text-sm font-semibold mt-4">That doesn&apos;t look like a batch code.</p>}
      </section>
    </>
  );
}
