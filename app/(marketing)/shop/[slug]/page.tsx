import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { MessageCircle } from "lucide-react";
import { PageIntro } from "@/components/marketing/PageIntro";
import { PhotoSlot } from "@/components/ui/PhotoSlot";
import { getPublicProduct } from "@/lib/data/repositories/public-catalog";
import { DeliveryEstimator } from "@/components/shop/DeliveryEstimator";
import { AddToCartButton } from "@/components/shop/AddToCartButton";
import { isCheckoutReady } from "@/lib/paystack";
import { STOCK_TONE, formatPrice, stockText } from "@/lib/products";

type Props = { params: { slug: string } };
export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const p = await getPublicProduct(params.slug);
  if (!p) return { title: "Product not found" };
  return {
    title: p.name,
    description: p.description ? p.description.slice(0, 160) : `${p.name}, fresh from the farm.`,
    openGraph: p.images[0] ? { images: [p.images[0].url] } : undefined,
  };
}

export default async function ProductPage({ params }: Props) {
  const p = await getPublicProduct(params.slug);
  if (!p) return notFound();
  const [main, ...rest] = p.images;

  // Structured data for search engines. JSON is escaped so product text can never close the script tag.
  const jsonLd = JSON.stringify({
    "@context": "https://schema.org", "@type": "Product", name: p.name,
    ...(p.description ? { description: p.description } : {}),
    ...(p.images.length ? { image: p.images.map((i) => i.url) } : {}),
    ...(!p.priceOnRequest ? { offers: { "@type": "Offer", priceCurrency: "GHS", price: p.price.toFixed(2), availability: p.stock === "Out of Stock" ? "https://schema.org/OutOfStock" : "https://schema.org/InStock" } } : {}),
  }).replace(/</g, "\\u003c");

  return (
    <>
      <PageIntro
        title={p.name}
        description={p.categoryName ? `${p.categoryName}` : "From the farm"}
        breadcrumbs={[{ label: "Home", href: "/" }, { label: "Shop", href: "/shop" }, { label: p.name }]}
      />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd }} />

      <section className="py-16">
        <div className="max-w-[1100px] mx-auto px-10 grid md:grid-cols-2 gap-12">
          <div>
            {main ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={main.url} alt={main.alt} className="w-full aspect-[4/3] object-cover rounded-md border border-border" />
            ) : (
              <PhotoSlot label="Photo coming soon" className="aspect-[4/3] rounded-md" />
            )}
            {rest.length > 0 && (
              <ul className="grid grid-cols-4 gap-3 mt-3">
                {rest.map((im) => (
                  <li key={im.url}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={im.url} alt={im.alt} loading="lazy" className="w-full aspect-square object-cover rounded-sm border border-border" />
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div>
            {p.badge && <span className="inline-block text-[11px] font-bold px-2 py-0.5 rounded-sm bg-mist text-green mb-3">{p.badge}</span>}
            <h2 className="text-2xl font-extrabold tracking-tight">{p.name}</h2>
            <p className="text-2xl font-extrabold text-green mt-3">{formatPrice(p.price, p.priceOnRequest, p.unit)}</p>
            <span className={`inline-block mt-3 text-xs font-bold px-2.5 py-1 rounded-sm ${STOCK_TONE[p.stock]}`}>{stockText(p.stock, p.available)}</span>

            {p.description && <p className="text-[15px] leading-relaxed text-ink-soft mt-6 whitespace-pre-wrap">{p.description}</p>}

            {isCheckoutReady() && !p.priceOnRequest ? (
              p.stock !== "Out of Stock" && <AddToCartButton productId={p.id} unit={p.unit} />
            ) : (
              <div className="mt-8 border border-border rounded-md p-5 bg-surface">
                <p className="text-sm font-extrabold flex items-center gap-2"><MessageCircle size={16} className="stroke-green" /> {p.priceOnRequest ? "Ask us for a price" : "Online ordering is opening soon"}</p>
                <p className="text-sm text-ink-soft mt-1.5">Tell us what you&apos;d like and we&apos;ll confirm availability and arrange pickup or delivery.</p>
                <Link href="/contact" className="btn-solid mt-4 inline-flex">Ask about this product</Link>
              </div>
            )}

            {!p.priceOnRequest && <DeliveryEstimator productId={p.id} />}

            <p className="mt-6 text-sm"><Link href="/shop" className="font-bold text-green">← Back to the shop</Link></p>
          </div>
        </div>
      </section>
    </>
  );
}
