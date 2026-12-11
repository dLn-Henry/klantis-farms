import Link from "next/link";
import { EVENT_TONE, entityPath, type HistoryEvent } from "@/lib/approvals";
import { timeAgo } from "@/lib/notifications";

// The full, append-only record of what happened to an item and why.
export function ApprovalHistory({ events, title = "History", showCode = false }: { events: HistoryEvent[]; title?: string; showCode?: boolean }) {
  if (events.length === 0) return null;
  return (
    <section className="mt-8" aria-label={title}>
      <h3 className="text-sm font-extrabold mb-3">{title}</h3>
      <ol className="bg-white border border-border rounded-md divide-y divide-border">
        {events.map((e) => (
          <li key={e.id} className="px-4 py-3 flex gap-3 items-start">
            <span className={`mt-0.5 text-[11px] font-bold px-2 py-0.5 rounded-sm whitespace-nowrap ${EVENT_TONE[e.event] ?? "bg-surface text-ink-soft"}`}>{e.event}</span>
            <div className="min-w-0">
              <p className="text-sm"><span className="font-bold">{e.actorName}</span>{showCode && <> on <Link href={entityPath(e.entityType, e.entityId)} className="font-bold text-green">{e.code}</Link></>} <span className="text-ink-soft">· {timeAgo(e.createdAt)}</span></p>
              {e.note && <p className="text-sm text-ink-soft mt-0.5 whitespace-pre-wrap">&ldquo;{e.note}&rdquo;</p>}
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}
