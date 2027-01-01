import type { Metadata } from "next";
import Link from "next/link";
import { BellOff, Settings2 } from "lucide-react";
import { DashboardTopbar } from "@/components/layout/DashboardTopbar";
import { NotificationList } from "@/components/notifications/NotificationList";
import { getMyNotifications, refreshMyNotifications } from "@/lib/data/repositories/notifications";
import { CATEGORIES } from "@/lib/notifications";

export const metadata: Metadata = { title: "Notifications" };
export const dynamic = "force-dynamic";

export default async function NotificationsPage(props: { searchParams: Promise<{ filter?: string; category?: string }> }) {
  const searchParams = await props.searchParams;
  await refreshMyNotifications();   // create any due-soon / overdue reminders (idempotent)
  const unreadOnly = searchParams.filter === "unread";
  const category = (CATEGORIES as readonly string[]).includes(searchParams.category ?? "") ? searchParams.category : undefined;
  const items = await getMyNotifications({ unreadOnly, category });

  const href = (f?: string, c?: string) => {
    const p = new URLSearchParams();
    if (f) p.set("filter", f);
    if (c) p.set("category", c);
    const s = p.toString();
    return `/dashboard/notifications${s ? `?${s}` : ""}`;
  };
  const chip = (active: boolean) => `px-3 py-1.5 rounded-full text-xs font-bold border ${active ? "bg-green text-white border-green" : "bg-white border-border hover:border-green"}`;

  return (
    <>
      <DashboardTopbar title="Notifications" />
      <div className="p-6 lg:p-8 max-w-[860px]">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
          <div>
            <h2 className="text-lg font-extrabold">Notifications</h2>
            <p className="text-sm text-ink-soft mt-0.5">Things that need you, linked straight to the record.</p>
          </div>
          <Link href="/dashboard/notifications/preferences" className="btn-outline"><Settings2 size={15} /> Preferences</Link>
        </div>

        <div className="flex flex-wrap gap-2 mb-5" aria-label="Filter notifications">
          <Link href={href(undefined, category)} className={chip(!unreadOnly)}>All</Link>
          <Link href={href("unread", category)} className={chip(unreadOnly)}>Unread</Link>
          <span className="w-px bg-border mx-1" aria-hidden />
          <Link href={href(unreadOnly ? "unread" : undefined)} className={chip(!category)}>Everything</Link>
          {CATEGORIES.map((c) => <Link key={c} href={href(unreadOnly ? "unread" : undefined, c)} className={chip(category === c)}>{c}</Link>)}
        </div>

        {items.length === 0 ? (
          <div className="bg-white border border-border rounded-md p-10 text-center">
            <span className="w-12 h-12 rounded-full bg-mist inline-flex items-center justify-center mb-3"><BellOff size={22} className="stroke-green" /></span>
            <p className="font-extrabold">{unreadOnly ? "Nothing unread." : "No notifications yet."}</p>
            <p className="text-sm text-ink-soft mt-1">When something needs your attention — a task, an approval, low stock — it will appear here.</p>
          </div>
        ) : (
          <NotificationList items={items} />
        )}
      </div>
    </>
  );
}
