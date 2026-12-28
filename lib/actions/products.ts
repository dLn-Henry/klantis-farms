"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getAccess } from "@/lib/auth/access";
import { friendlyDbError } from "@/lib/actions/errors";
import type { Database } from "@/lib/supabase/types";
import { publicMediaUrl } from "@/lib/content/images";
import { sniffMime } from "@/lib/media/sniff";
import { parseUnitsPerProduct, slugify, validateProduct, type ProductInput, type ProductStatus } from "@/lib/products";

type Result = { success: true; id?: string } | { success: false; error: string };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const fail = (error: string): Result => ({ success: false, error });
const text = (f: FormData, k: string) => String(f.get(k) ?? "").trim();

function refreshShop(id?: string) {
  ["/dashboard/products", "/shop", "/produce", "/"].forEach((p) => revalidatePath(p));
  revalidatePath("/shop/[slug]", "page");
  revalidatePath("/produce/[category]", "page");
  if (id) revalidatePath(`/dashboard/products/${id}`);
}

function readInput(f: FormData): ProductInput & { categoryId: string } {
  const name = text(f, "name");
  return {
    name, slug: text(f, "slug") || slugify(name), unit: text(f, "unit"), price: text(f, "price"), priceOnRequest: f.get("priceOnRequest") === "on",
    lowStockThreshold: text(f, "lowStockThreshold") || "5", salePrice: text(f, "salePrice"), saleEnds: text(f, "saleEnds"), variantOf: text(f, "variantOf"), variantLabel: text(f, "variantLabel"), deliverySize: text(f, "deliverySize") || "Small", description: text(f, "description"), badge: text(f, "badge"), categoryId: text(f, "categoryId"),
  };
}

function saleProblem(i: ReturnType<typeof readInput>): string | null {
  if (!i.salePrice && !i.saleEnds) return null;
  if (!i.salePrice || !i.saleEnds) return "A flash sale needs both a sale price and an end date.";
  return Number(i.salePrice) > 0 && Number(i.salePrice) < Number(i.price) ? null : "The sale price must be below the normal price.";
}

function columns(i: ReturnType<typeof readInput>) {
  return {
    name: i.name, unit: i.unit, price: i.priceOnRequest ? 0 : Number(i.price), price_on_request: i.priceOnRequest,
    low_stock_threshold: Number(i.lowStockThreshold), delivery_size: i.deliverySize,
    // A sale needs both a price and an end; Ghana is UTC.
    sale_price: i.salePrice && i.saleEnds ? Number(i.salePrice) : null, sale_ends_at: i.salePrice && i.saleEnds ? `${i.saleEnds}:00Z` : null,
    variant_of: i.variantOf && UUID.test(i.variantOf) ? i.variantOf : null, variant_label: i.variantLabel || null, description: i.description || null, badge: i.badge || null,
    category_id: i.categoryId && UUID.test(i.categoryId) ? i.categoryId : null,
  };
}

// All of these are thin. The database decides who may manage products, what can be
// published (price, linked inventory, a photo), that a published address can't change,
// and that photos stay in the product's own folder.
export async function createProduct(formData: FormData): Promise<Result> {
  const input = readInput(formData);
  const problem = validateProduct(input) ?? saleProblem(input);
  if (problem) return fail(problem);
  const access = await getAccess();
  if (!access.farmId) return fail("No farm is selected.");
  const { data, error } = await createClient().from("products")
    .insert({ farm_id: access.farmId, slug: input.slug, sku: "", ...columns(input) }).select("id").single();
  if (error) return fail(friendlyDbError(error));
  refreshShop();
  return { success: true, id: data.id };
}

export async function updateProduct(id: string, formData: FormData, slugLocked: boolean): Promise<Result> {
  if (!UUID.test(id)) return fail("That product doesn't exist.");
  const input = readInput(formData);
  const problem = validateProduct(input) ?? saleProblem(input);
  if (problem) return fail(problem);
  const patch: Database["public"]["Tables"]["products"]["Update"] = columns(input);
  if (!slugLocked) patch.slug = input.slug;
  const { data, error } = await createClient().from("products").update(patch).eq("id", id).select("id");
  if (error) return fail(friendlyDbError(error));
  if (!data || data.length === 0) return fail("You can't change this product.");
  refreshShop(id);
  return { success: true, id };
}

