import type { Metadata } from "next";
import { ContentPage } from "@/components/content/ContentPage";

export const metadata: Metadata = { title: "Privacy Policy" };
export const dynamic = "force-dynamic";

export default function Page() {
  return <ContentPage slug="privacy" fallbackTitle="Privacy Policy" />;
}
