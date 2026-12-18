import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Package, Plus } from "lucide-react";
import { DashboardTopbar } from "@/components/layout/DashboardTopbar";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { getAccess, can } from "@/lib/auth/access";
import { listProducts } from "@/lib/data/repositories/products";
import { formatPrice } from "@/lib/products";

export const metadata: Metadata = { title: "Products" };
export const dynamic = "force-dynamic";

export default async function ProductsPage() {
  const access = await getAccess();
  if (!can(access, "products.view") || !access.farmId) redirect("/dashboard");
  const products = await listProducts(access.farmId);

  return (
    <>
      <DashboardTopbar title="Products" />
      <div className="p-6 lg:p-8 max-w-[1100px]">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
          <div>
            <h2 className="text-lg font-extrabold flex items-center gap-2"><Package size={20} className="stroke-green" /> Products</h2>
            <p className="text-sm text-ink-soft mt-0.5">What the farm sells. Availability comes from inventory, never from typing a number.</p>
          </div>
          {can(access, "products.create") && <Link href="/dashboard/products/new" className="btn-solid"><Plus size={15} /> New product</Link>}
        </div>

        {products.length === 0 ? (
          <div className="bg-white border border-border rounded-md p-10 text-center">
            <p className="font-extrabold">No products yet.</p>
            <p className="text-sm text-ink-soft mt-1">Create a product, link it to the inventory behind it, add a photo, and publish it to the shop.</p>
            {can(access, "products.create") && <Link href="/dashboard/products/new" className="btn-solid mt-4 inline-flex"><Plus size={15} /> Create the first product</Link>}
          </div>
        ) : (
          <div className="bg-white border border-border rounded-md overflow-x-auto">
            <table className="w-full text-[13px]">
              <thead>
                <tr className="text-left text-xs uppercase tracking-wide text-ink-soft border-b border-border">
                  <th className="px-5 py-3 font-bold">Product</th>
                  <th className="px-5 py-3 font-bold">Category</th>
                  <th className="px-5 py-3 font-bold">Price</th>
                  <th className="px-5 py-3 font-bold">Available to sell</th>
                  <th className="px-5 py-3 font-bold">Status</th>
                </tr>
              </thead>
              <tbody>
                {products.map((p) => (
                  <tr key={p.id} className="border-b border-border last:border-b-0 hover:bg-surface">
                    <td className="px-5 py-3.5">
                      <Link href={`/dashboard/products/${p.id}`} className="flex items-center gap-3">
                        {p.photoUrl ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={p.photoUrl} alt="" className="w-10 h-10 rounded-sm object-cover border border-border" />
                        ) : <span className="w-10 h-10 rounded-sm bg-surface border border-border flex items-center justify-center text-[10px] text-ink-soft">No photo</span>}
                        <span><b className="block font-bold">{p.name}</b><span className="text-xs text-ink-soft">{p.sku}</span></span>
                      </Link>
                    </td>
                    <td className="px-5 py-3.5 text-ink-soft">{p.categoryName || "—"}</td>
                    <td className="px-5 py-3.5">{formatPrice(p.price, p.priceOnRequest, p.unit)}</td>
                    <td className="px-5 py-3.5">
                      {p.available === null ? <span className="text-[#B4801F] font-semibold">Not linked to inventory</span>
                        : p.available === 0 ? <span className="text-[#C62828] font-semibold">0 {p.unit}s (out)</span>
                        : <span>{p.available.toLocaleString("en-GB")} {p.unit}{p.available === 1 ? "" : "s"}</span>}
                    </td>
                    <td className="px-5 py-3.5"><StatusBadge status={p.status} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </>
  );
}
