"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Bell } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { badgeText, SEVERITY_DOT, SEVERITY_LABEL, timeAgo, toNotification, type AppNotification, type Row } from "@/lib/notifications";
import { setNotificationRead } from "@/lib/actions/notifications";

const POLL_MS = 60_000;

// The bell. Shows the REAL unread count (nothing is shown when there are none)
// and the latest few notifications. It asks the database to create any due
// reminders when it first loads, then refreshes every minute and when the tab
// regains focus.
export function NotificationBell() {
  const router = useRouter();
  const supabase = useRef(createClient()).current;
  const [count, setCount] = useState(0);
  const [items, setItems] = useState<AppNotification[]>([]);
  const [open, setOpen] = useState(false);

  const load = useCallback(async () => {
    const [{ count: c }, { data }] = await Promise.all([
      supabase.from("notifications").select("id", { count: "exact", head: true }).is("read_at", null),
      supabase.from("notifications").select("id, type_key, severity, title, body, link, created_at, read_at")
        .order("created_at", { ascending: false }).limit(6),
    ]);
    setCount(c ?? 0);
    setItems(((data ?? []) as Row[]).map(toNotification));
  }, [supabase]);

  useEffect(() => {
    let alive = true;
    supabase.rpc("refresh_my_notifications").then(() => { if (alive) void load(); }, () => { if (alive) void load(); });
    const timer = setInterval(() => void load(), POLL_MS);
    const onFocus = () => void load();
    window.addEventListener("focus", onFocus);
    return () => { alive = false; clearInterval(timer); window.removeEventListener("focus", onFocus); };
  }, [supabase, load]);

  async function openItem(n: AppNotification) {
    setOpen(false);
    if (!n.readAt) { await setNotificationRead(n.id, true); void load(); }
    if (n.link) router.push(n.link);
  }

  const badge = badgeText(count);

  return (
    <div className="relative">
      <button
        type="button" onClick={() => { setOpen((v) => !v); if (!open) void load(); }}
        aria-haspopup="menu" aria-expanded={open}
        aria-label={count > 0 ? `Notifications, ${count} unread` : "Notifications"}
        className="relative w-9 h-9 rounded-full flex items-center justify-center hover:bg-surface"
      >
        <Bell size={17} />
        {badge && (
          <span className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] px-1 rounded-full bg-[#C62828] text-white text-[10px] font-extrabold flex items-center justify-center">{badge}</span>
        )}
      </button>

      {open && (
        <>
          <div className="fixed inset-0 z-10" onClick={() => setOpen(false)} />
          <div role="menu" className="absolute top-full right-0 mt-2 w-[min(360px,92vw)] bg-white border border-border rounded-md shadow-lg z-20">
            <div className="px-4 py-3 border-b border-border flex items-center justify-between">
              <span className="text-sm font-extrabold">Notifications</span>
              <Link href="/dashboard/notifications" onClick={() => setOpen(false)} className="text-xs font-bold text-green hover:underline">View all</Link>
            </div>
            {items.length === 0 ? (
              <p className="px-4 py-8 text-center text-sm text-ink-soft">You&apos;re all caught up.</p>
            ) : (
              <ul className="max-h-[360px] overflow-y-auto divide-y divide-border">
                {items.map((n) => (
                  <li key={n.id}>
                    <button type="button" role="menuitem" onClick={() => void openItem(n)} className={`w-full text-left px-4 py-3 hover:bg-surface flex gap-3 ${n.readAt ? "" : "bg-mist/40"}`}>
                      <span className={`mt-1.5 w-2 h-2 rounded-full flex-shrink-0 ${SEVERITY_DOT[n.severity]}`} aria-hidden />
                      <span className="min-w-0">
                        <span className={`block text-sm truncate ${n.readAt ? "font-semibold" : "font-extrabold"}`}>{n.title}</span>
                        {n.body && <span className="block text-xs text-ink-soft truncate">{n.body}</span>}
                        <span className="block text-[11px] text-ink-soft mt-0.5">{SEVERITY_LABEL[n.severity]} · {timeAgo(n.createdAt)}</span>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </>
      )}
    </div>
  );
}
