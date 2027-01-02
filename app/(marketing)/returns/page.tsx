import type { Metadata } from "next";
import { ContentPage } from "@/components/content/ContentPage";

export const metadata: Metadata = { title: "Returns and Refunds" };
export const dynamic = "force-dynamic";

export default function Page() {
  return <ContentPage slug="returns" fallbackTitle="Returns and Refunds" />;
}
