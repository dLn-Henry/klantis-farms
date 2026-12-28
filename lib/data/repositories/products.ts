import { createClient } from "@/lib/supabase/server";
import { publicMediaUrl } from "@/lib/content/images";
import type { ProductStatus } from "@/lib/products";

export type ProductListItem = {
  id: string; slug: string; sku: string; name: string; price: number; priceOnRequest: boolean; unit: string;
  status: ProductStatus; categoryName: string; photoUrl: string | null; available: number | null;
};

// Dashboard view. Everything runs as the signed-in person, so row-level security
// decides what they see. Availability is derived from inventory, never typed.
export async function listProducts(farmId: string): Promise<ProductListItem[]> {
  const s = createClient();
  const [{ data: rows }, { data: cats }, { data: imgs }, { data: avail }] = await Promise.all([
    s.from("products").select("id, slug, sku, name, price, price_on_request, unit, status, category_id").order("created_at", { ascending: false }),
    s.from("product_categories").select("id, name"),
    s.from("product_images").select("product_id, path, sort_order").order("sort_order"),
    s.rpc("get_products_availability", { p_farm: farmId }),
  ]);
  const cat = new Map((cats ?? []).map((c) => [c.id, c.name]));
  const photo = new Map<string, string>();
  (imgs ?? []).forEach((i) => { if (!photo.has(i.product_id)) photo.set(i.product_id, i.path); });
  const stock = new Map((avail ?? []).map((a) => [a.product_id, a.available]));
  return (rows ?? []).map((p) => ({
    id: p.id, slug: p.slug, sku: p.sku, name: p.name, price: Number(p.price), priceOnRequest: p.price_on_request, unit: p.unit,
    status: p.status as ProductStatus, categoryName: (p.category_id && cat.get(p.category_id)) || "",
    photoUrl: publicMediaUrl(photo.get(p.id)), available: stock.get(p.id) ?? null,
  }));
}

export type ProductSource = { id: string; itemId: string; itemName: string; unit: string; unitsPerProduct: number; canMake: number };
export type ProductPhoto = { id: string; path: string; url: string | null; alt: string; sortOrder: number };
export type ProductDetail = {
  id: string; farmId: string; slug: string; sku: string; name: string; categoryId: string; price: number; priceOnRequest: boolean;
  unit: string; badge: string; description: string; lowStockThreshold: number; deliverySize: string; salePrice: number | null; saleEnds: string; variantOf: string; variantLabel: string; status: ProductStatus; publishedAt: string | null;
  available: number | null; sources: ProductSource[]; photos: ProductPhoto[];
};

export async function getProductDetail(id: string): Promise<ProductDetail | null> {
  const s = createClient();
  const { data: p } = await s.from("products").select("*").eq("id", id).maybeSingle();
  if (!p) return null;
  const [{ data: imgs }, { data: stock }] = await Promise.all([
    s.from("product_images").select("id, path, alt_text, sort_order").eq("product_id", id).order("sort_order"),
    s.rpc("get_product_stock", { p_product: id }),
  ]);
  const st = (stock ?? { available: null, sources: [] }) as { available: number | null; sources: { id: string; item_id: string; item_name: string; unit: string; units_per_product: number; can_make: number }[] };
  return {
    id: p.id, farmId: p.farm_id, slug: p.slug, sku: p.sku, name: p.name, categoryId: p.category_id ?? "", price: Number(p.price),
    priceOnRequest: p.price_on_request, unit: p.unit, badge: p.badge ?? "", description: p.description ?? "",
    lowStockThreshold: p.low_stock_threshold, deliverySize: p.delivery_size, salePrice: p.sale_price, saleEnds: p.sale_ends_at?.slice(0, 16) ?? "", variantOf: p.variant_of ?? "", variantLabel: p.variant_label ?? "", status: p.status as ProductStatus, publishedAt: p.published_at,
    available: st.available ?? null,
    sources: (st.sources ?? []).map((x) => ({ id: x.id, itemId: x.item_id, itemName: x.item_name, unit: x.unit, unitsPerProduct: Number(x.units_per_product), canMake: x.can_make })),
    photos: (imgs ?? []).map((i) => ({ id: i.id, path: i.path, url: publicMediaUrl(i.path), alt: i.alt_text ?? "", sortOrder: i.sort_order })),
  };
}

export async function getProductCategories(): Promise<{ id: string; name: string }[]> {
  const { data } = await createClient().from("product_categories").select("id, name").order("name");
  return data ?? [];
}

// Items a product manager may link, without giving them the inventory module.
export async function getLinkableInventory(farmId: string): Promise<{ id: string; name: string; unit: string; sku: string }[]> {
  const { data } = await createClient().rpc("list_linkable_inventory", { p_farm: farmId });
  return data ?? [];
}

/** Products that can have options: the farm's own, not themselves options. */
export async function getParentChoices(farmId: string, excludeId?: string): Promise<{ id: string; name: string }[]> {
  const { data } = await createClient().from("products").select("id, name").eq("farm_id", farmId).is("variant_of", null).neq("status", "Archived").order("name");
  return (data ?? []).filter((p) => p.id !== excludeId);
}
