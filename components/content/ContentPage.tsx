import Link from "next/link";
import { PageIntro } from "@/components/marketing/PageIntro";
import { MarkdownBody } from "@/components/content/MarkdownBody";
import { getPublicPage } from "@/lib/data/repositories/pages";

export async function ContentPage({ slug, fallbackTitle }: { slug: string; fallbackTitle: string }) {
  const page = await getPublicPage(slug);
  const title = page?.title ?? fallbackTitle;
  return (
    <>
      <PageIntro title={title} description={page ? `Last updated: ${new Date(page.updated_at).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })}` : undefined}
        breadcrumbs={[{ label: "Home", href: "/" }, { label: title }]} />
      <section className="py-14">
        <div className="max-w-[760px] mx-auto px-6 legal-prose">
          {page ? <MarkdownBody markdown={page.body} /> : <p>We&apos;re still preparing this page. <Link href="/contact">Contact us</Link> with any questions.</p>}
        </div>
      </section>
    </>
  );
}
