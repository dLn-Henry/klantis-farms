import Link from "next/link";
import { PhotoSlot } from "@/components/ui/PhotoSlot";
import { STOCK_TONE, formatPrice, stockText, type PublicProduct } from "@/lib/products";

// A product on the public site. Everything shown is real: the photo the farm uploaded,
// the price, and availability worked out from inventory. There is no fake rating and
// no "Add to cart" until checkout really exists.
export function ProductCard({ p }: { p: PublicProduct }) {
  const img = p.images[0];
  return (
    <div className="prod-card">
      <Link href={`/shop/${p.slug}`} className="block">
        <div className="relative h-[150px] overflow-hidden">
          {p.badge && <span className="prod-badge">{p.badge}</span>}
          {img ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={img.url} alt={img.alt} loading="lazy" className="w-full h-full object-cover" />
          ) : (
            <PhotoSlot label="Photo coming soon" />
          )}
        </div>
        <div className="p-4">
          <h3 className="text-[14.5px] font-bold">{p.name}</h3>
          <div className="text-base font-extrabold text-green mt-2">{formatPrice(p.price, p.priceOnRequest, p.unit)}</div>
          <span className={`inline-block mt-2.5 text-[11px] font-bold px-2 py-0.5 rounded-sm ${STOCK_TONE[p.stock]}`}>{stockText(p.stock, p.available)}</span>
        </div>
      </Link>
    </div>
  );
}
