// Run: npx tsx tests/products.test.mts
import fs from "node:fs";
import path from "node:path";
const p = await import("../lib/products");
const root = path.resolve(import.meta.dirname, "..");
let fails = 0;
const t = (name: string, ok: boolean, extra = "") => { console.log(ok ? "PASS" : "FAIL", name, ok ? "" : extra); if (!ok) fails++; };

// slugify
t("simple", p.slugify("Fresh Eggs") === "fresh-eggs");
t("punctuation and brackets", p.slugify("Farm eggs (tray of 30)") === "farm-eggs-tray-of-30");
t("ampersand", p.slugify("Salt & Pepper") === "salt-and-pepper");
t("accents are removed", p.slugify("Crème fraîche") === "creme-fraiche");
t("edges trimmed", p.slugify("  --Hello--  ") === "hello");
t("empty falls back", p.slugify("!!!") === "product" && p.slugify("") === "product");
t("long names are cut to 80 without a trailing dash", (() => { const s = p.slugify("a ".repeat(100)); return s.length <= 80 && !s.endsWith("-"); })());
t("every slug passes the database rule", ["Fresh Eggs", "Farm eggs (tray of 30)", "Crème", "!!!", "100% Organic Tomatoes", "Ghana's Best"].every((n) => p.SLUG_RE.test(p.slugify(n))));
t("slug rule rejects bad ones", !p.SLUG_RE.test("Bad Slug") && !p.SLUG_RE.test("-x") && !p.SLUG_RE.test("x-") && !p.SLUG_RE.test("a--b"));

// validation
const ok = { name: "Fresh eggs", slug: "fresh-eggs", unit: "tray", price: "45", priceOnRequest: false, lowStockThreshold: "5", description: "", badge: "" };
t("a good product", p.validateProduct(ok) === null);
t("name too short", p.validateProduct({ ...ok, name: "x" }) !== null);
t("name too long", p.validateProduct({ ...ok, name: "x".repeat(121) }) !== null);
t("unit required", p.validateProduct({ ...ok, unit: "  " }) !== null);
t("bad slug", p.validateProduct({ ...ok, slug: "Bad Slug" }) !== null);
t("price required unless on request", p.validateProduct({ ...ok, price: "" }) !== null);
t("negative price", p.validateProduct({ ...ok, price: "-1" }) !== null);
t("not a number", p.validateProduct({ ...ok, price: "abc" }) !== null);
t("price on request needs no price", p.validateProduct({ ...ok, price: "", priceOnRequest: true }) === null);
t("zero price is allowed as a draft value", p.validateProduct({ ...ok, price: "0" }) === null);
t("low stock must be a whole number", p.validateProduct({ ...ok, lowStockThreshold: "2.5" }) !== null && p.validateProduct({ ...ok, lowStockThreshold: "-1" }) !== null);
t("long description refused", p.validateProduct({ ...ok, description: "x".repeat(2001) }) !== null);
t("long badge refused", p.validateProduct({ ...ok, badge: "x".repeat(31) }) !== null);

// presentation
t("price text", p.formatPrice(45, false, "tray") === "GHS 45.00 / tray");
t("price groups thousands", p.formatPrice(1500, false, "head") === "GHS 1,500.00 / head");
t("on request", p.formatPrice(0, true, "head") === "Price on request");
t("stock words", p.stockText("In Stock", null) === "In stock" && p.stockText("Out of Stock", null) === "Out of stock");
t("exact count only when low", p.stockText("Low Stock", 3) === "Low stock: only 3 left" && p.stockText("Low Stock", null) === "Low stock");
t("every stock status has a tone", (["In Stock", "Low Stock", "Out of Stock"] as const).every((s) => !!p.STOCK_TONE[s]));
t("explain a source", p.explainSource("tray", 30, "pcs", "Eggs") === "1 tray uses 30 pcs of Eggs");
t("explain a fraction", p.explainSource("kg", 0.5, "kg", "Tomatoes") === "1 kg uses 0.5 kg of Tomatoes");
t("units per product parsing", p.parseUnitsPerProduct("30") === 30 && p.parseUnitsPerProduct("0.5") === 0.5 && p.parseUnitsPerProduct("0") === null && p.parseUnitsPerProduct("-2") === null && p.parseUnitsPerProduct("") === null && p.parseUnitsPerProduct("x") === null && p.parseUnitsPerProduct("100001") === null);

