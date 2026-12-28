import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { DashboardTopbar } from "@/components/layout/DashboardTopbar";
import { ProductForm } from "@/components/products/ProductForm";
import { getAccess, can } from "@/lib/auth/access";
import { getProductCategories, getParentChoices } from "@/lib/data/repositories/products";

export const metadata: Metadata = { title: "New product" };
export const dynamic = "force-dynamic";

export default async function NewProductPage() {
  const access = await getAccess();
  if (!can(access, "products.create")) redirect("/dashboard/products");
  const categories = await getProductCategories();
  return (
    <>
      <DashboardTopbar title="Products" />
      <div className="p-6 lg:p-8 max-w-[760px]">
        <Link href="/dashboard/products" className="inline-flex items-center gap-1.5 text-sm font-bold text-green mb-4"><ArrowLeft size={14} /> Back to products</Link>
        <h2 className="text-lg font-extrabold mb-5">New product</h2>
        <ProductForm mode="create" categories={categories} parents={access.farmId ? await getParentChoices(access.farmId) : []} />
      </div>
    </>
  );
}
