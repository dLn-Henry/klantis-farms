import Link from "next/link";
import {
  ShieldCheck, Leaf, Truck, ArrowRight,
  Beef,
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import { PhotoSlot } from "@/components/ui/PhotoSlot";
import { SectionHeading } from "@/components/ui/SectionHeading";
import { NewsletterForm } from "@/components/marketing/NewsletterForm";
import { ProductCard } from "@/components/shop/ProductCard";
import { getPublicCategories, getPublicProducts } from "@/lib/data/repositories/public-catalog";

const TRUST_ITEMS = [
  { icon: Leaf, label: "100% Natural" },
  { icon: ShieldCheck, label: "Sustainably Grown" },
  { icon: Truck, label: "Fast & Reliable Delivery" },
];

const WHY_ITEMS = [
  { title: "Premium Quality", body: "Carefully raised and graded produce." },
  { title: "Sustainable Farming", body: "Practices that protect our soil and herd." },
  { title: "Farm to Doorstep", body: "Delivered fresh, quickly and safely." },
];

const STEPS = [
  { n: 1, title: "Seed", body: "Selected & planted" },
  { n: 2, title: "Grow", body: "Tended & monitored" },
  { n: 3, title: "Harvest", body: "Collected & logged" },
  { n: 4, title: "Quality Check", body: "Sorted & graded" },
  { n: 5, title: "Pack", body: "Prepared for delivery" },
  { n: 6, title: "Deliver", body: "Straight to your door" },
];

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const [categories, allProducts] = await Promise.all([getPublicCategories(), getPublicProducts()]);
  const featured = allProducts.slice(0, 5);

  return (
    <>
      {/* HERO */}
      <section className="bg-gradient-to-b from-mist to-mist-light">
        <div className="max-w-[1280px] mx-auto px-10 grid lg:grid-cols-2 gap-14 items-center py-16">
          <div>
            <span className="inline-flex items-center gap-2 bg-white border border-border px-4 py-2 rounded-full text-xs font-bold text-green mb-5">
              <ShieldCheck size={14} /> 100% Natural &amp; Chemical Free
            </span>
            <h1 className="text-[52px] leading-[1.08] font-extrabold tracking-tight">
              Fresh. Natural.
              <span className="block text-green">Sustainably Grown.</span>
            </h1>
            <p className="mt-5 text-[16.5px] leading-relaxed text-ink-soft max-w-md">
              Klantis Farms raises cattle and grows mangoes, cashew, yam and maize on one working
              farm in Ghana&apos;s Eastern Region — delivered fresh, straight from where it&apos;s produced.
            </p>
            <div className="flex flex-wrap gap-3.5 mt-8">
              <Button href="/shop">Shop Now <ArrowRight size={15} /></Button>
              <Button href="/farm" variant="outline">Explore Our Farm</Button>
            </div>
            <div className="flex flex-wrap gap-5 mt-11 pt-7 border-t border-border">
              {TRUST_ITEMS.map((item) => (
                <div key={item.label} className="flex items-center gap-2.5">
                  <span className="w-[34px] h-[34px] rounded-full bg-white border border-border flex items-center justify-center flex-shrink-0">
                    <item.icon size={16} className="stroke-green" />
                  </span>
                  <span className="text-[12.5px] font-semibold max-w-[90px] leading-tight">{item.label}</span>
                </div>
              ))}
            </div>
          </div>

          <div className="relative">
            <div className="rounded-3xl overflow-hidden h-[420px] lg:h-[520px]">
              <PhotoSlot label="Farm photography — Eastern Region, Ghana" className="!rounded-3xl bg-gradient-to-br from-[#2C7A50] to-forest" />
            </div>
          </div>
        </div>
      </section>

      {/* WHAT WE PRODUCE (only categories that really have something for sale) */}
      {categories.length > 0 && (
        <section className="py-16">
          <div className="max-w-[1280px] mx-auto px-10">
            <SectionHeading eyebrow="What We Produce" title="Shop by Category" linkHref="/produce" linkLabel="View All Categories" />
            <div className="grid grid-cols-2 md:grid-cols-5 gap-5">
              {categories.slice(0, 5).map((cat) => (
                <Link key={cat.slug} href={`/produce/${cat.slug}`} className="cat-card block">
                  <span className="cat-icon"><Beef size={26} /></span>
                  <h3 className="text-[14.5px] font-bold">{cat.name}</h3>
                  <p className="text-xs text-ink-soft mt-1">{cat.description}</p>
                </Link>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* HOW WE FARM */}
      <section className="py-16">
        <div className="max-w-[1280px] mx-auto px-10 grid lg:grid-cols-[0.85fr_1.15fr] gap-14 items-center">
          <PhotoSlot label="Farm photography — grazing & orchard" className="h-[300px] lg:h-[380px]" />
          <div>
            <span className="eyebrow">How We Farm</span>
            <h2 className="text-3xl font-extrabold tracking-tight">Practices Behind Every Harvest</h2>
            <p className="mt-3.5 text-ink-soft text-[15px] leading-relaxed max-w-lg">
              Farming on Klantis Farms means the same standards apply whether it&apos;s the herd, the
              orchard or the fields — recorded, deliberate, and built to hold up season after season.
            </p>
            <div className="grid sm:grid-cols-2 gap-6 mt-7">
              {[
                ["Animal Welfare & Grazing", "Rotational grazing and regular herd health checks."],
                ["Soil & Water Management", "Crop rotation and irrigation planned around the land."],
                ["Careful Harvest Handling", "Produce sorted and graded before it ever leaves the farm."],
                ["Responsible Inputs", "Every input used is logged against the field or herd it served."],
              ].map(([title, body]) => (
                <div key={title} className="flex gap-3.5">
                  <span className="w-10 h-10 rounded-[10px] bg-mist flex items-center justify-center flex-shrink-0">
                    <ShieldCheck size={20} className="stroke-green" />
                  </span>
                  <div>
                    <h4 className="text-sm font-bold">{title}</h4>
                    <p className="text-xs text-ink-soft mt-1 leading-relaxed">{body}</p>
                  </div>
                </div>
              ))}
            </div>
            <Link href="/how-we-farm" className="link-arrow mt-6 inline-flex">
              Read About Our Practices <ArrowRight />
            </Link>
          </div>
        </div>
      </section>

      {/* FARM MANAGEMENT PREVIEW */}
      <section className="bg-forest py-16">
        <div className="max-w-[1280px] mx-auto px-10">
          <div className="max-w-2xl">
            <span className="eyebrow !text-gold">More Than a Storefront</span>
            <h2 className="text-3xl font-extrabold tracking-tight text-white">
              Built on a Real Farm Management System
            </h2>
            <p className="mt-4 text-[#B9CBC0] text-[15px] leading-relaxed max-w-md">
              Klantis Farms isn&apos;t just a place to buy produce. Behind every listing is a working
              farm-operations system for recording the herd, the fields and the harvest.
            </p>
            <ul className="mt-6 space-y-3">
              {[
                "Animals, fields and harvests are recorded",
                "Shop availability comes from our inventory records",
                "Built to grow into a platform other farms can join",
              ].map((item) => (
                <li key={item} className="flex items-center gap-2.5 text-[#DCEBE0] text-[13.5px] font-semibold">
                  <ShieldCheck size={16} className="stroke-gold flex-shrink-0" /> {item}
                </li>
              ))}
            </ul>
            <Button href="/trust" className="mt-7">See Our Approach <ArrowRight size={15} /></Button>
          </div>

        </div>
      </section>

      {/* TRANSPARENCY STEPS */}
      <section className="py-16">
        <div className="max-w-[1280px] mx-auto px-10">
          <SectionHeading eyebrow="Know Your Food" title="From Seed to Your Door" description="The path our produce takes from the field to you." center />
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-y-8 mt-5 relative">
            {STEPS.map((s) => (
              <div key={s.n} className="text-center px-2">
                <div className="w-[52px] h-[52px] rounded-full bg-white border-2 border-green text-green font-extrabold text-base flex items-center justify-center mx-auto mb-3.5">
                  {s.n}
                </div>
                <h4 className="text-[13.5px] font-bold">{s.title}</h4>
                <p className="text-[11.5px] text-ink-soft mt-1">{s.body}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* FEATURED PRODUCTS (real products only) */}
      {featured.length > 0 && (
        <section className="bg-surface py-16">
          <div className="max-w-[1280px] mx-auto px-10">
            <SectionHeading eyebrow="Fresh This Week" title="Featured Products" linkHref="/shop" linkLabel="View All Products" />
            <div className="grid grid-cols-2 lg:grid-cols-5 gap-5">
              {featured.map((p) => <ProductCard key={p.id} p={p} />)}
            </div>
          </div>
        </section>
      )}

      {/* WHY CHOOSE */}
      <section className="bg-surface py-16">
        <div className="max-w-[1280px] mx-auto px-10">
          <SectionHeading eyebrow="Why Klantis Farms" title="Why Choose Klantis Farms?" description="We're committed to responsible production and a direct line between our farm and your table." center />
          <div className="grid sm:grid-cols-3 gap-8 mt-4">
            {WHY_ITEMS.map((item) => (
              <div key={item.title} className="text-center">
                <div className="w-[52px] h-[52px] rounded-full bg-white border-2 border-green flex items-center justify-center mx-auto mb-4">
                  <ShieldCheck size={24} className="stroke-green" />
                </div>
                <h3 className="text-[14.5px] font-bold">{item.title}</h3>
                <p className="text-xs text-ink-soft mt-2 leading-relaxed">{item.body}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* FARM STORY */}
      <section className="py-16">
        <div className="max-w-[1280px] mx-auto px-10 grid lg:grid-cols-2 gap-14 items-center">
          <PhotoSlot label="Farm photography: our farm" className="h-[400px]" />
          <div>
            <span className="eyebrow">Our Story</span>
            <h2 className="text-3xl font-extrabold tracking-tight">Our Farm. Our Passion.</h2>
            <p className="mt-4 text-ink-soft text-[15px] leading-relaxed max-w-md">
              Klantis Farms is dedicated to responsible agriculture — raising healthy cattle and
              cultivating mangoes, cashew, yam and maize with practices that respect the land we
              depend on.
            </p>
            <Button href="/about" className="mt-8">Learn More About Us <ArrowRight size={15} /></Button>
          </div>
        </div>
      </section>

      {/* NEWSLETTER */}
      <section className="pb-16">
        <div className="max-w-[1280px] mx-auto px-10">
          <div className="bg-forest rounded-2xl px-10 py-9 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-6">
            <div>
              <h3 className="text-white text-[19px] font-extrabold">Join Our Farm Community</h3>
              <p className="text-[#B9CBC0] text-[13px] mt-1">Get updates on new produce, farming tips and exclusive offers.</p>
            </div>
            <NewsletterForm />
          </div>
        </div>
      </section>
    </>
  );
}
