import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowRight } from "lucide-react";
import { PageIntro } from "@/components/marketing/PageIntro";
import { PhotoSlot } from "@/components/ui/PhotoSlot";
import { ProductCard } from "@/components/shop/ProductCard";
import { getAllCategoriesWithCounts, getPublicProducts } from "@/lib/data/repositories/public-catalog";
import { getPublishedPosts } from "@/lib/data/repositories/posts";

type Props = { params: Promise<{ category: string }> };

export const dynamic = "force-dynamic";

export async function generateMetadata(props: Props): Promise<Metadata> {
  const params = await props.params;
  const cat = (await getAllCategoriesWithCounts()).find((c) => c.slug === params.category);
  return { title: cat?.name ?? "Produce" };
}

export default async function ProduceCategoryPage(props: Props) {
  const params = await props.params;
  const cat = (await getAllCategoriesWithCounts()).find((c) => c.slug === params.category);
  if (!cat) return notFound();

  const [products, allPosts] = await Promise.all([getPublicProducts(cat.slug), getPublishedPosts()]);
  const posts = allPosts.slice(0, 2);

  return (
    <>
      <PageIntro
        title={cat.name}
        description={cat.description}
        breadcrumbs={[{ label: "Home", href: "/" }, { label: "What We Produce", href: "/produce" }, { label: cat.name }]}
      />

      <section className="py-16">
        <div className="max-w-[900px] mx-auto px-10 grid sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {products.length === 0 && (
            <p className="text-ink-soft text-sm col-span-full">No products listed in this category yet.</p>
          )}
          {products.map((p) => <ProductCard key={p.id} p={p} />)}
        </div>
      </section>

      <section className="bg-surface py-16">
        <div className="max-w-[760px] mx-auto px-10">
          <span className="eyebrow">Related Reading</span>
          <h2 className="text-3xl font-extrabold tracking-tight mb-7">About This Harvest</h2>
          <div className="grid sm:grid-cols-2 gap-6">
            {posts.map((post) => (
              <div key={post.slug}>
                <PhotoSlot label={`Photo — ${post.title.slice(0, 24)}`} className="h-[150px] rounded-md mb-3" />
                <div className="text-xs text-ink-soft font-semibold">{post.date}</div>
                <h3 className="text-[15px] font-bold mt-1"><Link href={`/journal/${post.slug}`}>{post.title}</Link></h3>
                <Link href={`/journal/${post.slug}`} className="link-arrow mt-2.5">Read More <ArrowRight /></Link>
              </div>
            ))}
          </div>
        </div>
      </section>
    </>
  );
}
