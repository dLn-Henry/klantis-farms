// Pure helpers for products (no database access, so they are unit-tested).
// The database enforces every rule too (migration 0028); this only makes the
// screens friendly and keeps wording in one place.

export type ProductStatus = "Active" | "Draft" | "Archived";
export type StockStatus = "In Stock" | "Low Stock" | "Out of Stock";

export const NAME_MIN = 2;
export const NAME_MAX = 120;
export const UNIT_MAX = 40;
export const DESCRIPTION_MAX = 2000;
export const BADGE_MAX = 30;
export const MAX_PHOTOS = 8;

/** "Farm eggs (tray of 30)" -> "farm-eggs-tray-of-30". Same character rule as the database. */
export function slugify(name: string): string {
  const s = name
    .normalize("NFKD").replace(/[\u0300-\u036f]/g, "")
    .toLowerCase().replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "")
    .slice(0, 80).replace(/-+$/g, "");
  return s || "product";
}
export const SLUG_RE = /^[a-z0-9]+(-[a-z0-9]+)*$/;

export type ProductInput = {
  name: string; slug: string; unit: string; price: string; priceOnRequest: boolean;
  lowStockThreshold: string; description: string; badge: string; deliverySize?: string; salePrice?: string; saleEnds?: string; variantOf?: string; variantLabel?: string;
};

export function validateProduct(i: ProductInput): string | null {
  const name = i.name.trim(), unit = i.unit.trim(), slug = i.slug.trim();
  if (name.length < NAME_MIN || name.length > NAME_MAX) return `The product name must be ${NAME_MIN} to ${NAME_MAX} characters.`;
  if (unit.length < 1 || unit.length > UNIT_MAX) return "Say what the product is sold by (for example kg, tray, bunch).";
  if (!SLUG_RE.test(slug) || slug.length > 80) return "The web address can only use lowercase letters, numbers and dashes.";
  if (!i.priceOnRequest) {
    const price = Number(i.price);
    if (i.price.trim() === "" || !Number.isFinite(price) || price < 0) return "Enter a price (0 or more), or choose \"price on request\".";
  }
  const low = Number(i.lowStockThreshold);
  if (!Number.isInteger(low) || low < 0 || low > 100000) return "\"Low stock at\" must be a whole number, 0 or more.";
  if (i.description.trim().length > DESCRIPTION_MAX) return `Keep the description under ${DESCRIPTION_MAX} characters.`;
  if (i.badge.trim().length > BADGE_MAX) return `Keep the badge under ${BADGE_MAX} characters.`;
  return null;
}

export function formatPrice(price: number, onRequest: boolean, unit: string): string {
  if (onRequest) return "Price on request";
  return `GHS ${price.toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} / ${unit}`;
}

export const STOCK_TONE: Record<StockStatus, string> = {
  "In Stock": "bg-[#E8F5E9] text-[#2E7D32]",
  "Low Stock": "bg-[#FFF4E0] text-[#B4801F]",
  "Out of Stock": "bg-[#FDECEA] text-[#C62828]",
};
export function isStockStatus(s: string): s is StockStatus {
  return s === "In Stock" || s === "Low Stock" || s === "Out of Stock";
}

/** The words customers see. The exact stock is only ever shown when it is low. */
export function stockText(status: StockStatus, available: number | null): string {
  if (status === "Out of Stock") return "Out of stock";
  if (status === "Low Stock") return available && available > 0 ? `Low stock: only ${available} left` : "Low stock";
  return "In stock";
}

/** What must be true before a product can go live (mirrors guard_product()). */
export type Checklist = { key: string; label: string; ok: boolean }[];
export function publishChecklist(p: { name: string; unit: string; price: number; priceOnRequest: boolean; sourceCount: number; imageCount: number }): { items: Checklist; canPublish: boolean } {
  const items: Checklist = [
    { key: "name", label: "Has a name and a unit", ok: p.name.trim().length >= NAME_MIN && p.unit.trim().length >= 1 },
    { key: "price", label: "Has a price (or is \"price on request\")", ok: p.price > 0 || p.priceOnRequest },
    { key: "stock", label: "Is linked to inventory, so availability is real", ok: p.sourceCount > 0 },
    { key: "photo", label: "Has at least one photo", ok: p.imageCount > 0 },
  ];
  return { items, canPublish: items.every((i) => i.ok) };
}

export function statusActions(status: ProductStatus): { to: ProductStatus; label: string; tone: "solid" | "outline" }[] {
  if (status === "Draft") return [{ to: "Active", label: "Publish", tone: "solid" }, { to: "Archived", label: "Archive", tone: "outline" }];
  if (status === "Active") return [{ to: "Draft", label: "Unpublish", tone: "outline" }, { to: "Archived", label: "Archive", tone: "outline" }];
  return [{ to: "Draft", label: "Restore to draft", tone: "solid" }];
}

export function parseUnitsPerProduct(raw: string): number | null {
  const n = Number(raw);
  return raw.trim() !== "" && Number.isFinite(n) && n > 0 && n <= 100000 ? n : null;
}

/** "1 tray uses 30 pcs of Eggs" */
export function explainSource(productUnit: string, unitsPerProduct: number, itemUnit: string, itemName: string): string {
  const n = Number.isInteger(unitsPerProduct) ? String(unitsPerProduct) : String(Number(unitsPerProduct.toFixed(4)));
  return `1 ${productUnit} uses ${n} ${itemUnit} of ${itemName}`;
}

export type PublicProduct = {
  id: string; slug: string; name: string; description: string; price: number; priceOnRequest: boolean; unit: string; badge: string;
  categorySlug: string; categoryName: string; stock: StockStatus; available: number | null; images: { url: string; alt: string }[];
};
export type PublicRow = {
  id: string; slug: string; name: string; description: string | null; price: number; price_on_request: boolean; unit: string; badge: string | null;
  category_slug: string | null; category_name: string | null; stock_status: string; available_quantity: number | null; images: { path: string; alt: string | null }[] | null;
};

/** Defensive mapping: an unknown stock word is shown as out of stock (never as available), and photos that can't become a safe URL are dropped. */
export function toPublicProduct(r: PublicRow, urlFor: (path: string) => string | null): PublicProduct {
  return {
    id: r.id, slug: r.slug, name: r.name, description: r.description ?? "", price: Number(r.price), priceOnRequest: r.price_on_request,
    unit: r.unit, badge: r.badge ?? "", categorySlug: r.category_slug ?? "", categoryName: r.category_name ?? "",
    stock: isStockStatus(r.stock_status) ? r.stock_status : "Out of Stock",
    available: typeof r.available_quantity === "number" ? r.available_quantity : null,
    images: (Array.isArray(r.images) ? r.images : []).flatMap((im) => { const url = urlFor(im.path); return url ? [{ url, alt: im.alt ?? r.name }] : []; }),
  };
}
