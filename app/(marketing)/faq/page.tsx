import type { Metadata } from "next";
import { ContentPage } from "@/components/content/ContentPage";

export const metadata: Metadata = { title: "Frequently Asked Questions" };
export const dynamic = "force-dynamic";

export default function Page() {
  return <ContentPage slug="faq" fallbackTitle="Frequently Asked Questions" />;
}
