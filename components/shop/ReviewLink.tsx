import Link from "next/link";
import { getPublicProducts } from "@/lib/data/repositories/public-catalog";

/** Links to the review form on the product's page, if it is still on sale. */
export async function ReviewLink({ productId, name }: { productId: string; name: string }) {
  const p = (await getPublicProducts()).find((x) => x.id === productId);
  return p ? <Link href={`/shop/${p.slug}#reviews`} className="font-bold text-green underline mr-3">{name}</Link> : null;
}
