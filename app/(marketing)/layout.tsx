import { SiteHeader } from "@/components/layout/SiteHeader";
import { SiteFooter } from "@/components/layout/SiteFooter";
import { CartProvider } from "@/components/shop/CartProvider";
import { getSiteContent } from "@/lib/site-settings";
import { getPublicCategories } from "@/lib/data/repositories/public-catalog";

export default async function MarketingLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const [site, categories] = await Promise.all([getSiteContent(), getPublicCategories()]);
  return (
    <CartProvider>
      <SiteHeader
        site={{
          name: site.name, tagline: site.tagline, announcementBar: site.announcementBar,
          deliveryRegionNote: site.deliveryRegionNote, social: site.social, logoUrl: site.logoUrl,
        }}
        categories={categories}
      />
      <main>{children}</main>
      <div className="print:hidden"><SiteFooter /></div>
    </CartProvider>
  );
}
