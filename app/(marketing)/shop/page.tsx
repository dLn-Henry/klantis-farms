import type { Metadata } from "next";
import Link from "next/link";
import { PageIntro } from "@/components/marketing/PageIntro";
import { ProductCard } from "@/components/shop/ProductCard";
import { SORTS, parseFilters, searchCatalog } from "@/lib/catalog";
import { getPublicCategories, getListings } from "@/lib/data/repositories/public-catalog";

export const metadata: Metadata = {
  title: "Shop",
  description: "Browse everything currently available from the farm.",
};
export const dynamic = "force-dynamic";

type Params = Record<string, string | string[] | undefined>;

const field = "w-full border border-border rounded-md px-3 py-2 text-sm bg-white focus:outline-none focus:border-green";

export default async function ShopPage(props: { searchParams: Promise<Params> }) {
  const searchParams = await props.searchParams;
  const [all, categories] = await Promise.all([getListings(), getPublicCategories()]);
  const f = parseFilters(searchParams);
  const result = searchCatalog(all, f);
  const filtered = !!(f.q || f.category || f.min !== null || f.max !== null || f.inStock || f.deals || f.rating);
  const pageHref = (page: number) => {
    const q = new URLSearchParams();
    for (const [k, v] of Object.entries(searchParams)) if (typeof v === "string" && k !== "page" && v) q.set(k, v);
    if (page > 1) q.set("page", String(page));
    return `/shop${q.size ? `?${q}` : ""}`;
  };

  return (
    <>
      <PageIntro title="Shop" description="Everything currently available, straight from the farm." breadcrumbs={[{ label: "Home", href: "/" }, { label: "Shop" }]} />
      <section className="py-12">
        <form method="get" action="/shop" className="max-w-[1280px] mx-auto px-6 lg:px-10 grid lg:grid-cols-[230px_1fr] gap-8 items-start">
          <aside className="space-y-4 border border-border rounded-md p-4 bg-surface">
            <div><label htmlFor="category" className="text-xs font-bold block mb-1">Category</label>
              <select id="category" name="category" defaultValue={f.category} className={field}>
                <option value="">All categories</option>
                {categories.map((c) => <option key={c.slug} value={c.slug}>{c.name} ({c.productCount})</option>)}
              </select></div>
            <fieldset><legend className="text-xs font-bold mb-1">Price (GHS)</legend>
              <div className="flex gap-2">
                <input name="min" inputMode="decimal" aria-label="Lowest price" placeholder="Min" defaultValue={f.min ?? ""} className={field} />
                <input name="max" inputMode="decimal" aria-label="Highest price" placeholder="Max" defaultValue={f.max ?? ""} className={field} />
              </div></fieldset>
            <div><label htmlFor="rating" className="text-xs font-bold block mb-1">Customer rating</label>
              <select id="rating" name="rating" defaultValue={f.rating || ""} className={field}>
                <option value="">Any</option>{[4, 3, 2, 1].map((n) => <option key={n} value={n}>{n} stars and up</option>)}
              </select></div>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="stock" value="1" defaultChecked={f.inStock} /> In stock only</label>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="deals" value="1" defaultChecked={f.deals} /> On sale</label>
            <button className="btn-solid w-full justify-center">Apply</button>
            {filtered && <Link href="/shop" className="block text-center text-xs font-bold text-green">Clear all</Link>}
          </aside>

          <div>
            <div className="flex flex-wrap gap-2 mb-4">
              <input type="search" name="q" defaultValue={f.q} placeholder="Search products" aria-label="Search products" className={`${field} flex-1 min-w-[200px]`} />
              <select name="sort" aria-label="Sort by" defaultValue={f.sort} className="border border-border rounded-md px-3 py-2 text-sm bg-white">
                {SORTS.map(([k, t]) => <option key={k} value={k}>{t}</option>)}
              </select>
              <button className="btn-outline">Search</button>
            </div>
            <p className="text-xs text-ink-soft mb-4">{result.total} {result.total === 1 ? "product" : "products"}</p>
            {result.total === 0 ? (
              <div className="border border-border rounded-md p-10 text-center">
                <p className="font-extrabold">{filtered ? "Nothing matches that." : "Nothing is listed yet."}</p>
                <p className="text-sm text-ink-soft mt-1.5">{filtered ? <Link href="/shop" className="font-bold text-green">See everything</Link> : <>You can <Link href="/contact" className="font-bold text-green">get in touch</Link> and ask what&apos;s available.</>}</p>
              </div>
            ) : (
              <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-5">{result.items.map((p) => <ProductCard key={p.id} p={p} />)}</div>
            )}
            {result.pages > 1 && (
              <nav aria-label="Pages" className="flex justify-center gap-2 mt-8">
                {Array.from({ length: result.pages }, (_, i) => i + 1).map((n) => (
                  <Link key={n} href={pageHref(n)} aria-current={n === result.page ? "page" : undefined} className={n === result.page ? "btn-solid" : "btn-outline"}>{n}</Link>
                ))}
              </nav>
            )}
          </div>
        </form>
      </section>
    </>
  );
}
