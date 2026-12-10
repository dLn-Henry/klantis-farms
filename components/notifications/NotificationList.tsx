"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Check, CheckCheck, Trash2, Undo2 } from "lucide-react";
import { SEVERITY_DOT, SEVERITY_LABEL, timeAgo, type AppNotification } from "@/lib/notifications";
import { clearReadNotifications, dismissNotification, markAllNotificationsRead, setNotificationRead } from "@/lib/actions/notifications";

export function NotificationList({ items }: { items: AppNotification[] }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState("");
  const unread = items.filter((n) => !n.readAt).length;
  const anyRead = items.some((n) => n.readAt);

  function run(fn: () => Promise<{ success: boolean; error?: string }>) {
    setError("");
    start(async () => {
      const r = await fn();
      if (!r.success) setError(r.error ?? "Something went wrong.");
      router.refresh();
    });
  }

  return (
    <div>
      <div className="flex flex-wrap items-center gap-2.5 mb-3">
        <button type="button" disabled={pending || unread === 0} onClick={() => run(markAllNotificationsRead)} className="btn-outline disabled:opacity-50"><CheckCheck size={15} /> Mark all read</button>
        <button type="button" disabled={pending || !anyRead} onClick={() => run(clearReadNotifications)} className="btn-outline disabled:opacity-50"><Trash2 size={15} /> Clear read</button>
        {error && <span role="alert" className="text-sm text-[#C62828] font-semibold">{error}</span>}
      </div>

      <ul className="bg-white border border-border rounded-md divide-y divide-border">
        {items.map((n) => {
          const inner = (
            <>
              <span className={`mt-1.5 w-2.5 h-2.5 rounded-full flex-shrink-0 ${SEVERITY_DOT[n.severity]}`} aria-hidden />
              <span className="min-w-0 flex-1">
                <span className={`block text-sm ${n.readAt ? "font-semibold" : "font-extrabold"}`}>{n.title}</span>
                {n.body && <span className="block text-sm text-ink-soft">{n.body}</span>}
                <span className="block text-xs text-ink-soft mt-1">{SEVERITY_LABEL[n.severity]} · {timeAgo(n.createdAt)}{!n.readAt && <span className="ml-2 font-bold text-green">Unread</span>}</span>
              </span>
            </>
          );
          return (
            <li key={n.id} className={`flex items-start gap-2 px-4 py-3.5 ${n.readAt ? "" : "bg-mist/40"}`}>
              {n.link ? (
                <Link href={n.link} onClick={() => { if (!n.readAt) void setNotificationRead(n.id, true); }} className="flex gap-3 flex-1 min-w-0 hover:opacity-80">{inner}</Link>
              ) : (
                <div className="flex gap-3 flex-1 min-w-0">{inner}</div>
              )}
              <div className="flex items-center gap-1 flex-shrink-0">
                <button type="button" disabled={pending} onClick={() => run(() => setNotificationRead(n.id, !n.readAt))}
                  aria-label={n.readAt ? "Mark as unread" : "Mark as read"} title={n.readAt ? "Mark as unread" : "Mark as read"}
                  className="w-8 h-8 rounded-full flex items-center justify-center hover:bg-surface">
                  {n.readAt ? <Undo2 size={15} /> : <Check size={15} />}
                </button>
                <button type="button" disabled={pending} onClick={() => run(() => dismissNotification(n.id))}
                  aria-label="Dismiss" title="Dismiss" className="w-8 h-8 rounded-full flex items-center justify-center hover:bg-surface">
                  <Trash2 size={15} />
                </button>
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
