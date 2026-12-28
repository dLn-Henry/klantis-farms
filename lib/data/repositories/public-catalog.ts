import { createClient } from "@/lib/supabase/server";
import { publicMediaUrl } from "@/lib/content/images";
import { toPublicProduct, type PublicProduct, type PublicRow } from "@/lib/products";
import type { Listing } from "@/lib/catalog";

// The public shop reads ONLY through get_public_products() / get_public_categories()
// (migration 0028): a fixed list of safe columns, Active products of active farms,
// and a stock STATUS instead of inventory numbers. It never touches the tables.
// If the lookup fails the pages show "nothing here yet", never invented products.

export async function getPublicProducts(categorySlug?: string): Promise<PublicProduct[]> {
  const { data, error } = await createClient().rpc("get_public_products", { p_category: categorySlug ?? null, p_slug: null });
  if (error || !data) return [];
  return (data as PublicRow[]).map((r) => toPublicProduct(r, publicMediaUrl));
}

export async function getPublicProduct(slug: string): Promise<PublicProduct | null> {
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug)) return null;
  const { data, error } = await createClient().rpc("get_public_products", { p_category: null, p_slug: slug });
  if (error || !data || data.length === 0) return null;
  return toPublicProduct((data as PublicRow[])[0], publicMediaUrl);
}

export type PublicCategory = { slug: string; name: string; description: string; productCount: number };

// Only categories that really have something for sale, with the real count.
export async function getPublicCategories(): Promise<PublicCategory[]> {
  const { data, error } = await createClient().rpc("get_public_categories");
  if (error || !data) return [];
  return data.map((c) => ({ slug: c.slug, name: c.name, description: c.description ?? "", productCount: c.product_count }));
}

// The full list of categories (for the "what we produce" pages), with the real counts.
export async function getAllCategoriesWithCounts(): Promise<PublicCategory[]> {
  const supabase = createClient();
  const [{ data: all }, live] = await Promise.all([
    supabase.from("product_categories").select("slug, name, description").order("name"),
    getPublicCategories(),
  ]);
  const counts = new Map(live.map((c) => [c.slug, c.productCount]));
  return (all ?? []).map((c) => ({ slug: c.slug, name: c.name, description: c.description ?? "", productCount: counts.get(c.slug) ?? 0 }));
}

/** Products with their sale price, rating and option information. */
export async function getListings(): Promise<Listing[]> {
  const db = createClient();
  const [products, variants, deals, ratings] = await Promise.all([
    getPublicProducts(), db.rpc("get_public_variants"), db.rpc("get_public_deals"), db.rpc("get_rating_summaries"),
  ]);
  type V = { product_id: string; parent_id: string; label: string };
  type D = { product_id: string; regular_price: number; ends_at: string };
  type R = { product_id: string; average: number; reviews: number };
  const byId = <T extends { product_id: string }>(rows: unknown) => new Map(((rows ?? []) as T[]).map((r) => [r.product_id, r]));
  const v = byId<V>(variants.data), d = byId<D>(deals.data), r = byId<R>(ratings.data);
  return products.map((p) => ({
    ...p,
    wasPrice: d.has(p.id) ? Number(d.get(p.id)!.regular_price) : null, saleEnds: d.get(p.id)?.ends_at ?? null,
    rating: r.has(p.id) ? Number(r.get(p.id)!.average) : null, reviews: r.get(p.id)?.reviews ?? 0,
    parentId: v.get(p.id)?.parent_id ?? null, variantLabel: v.get(p.id)?.label ?? null,
    fromPrice: p.price, options: 0,
  }));
}

export type Review = { reviewer_name: string; rating: number; title: string; body: string; farm_reply: string | null; created_at: string };
export async function getReviews(productId: string): Promise<Review[]> {
  const { data } = await createClient().rpc("get_product_reviews", { p_product: productId });
  return (data ?? []) as Review[];
}