// publish checklist mirrors the database
const full = { name: "Eggs", unit: "tray", price: 45, priceOnRequest: false, sourceCount: 1, imageCount: 1 };
t("complete product can publish", p.publishChecklist(full).canPublish);
t("no price blocks", !p.publishChecklist({ ...full, price: 0 }).canPublish);
t("price on request is enough", p.publishChecklist({ ...full, price: 0, priceOnRequest: true }).canPublish);
t("no inventory blocks", !p.publishChecklist({ ...full, sourceCount: 0 }).canPublish);
t("no photo blocks", !p.publishChecklist({ ...full, imageCount: 0 }).canPublish);
t("checklist names what is missing", p.publishChecklist({ ...full, imageCount: 0 }).items.filter((i) => !i.ok).map((i) => i.key).join() === "photo");
t("status actions", p.statusActions("Draft")[0].to === "Active" && p.statusActions("Active")[0].to === "Draft" && p.statusActions("Archived").length === 1 && p.statusActions("Archived")[0].to === "Draft");
t("archived cannot be published directly", !p.statusActions("Archived").some((a) => a.to === "Active"));

// public mapping
const row = { id: "1", slug: "x", name: "Eggs", description: null, price: 45, price_on_request: false, unit: "tray", badge: null, category_slug: null, category_name: null, stock_status: "In Stock", available_quantity: null, images: [{ path: "f/products/p/a.jpg", alt: null }, { path: "bad", alt: "x" }] };
const urlFor = (s: string) => (s.includes("/") ? `https://cdn/${s}` : null);
const m = p.toPublicProduct(row, urlFor);
t("maps a row", m.name === "Eggs" && m.stock === "In Stock" && m.available === null && m.description === "");
t("photos without a safe URL are dropped", m.images.length === 1 && m.images[0].alt === "Eggs");
t("unknown stock word is never shown as available", p.toPublicProduct({ ...row, stock_status: "Plenty!" }, urlFor).stock === "Out of Stock");
t("null images tolerated", p.toPublicProduct({ ...row, images: null }, urlFor).images.length === 0);
t("string numerics coerced", p.toPublicProduct({ ...row, price: "12.5" as unknown as number }, urlFor).price === 12.5);

// agrees with the SQL
const sql = fs.readFileSync(path.join(root, "supabase/migrations/0028_products_inventory.sql"), "utf8");
t("name limits match", sql.includes("not between 2 and 120") && p.NAME_MIN === 2 && p.NAME_MAX === 120);
t("unit limit matches", sql.includes("not between 1 and 40") && p.UNIT_MAX === 40);
t("description limit matches", sql.includes("<= 2000") && p.DESCRIPTION_MAX === 2000);
t("badge limit matches", sql.includes("<= 30") && p.BADGE_MAX === 30);
t("photo cap matches", sql.includes(">= 8") && p.MAX_PHOTOS === 8);
t("slug rule matches", sql.includes("'^[a-z0-9]+(-[a-z0-9]+)*$'"));
t("status values match", sql.includes("('Active', 'Draft', 'Archived')"));
t("no public policy on products remains", sql.includes('drop policy "Anyone can view active products" on products'));
t("the public function never selects the SKU or the inventory link", (() => { const b = sql.slice(sql.indexOf("create or replace function get_public_products"), sql.indexOf("create or replace function get_public_categories")); const list = b.slice(b.indexOf("select p.id, p.slug"), b.indexOf("from products p")); return list.length > 50 && !/p\.sku|inventory_item_id|farm_id/.test(list); })());

