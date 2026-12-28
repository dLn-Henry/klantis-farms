import type { Metadata } from "next";
import { PageIntro } from "@/components/marketing/PageIntro";
import { CartView } from "@/components/shop/CartView";
import { canOrderOnline } from "@/lib/shop-status";

export const metadata: Metadata = { title: "Your Cart", robots: { index: false } };
export const dynamic = "force-dynamic";

export default async function CartPage() {
  return (
    <>
      <PageIntro title="Your Cart" breadcrumbs={[{ label: "Home", href: "/" }, { label: "Cart" }]} />
      <section className="py-16">
        <div className="max-w-[860px] mx-auto px-6">
          <CartView canOrder={await canOrderOnline()} />
        </div>
      </section>
    </>
  );
}
