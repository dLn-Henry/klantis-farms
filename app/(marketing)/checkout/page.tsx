import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { PageIntro } from "@/components/marketing/PageIntro";
import { CheckoutForm } from "@/components/shop/CheckoutForm";
import { createClient } from "@/lib/supabase/server";
import { isCheckoutReady } from "@/lib/paystack";
import { toMinor } from "@/lib/cart";

export const metadata: Metadata = { title: "Checkout", robots: { index: false } };
export const dynamic = "force-dynamic";

export default async function CheckoutPage() {
  const ready = isCheckoutReady();
  const supabase = createClient();
  let content: React.ReactNode;

  if (!ready) {
    content = (
      <div className="text-center">
        <p className="text-sm font-semibold mb-5">Online payment isn&apos;t switched on yet. Contact us and we&apos;ll help you order.</p>
        <Link href="/contact" className="btn-solid inline-flex">Contact us</Link>
      </div>
    );
  } else {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) redirect("/login?next=/checkout");
    const [{ data: opts }, { data: profile }] = await Promise.all([
      supabase.rpc("get_checkout_options"),
      supabase.from("profiles").select("display_name").eq("id", user.id).maybeSingle(),
    ]);
    const o = (opts ?? {}) as { delivery_fee?: number; pickup_address?: string; pickup_hours?: string; delivery_areas?: string };
    // Without the options we'd show a wrong delivery fee, so don't offer the form.
    content = !opts ? <p role="alert" className="text-center text-sm font-semibold">Checkout couldn&apos;t load. Please try again shortly.</p> : (
      <CheckoutForm
        defaultName={profile?.display_name ?? ""}
        defaultPhone=""
        options={{ deliveryFeeMinor: toMinor(o.delivery_fee ?? 0), pickupAddress: o.pickup_address ?? "", pickupHours: o.pickup_hours ?? "", deliveryAreas: o.delivery_areas ?? "" }}
      />
    );
  }

  return (
    <>
      <PageIntro title="Checkout" breadcrumbs={[{ label: "Home", href: "/" }, { label: "Cart", href: "/cart" }, { label: "Checkout" }]} />
      <section className="py-14"><div className="max-w-[980px] mx-auto px-6">{content}</div></section>
    </>
  );
}
