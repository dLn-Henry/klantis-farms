import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { DashboardTopbar } from "@/components/layout/DashboardTopbar";
import { PreferenceToggles } from "@/components/notifications/PreferenceToggles";
import { getNotificationTypesWithPrefs } from "@/lib/data/repositories/notifications";

export const metadata: Metadata = { title: "Notification preferences" };
export const dynamic = "force-dynamic";

export default async function NotificationPreferencesPage() {
  const types = await getNotificationTypesWithPrefs();
  return (
    <>
      <DashboardTopbar title="Notifications" />
      <div className="p-6 lg:p-8 max-w-[720px]">
        <Link href="/dashboard/notifications" className="inline-flex items-center gap-1.5 text-sm font-bold text-green mb-4"><ArrowLeft size={14} /> Back to notifications</Link>
        <h2 className="text-lg font-extrabold">Notification preferences</h2>
        <p className="text-sm text-ink-soft mt-0.5 mb-6">Choose what you want to be told about. You only ever receive notifications for things your role lets you see.</p>
        <PreferenceToggles types={types} />
      </div>
    </>
  );
}
