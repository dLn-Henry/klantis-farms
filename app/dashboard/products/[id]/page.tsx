import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { DashboardTopbar } from "@/components/layout/DashboardTopbar";
import { ProductForm } from "@/components/products/ProductForm";
import { ProductSources } from "@/components/products/ProductSources";
import { ProductPhotos } from "@/components/products/ProductPhotos";
import { ProductStatusPanel } from "@/components/products/ProductStatusPanel";
import { getAccess, can } from "@/lib/auth/access";
import { getLinkableInventory, getParentChoices, getProductCategories, getProductDetail } from "@/lib/data/repositories/products";

export const metadata: Metadata = { title: "Product" };
export const dynamic = "force-dynamic";

export default async function ProductPage(props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  const access = await getAccess();
  if (!can(access, "products.view")) redirect("/dashboard");
  const product = await getProductDetail(params.id);
  if (!product) notFound();
  const editable = can(access, "products.edit");
  const [categories, linkable, parents] = await Promise.all([getProductCategories(), editable ? getLinkableInventory(product.farmId) : Promise.resolve([]), getParentChoices(product.farmId, product.id)]);

  return (
    <>
      <DashboardTopbar title="Products" />
      <div className="p-6 lg:p-8 max-w-[860px] space-y-6">
        <div>
          <Link href="/dashboard/products" className="inline-flex items-center gap-1.5 text-sm font-bold text-green mb-4"><ArrowLeft size={14} /> Back to products</Link>
          <h2 className="text-xl font-extrabold">{product.name}</h2>
          <p className="text-xs text-ink-soft mt-1">{product.sku}{product.available !== null && ` · ${product.available} ${product.unit}${product.available === 1 ? "" : "s"} available to sell right now`}</p>
        </div>

        <ProductStatusPanel
          id={product.id} slug={product.slug} status={product.status} editable={editable}
          facts={{ name: product.name, unit: product.unit, price: product.price, priceOnRequest: product.priceOnRequest, sourceCount: product.sources.length, imageCount: product.photos.length }}
        />
        <ProductPhotos productId={product.id} farmId={product.farmId} photos={product.photos} editable={editable} />
        <ProductSources productId={product.id} productUnit={product.unit} sources={product.sources} options={linkable} editable={editable} />
        <ProductForm
          mode="edit" parents={parents} id={product.id} categories={categories} editable={editable} slugLocked={!!product.publishedAt}
          initial={{ name: product.name, slug: product.slug, categoryId: product.categoryId, price: product.price, priceOnRequest: product.priceOnRequest, unit: product.unit, badge: product.badge, description: product.description, lowStockThreshold: product.lowStockThreshold, deliverySize: product.deliverySize, salePrice: product.salePrice, saleEnds: product.saleEnds, variantOf: product.variantOf, variantLabel: product.variantLabel }}
        />
      </div>
    </>
  );
}
