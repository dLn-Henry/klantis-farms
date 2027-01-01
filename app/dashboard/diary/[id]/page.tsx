import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Link2 } from "lucide-react";
import { DashboardTopbar } from "@/components/layout/DashboardTopbar";
import { DiaryForm } from "@/components/diary/DiaryForm";
import { getDiaryEntry } from "@/lib/data/repositories/diary";
import { createClient } from "@/lib/supabase/server";
import { CATEGORY_TONE, canEditEntry, editTimeLeft, formatDiaryDate, type DiaryCategory } from "@/lib/diary";
import { timeAgo } from "@/lib/notifications";

export const metadata: Metadata = { title: "Diary entry" };
export const dynamic = "force-dynamic";

export default async function DiaryEntryPage(
  props: { params: Promise<{ id: string }>; searchParams: Promise<{ edit?: string }> }
) {
  const searchParams = await props.searchParams;
  const params = await props.params;
  const entry = await getDiaryEntry(params.id);
  if (!entry) notFound();
  const { data: { user } } = await createClient().auth.getUser();
  const editable = canEditEntry(entry, user?.id ?? null);
  const editing = editable && searchParams.edit === "1";

  return (
    <>
      <DashboardTopbar title="Farm Diary" />
      <div className="p-6 lg:p-8 max-w-[760px]">
        <Link href="/dashboard/diary" className="inline-flex items-center gap-1.5 text-sm font-bold text-green mb-4"><ArrowLeft size={14} /> Back to the diary</Link>

        {editing ? (
          <>
            <h2 className="text-lg font-extrabold mb-5">Edit entry</h2>
            <DiaryForm mode="edit" id={entry.id} initial={{ title: entry.title, body: entry.body, category: entry.category }} />
          </>
        ) : (
          <article className="bg-white border border-border rounded-md p-6">
            <div className="flex items-center gap-2 flex-wrap mb-2">
              <span className={`text-[11px] font-bold px-2 py-0.5 rounded-sm ${CATEGORY_TONE[entry.category as DiaryCategory] ?? ""}`}>{entry.category}</span>
              <span className="text-xs text-ink-soft">{formatDiaryDate(entry.entryDate)}</span>
            </div>
            <h2 className="text-xl font-extrabold">{entry.title}</h2>
            <p className="text-xs text-ink-soft mt-1">{entry.authorName} · written {timeAgo(entry.createdAt)}{entry.editedAt ? ` · edited ${timeAgo(entry.editedAt)}` : ""}</p>
            <p className="text-sm mt-5 whitespace-pre-wrap leading-relaxed">{entry.body}</p>
            {entry.relatedType && (
              <p className="mt-5 inline-flex items-center gap-2 text-sm text-ink-soft"><Link2 size={14} /> {entry.relatedLabel ?? "A linked record"}</p>
            )}
            <div className="mt-6 pt-4 border-t border-border flex items-center justify-between gap-3">
              <p className="text-xs text-ink-soft">{editable ? editTimeLeft(entry.createdAt) : "This entry is part of the farm's record and can't be changed."}</p>
              {editable && <Link href={`/dashboard/diary/${entry.id}?edit=1`} className="btn-outline">Edit</Link>}
            </div>
          </article>
        )}
      </div>
    </>
  );
}
