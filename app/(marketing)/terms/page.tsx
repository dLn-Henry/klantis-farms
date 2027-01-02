import type { Metadata } from "next";
import { ContentPage } from "@/components/content/ContentPage";

export const metadata: Metadata = { title: "Terms and Conditions" };
export const dynamic = "force-dynamic";

export default function Page() {
  return <ContentPage slug="terms" fallbackTitle="Terms and Conditions" />;
}