// the app never lets the public pages reach the raw tables
for (const f of ["lib/data/repositories/public-catalog.ts"]) {
  if (fs.existsSync(path.join(root, f))) { const src = fs.readFileSync(path.join(root, f), "utf8"); t(`${f} reads only through the catalogue functions`, !/\.from\("products"\)|\.from\("inventory_items"\)/.test(src)); }
}
// no mock data, fake ratings or dead buttons on the public pages
const walk = (dir: string): string[] => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)]);
const pub = [...walk(path.join(root, "app/(marketing)")), ...walk(path.join(root, "components/shop")), path.join(root, "components/layout/SiteHeader.tsx")].filter((f) => /\.tsx?$/.test(f));
t("public pages found", pub.length > 5);
for (const f of pub) {
  const src = fs.readFileSync(f, "utf8"); const rel = path.relative(root, f);
  if (/mock\/(products|categories)/.test(src)) t(`${rel} imports mock products/categories`, false);
  if (/prod-cart|Add to Cart/.test(src)) t(`${rel} has an Add to Cart button before checkout exists`, false);
  if (/rating=\{\s*[0-9]|\brating:\s*[0-9]+\.[0-9]|[0-9]\.[0-9]\s*\/\s*5/.test(src)) t(`${rel} has a hard-coded rating`, false);
}
t("no public page imports mock products or categories", !pub.some((f) => /mock\/(products|categories)/.test(fs.readFileSync(f, "utf8"))));
t("no Add to Cart before checkout exists", !pub.some((f) => /prod-cart|Add to Cart/.test(fs.readFileSync(f, "utf8"))));
// ratings are allowed now, but only real ones: from buyers who received the product
const reviewSql = fs.readFileSync(path.join(root, "supabase/migrations/0032_marketplace.sql"), "utf8");
t("a review needs a delivered order", /function can_review[\s\S]{0,400}o\.status = 'Delivered'/.test(reviewSql) && /if not can_review\(p_product\)/.test(reviewSql));
t("clients cannot write reviews directly", reviewSql.includes("revoke all on product_reviews from anon, authenticated"));
t("shop ratings come from the database summary", fs.readFileSync(path.join(root, "lib/data/repositories/public-catalog.ts"), "utf8").includes('rpc("get_rating_summaries")'));
t("the mock product and category data is gone", !fs.existsSync(path.join(root, "lib/data/mock/products.ts")) && !fs.existsSync(path.join(root, "lib/data/mock/categories.ts")));
const jsonLd = fs.readFileSync(path.join(root, "app/(marketing)/shop/[slug]/page.tsx"), "utf8");
t("structured data escapes < so product text can't close the script tag", jsonLd.includes("/</g") && jsonLd.includes("u003c"));
{
  const { parseFilters, searchCatalog } = await import("../lib/catalog");
  const p = (id: string, o: Record<string, unknown> = {}) => ({ id, slug: id, name: id, description: "", price: 10, priceOnRequest: false, unit: "kg", badge: "", categorySlug: "veg", categoryName: "Vegetables", stock: "In Stock" as const, available: null, images: [], wasPrice: null, saleEnds: null, rating: null, reviews: 0, parentId: null, variantLabel: null, fromPrice: 10, options: 0, ...o });
  const all = [p("tomato"), p("tomato-big", { parentId: "tomato", price: 4, variantLabel: "crate" }), p("egg", { price: 30, categorySlug: "eggs", stock: "Out of Stock", rating: 5 }), p("goat", { priceOnRequest: true, price: 0 })];
  const run = (q: Record<string, string>) => searchCatalog(all, parseFilters(q)).items.map((x) => x.id).join();
  t("options are folded into their product", run({}) === "tomato,egg,goat");
  t("search finds an option name", run({ q: "crate" }) === "tomato");
  t("the card shows the cheapest option", searchCatalog(all, parseFilters({})).items[0].fromPrice === 4);
  t("price, category and stock filters work", run({ max: "5" }) === "tomato" && run({ category: "eggs" }) === "egg" && !run({ stock: "1" }).includes("egg"));
  t("sorting by price puts price-on-request last", run({ sort: "price_asc" }) === "tomato,egg,goat" && run({ sort: "price_desc" }) === "egg,tomato,goat");
  t("rating filter and bad input", run({ rating: "4" }) === "egg" && parseFilters({ page: "-3", sort: "x", min: "abc" }).page === 1 && parseFilters({ sort: "x" }).sort === "newest");
}
process.exit(fails ? 1 : 0);
