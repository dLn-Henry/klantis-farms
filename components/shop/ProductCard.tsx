import Link from "next/link";
import { PhotoSlot } from "@/components/ui/PhotoSlot";
import { Stars } from "@/components/shop/Stars";
import { formatMoney, toMinor } from "@/lib/cart";
import type { Listing } from "@/lib/catalog";
import { STOCK_TONE, formatPrice, stockText, type PublicProduct } from "@/lib/products";

// A product on the public site. Everything shown is real: the photo the farm uploaded,
// the price, availability worked out from inventory, and ratings only from real buyers.
export function ProductCard({ p }: { p: PublicProduct & Partial<Listing> }) {
  const img = p.images[0];
  return (
    <div className="prod-card">
      <Link href={`/shop/${p.slug}`} className="block">
        <div className="relative h-[150px] overflow-hidden">
          {p.wasPrice != null ? <span className="prod-badge">-{Math.round((1 - p.price / p.wasPrice) * 100)}%</span> : p.badge && <span className="prod-badge">{p.badge}</span>}
          {img ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={img.url} alt={img.alt} loading="lazy" className="w-full h-full object-cover" />
          ) : (
            <PhotoSlot label="Photo coming soon" />
          )}
        </div>
        <div className="p-4">
          <h3 className="text-[14.5px] font-bold">{p.name}</h3>
          {!!p.reviews && <div className="mt-1"><Stars rating={p.rating ?? 0} count={p.reviews} /></div>}
          <div className="text-base font-extrabold text-green mt-2">
            {p.options ? <>From {formatMoney(toMinor(p.fromPrice ?? p.price))}</> : formatPrice(p.price, p.priceOnRequest, p.unit)}
            {p.wasPrice != null && !p.options && <s className="ml-2 text-xs font-semibold text-ink-soft">{formatMoney(toMinor(p.wasPrice))}</s>}
          </div>
          <span className={`inline-block mt-2.5 text-[11px] font-bold px-2 py-0.5 rounded-sm ${STOCK_TONE[p.stock]}`}>{stockText(p.stock, p.available)}</span>
        </div>
      </Link>
    </div>
  );
}
