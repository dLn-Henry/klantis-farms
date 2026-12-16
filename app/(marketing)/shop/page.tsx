import type { Metadata } from "next";
import Link from "next/link";
import { PageIntro } from "@/components/marketing/PageIntro";
import { ProductCard } from "@/components/shop/ProductCard";
import { getPublicCategories, getPublicProducts } from "@/lib/data/repositories/public-catalog";

export const metadata: Metadata = {
  title: "Shop",
  description: "Browse everything currently available from the farm.",
};
export const dynamic = "force-dynamic";

export default async function ShopPage() {
  const [products, categories] = await Promise.all([getPublicProducts(), getPublicCategories()]);

  return (
    <>
      <PageIntro
        title="Shop"
        description="Everything currently available, straight from the farm."
        breadcrumbs={[{ label: "Home", href: "/" }, { label: "Shop" }]}
      />

      <section className="py-16">
        <div className="max-w-[1280px] mx-auto px-10 grid lg:grid-cols-[220px_1fr] gap-10">
          <aside className="hidden lg:block">
            <h4 className="text-xs font-bold uppercase tracking-wide mb-4">Categories</h4>
            {categories.length === 0 ? (
              <p className="text-sm text-ink-soft">None yet.</p>
            ) : (
              <ul className="space-y-2.5">
                {categories.map((c) => (
                  <li key={c.slug}>
                    <Link href={`/produce/${c.slug}`} className="text-sm font-semibold text-ink-soft hover:text-green">
                      {c.name} <span className="text-[11px] font-medium">({c.productCount})</span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </aside>

          {products.length === 0 ? (
            <div className="border border-border rounded-md p-10 text-center">
              <p className="font-extrabold">Nothing is listed yet.</p>
              <p className="text-sm text-ink-soft mt-1.5">We&apos;re getting the shop ready. In the meantime, you can <Link href="/contact" className="font-bold text-green">get in touch</Link> and ask what&apos;s available.</p>
            </div>
          ) : (
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-5">
              {products.map((p) => <ProductCard key={p.id} p={p} />)}
            </div>
          )}
        </div>
      </section>
    </>
  );
}