export async function setProductStatus(id: string, status: ProductStatus): Promise<Result> {
  if (!UUID.test(id) || !["Active", "Draft", "Archived"].includes(status)) return fail("That isn't allowed.");
  const { data, error } = await createClient().from("products").update({ status }).eq("id", id).select("id");
  if (error) return fail(friendlyDbError(error));
  if (!data || data.length === 0) return fail("You can't change this product.");
  refreshShop(id);
  return { success: true };
}

export async function addProductSource(productId: string, inventoryItemId: string, unitsPerProduct: string): Promise<Result> {
  const units = parseUnitsPerProduct(unitsPerProduct);
  if (!UUID.test(productId) || !UUID.test(inventoryItemId)) return fail("Choose an inventory item.");
  if (units === null) return fail("Enter how much of the item one product uses, for example 30 eggs per tray.");
  const { error } = await createClient().from("product_inventory_sources")
    .insert({ product_id: productId, inventory_item_id: inventoryItemId, units_per_product: units });
  if (error) return fail(friendlyDbError(error));
  refreshShop(productId);
  return { success: true };
}

export async function updateProductSource(productId: string, sourceId: string, unitsPerProduct: string): Promise<Result> {
  const units = parseUnitsPerProduct(unitsPerProduct);
  if (!UUID.test(sourceId)) return fail("That link doesn't exist.");
  if (units === null) return fail("Enter how much of the item one product uses.");
  const { data, error } = await createClient().from("product_inventory_sources").update({ units_per_product: units }).eq("id", sourceId).select("id");
  if (error) return fail(friendlyDbError(error));
  if (!data || data.length === 0) return fail("You can't change this link.");
  refreshShop(productId);
  return { success: true };
}

export async function removeProductSource(productId: string, sourceId: string): Promise<Result> {
  if (!UUID.test(sourceId)) return fail("That link doesn't exist.");
  const { data, error } = await createClient().from("product_inventory_sources").delete().eq("id", sourceId).select("id");
  if (error) return fail(friendlyDbError(error));
  if (!data || data.length === 0) return fail("You can't change this link.");
  refreshShop(productId);
  return { success: true };
}

// The browser has already uploaded the file into <farm>/products/<product>/. We look at
// the real bytes (never the claimed type) before recording it; a bad file is deleted.
export async function registerProductImage(input: { productId: string; path: string; fileName: string; altText: string }): Promise<Result> {
  if (!UUID.test(input.productId) || input.path.includes("..")) return fail("That file isn't valid.");
  const supabase = createClient();
  const reject = async (error: string): Promise<Result> => { await supabase.storage.from("site-media").remove([input.path]); return fail(error); };

  const url = publicMediaUrl(input.path);
  if (!url) return fail("Storage isn't configured.");
  let head: Uint8Array;
  try {
    const res = await fetch(url, { headers: { Range: "bytes=0-15" }, cache: "no-store" });
    if (!res.ok) return reject("The upload didn't complete. Please try again.");
    head = new Uint8Array(await res.arrayBuffer()).slice(0, 16);
  } catch { return reject("The upload didn't complete. Please try again."); }
  const real = sniffMime(head);
  if (!real || !["image/jpeg", "image/png", "image/webp"].includes(real)) return reject("That file isn't a JPG, PNG or WebP photo.");

  const { error } = await supabase.rpc("add_product_image", {
    p_product: input.productId, p_path: input.path, p_file_name: input.fileName, p_alt: input.altText,
  });
  if (error) return reject(friendlyDbError(error));
  refreshShop(input.productId);
  return { success: true };
}

export async function removeProductImage(productId: string, imageId: string): Promise<Result> {
  if (!UUID.test(imageId)) return fail("That photo doesn't exist.");
  const supabase = createClient();
  const { data: path, error } = await supabase.rpc("remove_product_image", { p_image: imageId });
  if (error) return fail(friendlyDbError(error));
  if (path) await supabase.storage.from("site-media").remove([path]);   // best effort; the record is already gone
  refreshShop(productId);
  return { success: true };
}

export async function makePrimaryProductImage(productId: string, imageId: string): Promise<Result> {
  if (!UUID.test(imageId)) return fail("That photo doesn't exist.");
  const { error } = await createClient().rpc("set_primary_product_image", { p_image: imageId });
  if (error) return fail(friendlyDbError(error));
  refreshShop(productId);
  return { success: true };
}
