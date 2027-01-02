import type { Metadata } from "next";
import Link from "next/link";
import { PageIntro } from "@/components/marketing/PageIntro";
import { GuestStart } from "@/components/shop/GuestStart";
import { CheckoutForm } from "@/components/shop/CheckoutForm";
import { createClient } from "@/lib/supabase/server";
import { isCheckoutReady } from "@/lib/paystack";
import type { Address } from "@/lib/delivery";

export const metadata: Metadata = { title: "Checkout", robots: { index: false } };
export const dynamic = "force-dynamic";

export default async function CheckoutPage() {
  const onlinePay = isCheckoutReady();
  const supabase = createClient();
  const { data: rulesData } = await supabase.rpc("get_checkout_rules");
  const rules = (rulesData ?? {}) as { cod_enabled?: boolean; cod_max?: number | null; cod_guests?: boolean };
  let content: React.ReactNode;

  if (!onlinePay && !rules.cod_enabled) {
    content = (
      <div className="text-center">
        <p className="text-sm font-semibold mb-5">Online ordering isn&apos;t switched on yet. Contact us and we&apos;ll help you order.</p>
        <Link href="/contact" className="btn-solid inline-flex">Contact us</Link>
      </div>
    );
  } else {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) {
      content = <GuestStart />;
    } else {
    const guest = !!user.is_anonymous;
    const { data, error } = await supabase.from("customer_addresses").select("*").order("created_at");
    content = error
      ? <p role="alert" className="text-center text-sm font-semibold">Checkout couldn&apos;t load. Please try again shortly.</p>
      : <CheckoutForm addresses={(data ?? []) as unknown as Address[]} guest={guest} onlinePay={onlinePay} cod={!!rules.cod_enabled && (!guest || !!rules.cod_guests)} codMax={rules.cod_max ?? null} />;
    }
  }

  return (
    <>
      <PageIntro title="Checkout" breadcrumbs={[{ label: "Home", href: "/" }, { label: "Cart", href: "/cart" }, { label: "Checkout" }]} />
      <section className="py-14"><div className="max-w-[1080px] mx-auto px-6">{content}</div></section>
    </>
  );
}
