import type { Metadata } from "next";
import { ContentPage } from "@/components/content/ContentPage";

export const metadata: Metadata = { title: "Delivery and Pickup" };
export const dynamic = "force-dynamic";

export default function Page() {
  return <ContentPage slug="delivery" fallbackTitle="Delivery and Pickup" />;
}
