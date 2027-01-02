import type { Metadata } from "next";
import { PageIntro } from "@/components/marketing/PageIntro";
import { TrackForm } from "@/components/shop/TrackForm";

export const metadata: Metadata = { title: "Track your order" };

export default function TrackPage() {
  return (
    <>
      <PageIntro title="Track your order" description="No account needed." breadcrumbs={[{ label: "Home", href: "/" }, { label: "Track order" }]} />
      <section className="py-14"><TrackForm /></section>
    </>
  );
}
