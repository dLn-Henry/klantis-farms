import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { DecisionControls } from "@/components/approvals/DecisionControls";
import { ENTITY_LABEL, type QueueItem } from "@/lib/approvals";
import { timeAgo } from "@/lib/notifications";

export function QueueList({ items, empty, decide = false }: { items: QueueItem[]; empty: string; decide?: boolean }) {
  if (items.length === 0) return <p className="bg-white border border-border rounded-md px-5 py-8 text-center text-sm text-ink-soft">{empty}</p>;
  return (
    <ul className="bg-white border border-border rounded-md divide-y divide-border">
      {items.map((i) => (
        <li key={`${i.entityType}-${i.entityId}`} className="px-5 py-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-[11px] font-bold uppercase tracking-wide text-ink-soft">{ENTITY_LABEL[i.entityType]}</span>
                <span className="text-sm font-extrabold">{i.code}</span>
                <StatusBadge status={i.status} />
              </div>
              <p className="text-sm mt-1">{i.summary}</p>
              <p className="text-xs text-ink-soft mt-1">From {i.submitterName} · waiting {timeAgo(i.submittedAt).replace(" ago", "")}</p>
              {i.reviewNote && <p className="text-sm mt-2 bg-[#FFF4E0] border border-[#F0D9A8] rounded-md px-3 py-2 whitespace-pre-wrap">{i.reviewNote}</p>}
            </div>
            <Link href={i.link} className="link-arrow text-sm whitespace-nowrap">Open <ArrowRight /></Link>
          </div>
          {decide && i.canDecide && <div className="mt-3"><DecisionControls entityType={i.entityType} entityId={i.entityId} compact /></div>}
        </li>
      ))}
    </ul>
  );
}
