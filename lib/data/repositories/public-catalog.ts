import { createClient } from "@/lib/supabase/server";
import { publicMediaUrl } from "@/lib/content/images";
import { toPublicProduct, type PublicProduct, type PublicRow } from "@/lib/products";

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
