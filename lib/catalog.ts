// Shop search, filtering and sorting. Pure, so it is unit-tested; prices come from the database.
import type { PublicProduct } from "@/lib/products";

export type Listing = PublicProduct & {
  wasPrice: number | null; saleEnds: string | null; rating: number | null; reviews: number;
  /** Set on an option of another product. */
  parentId: string | null; variantLabel: string | null;
  /** Cheapest price across this product and its options. */
  fromPrice: number; options: number;
};

export type Filters = { q: string; category: string; min: number | null; max: number | null; inStock: boolean; deals: boolean; rating: number; sort: string; page: number };
export const SORTS = [["newest", "Featured"], ["price_asc", "Price: low to high"], ["price_desc", "Price: high to low"], ["rating", "Top rated"], ["name", "Name"]] as const;
export const PAGE_SIZE = 12;

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";
const amount = (v: string) => { const n = Number(v); return v.trim() !== "" && Number.isFinite(n) && n >= 0 ? n : null; };

export function parseFilters(p: Record<string, string | string[] | undefined>): Filters {
  const sort = one(p.sort), rating = Number(one(p.rating)), page = Math.floor(Number(one(p.page)));
  return {
    q: one(p.q).trim().slice(0, 80), category: one(p.category), min: amount(one(p.min)), max: amount(one(p.max)),
    inStock: one(p.stock) === "1", deals: one(p.deals) === "1", rating: rating >= 1 && rating <= 4 ? Math.floor(rating) : 0,
    sort: SORTS.some(([k]) => k === sort) ? sort : "newest", page: page >= 1 ? page : 1,
  };
}

/** One card per product: options are folded into their main product. */
export function searchCatalog(all: Listing[], f: Filters) {
  const options = new Map<string, Listing[]>();
  for (const p of all) if (p.parentId) options.set(p.parentId, [...(options.get(p.parentId) ?? []), p]);
  const words = f.q.toLowerCase().split(/\s+/).filter(Boolean);
  const cards = all.filter((p) => !p.parentId).map((p) => {
    const family = [p, ...(options.get(p.id) ?? [])];
    const priced = family.filter((x) => !x.priceOnRequest);
    return { card: { ...p, options: family.length - 1, fromPrice: priced.length ? Math.min(...priced.map((x) => x.price)) : p.price }, family, priced };
  }).filter(({ card, family, priced }) => {
    const text = family.map((x) => `${x.name} ${x.variantLabel ?? ""} ${x.description} ${x.categoryName}`).join(" ").toLowerCase();
    return words.every((w) => text.includes(w))
      && (!f.category || card.categorySlug === f.category)
      && ((f.min === null && f.max === null) || priced.some((x) => (f.min === null || x.price >= f.min) && (f.max === null || x.price <= f.max)))
      && (!f.inStock || family.some((x) => x.stock !== "Out of Stock"))
      && (!f.deals || family.some((x) => x.wasPrice !== null))
      && (!f.rating || (card.rating ?? 0) >= f.rating);
  }).map((x) => x.card);

  const price = (p: Listing) => (p.priceOnRequest ? Infinity : p.fromPrice);
  if (f.sort === "price_asc") cards.sort((a, b) => price(a) - price(b));
  if (f.sort === "price_desc") cards.sort((a, b) => (b.priceOnRequest ? -1 : b.fromPrice) - (a.priceOnRequest ? -1 : a.fromPrice));
  if (f.sort === "rating") cards.sort((a, b) => (b.rating ?? 0) - (a.rating ?? 0) || b.reviews - a.reviews);
  if (f.sort === "name") cards.sort((a, b) => a.name.localeCompare(b.name));

  const pages = Math.max(1, Math.ceil(cards.length / PAGE_SIZE));
  const page = Math.min(f.page, pages);
  return { items: cards.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE), total: cards.length, page, pages };
}
