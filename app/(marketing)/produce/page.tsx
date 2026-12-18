import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { PageIntro } from "@/components/marketing/PageIntro";
import { PhotoSlot } from "@/components/ui/PhotoSlot";
import { getPublicCategories } from "@/lib/data/repositories/public-catalog";

export const metadata: Metadata = {
  title: "What We Produce",
  description: "Browse everything the farm grows and raises, by category.",
};
export const dynamic = "force-dynamic";

export default async function ProducePage() {
  const categories = await getPublicCategories();   // only categories that really have something for sale, with real counts
  return (
    <>
      <PageIntro
        title="What We Produce"
        description="Browse everything we grow and raise, by category."
        breadcrumbs={[{ label: "Home", href: "/" }, { label: "What We Produce" }]}
      />

      <section className="py-16">
        <div className="max-w-[1280px] mx-auto px-10">
          {categories.length === 0 ? (
            <p className="text-sm text-ink-soft text-center">Our products are being listed. Please check back soon, or <Link href="/contact" className="font-bold text-green">get in touch</Link>.</p>
          ) : (
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-6">
              {categories.map((cat) => (
                <Link key={cat.slug} href={`/produce/${cat.slug}`} className="block group">
                  <PhotoSlot label={`Photo — ${cat.name}`} className="h-[170px] rounded-t-md" />
                  <div className="border border-t-0 border-border rounded-b-md p-4">
                    <h3 className="text-[15px] font-bold">{cat.name}</h3>
                    <p className="text-[13px] text-ink-soft mt-1.5">{cat.description}</p>
                    <p className="text-sm font-bold text-green mt-2.5 flex items-center gap-1.5">
                      {cat.productCount} {cat.productCount === 1 ? "product" : "products"} <ArrowRight size={14} />
                    </p>
                  </div>
                </Link>
              ))}
            </div>
          )}
        </div>
      </section>
    </>
  );
}
