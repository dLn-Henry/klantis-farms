import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ContentPage } from "@/components/content/ContentPage";
import { getPublicPage } from "@/lib/data/repositories/pages";

export const dynamic = "force-dynamic";
type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return { title: (await getPublicPage((await params).slug))?.title ?? "Page" };
}

export default async function CustomPage({ params }: Props) {
  const { slug } = await params;
  if (!(await getPublicPage(slug))) notFound();
  return <ContentPage slug={slug} fallbackTitle="Page" />;
}
