import type { Metadata } from "next";
import Link from "next/link";
import { BookOpen, Plus } from "lucide-react";
import { DashboardTopbar } from "@/components/layout/DashboardTopbar";
import { getDiaryEntries } from "@/lib/data/repositories/diary";
import { getAccess, can } from "@/lib/auth/access";
import { CATEGORY_TONE, DIARY_CATEGORIES, formatDiaryDate, type DiaryCategory } from "@/lib/diary";
import { timeAgo } from "@/lib/notifications";
import { redirect } from "next/navigation";

export const metadata: Metadata = { title: "Farm Diary" };
export const dynamic = "force-dynamic";

export default async function DiaryPage(props: { searchParams: Promise<{ category?: string }> }) {
  const searchParams = await props.searchParams;
  const access = await getAccess();
  if (!can(access, "diary.view") && !can(access, "diary.view_own")) redirect("/dashboard");
  const all = can(access, "diary.view");
  const category = (DIARY_CATEGORIES as readonly string[]).includes(searchParams.category ?? "") ? searchParams.category : undefined;
  const entries = await getDiaryEntries({ category });
  const chip = (active: boolean) => `px-3 py-1.5 rounded-full text-xs font-bold border ${active ? "bg-green text-white border-green" : "bg-white border-border hover:border-green"}`;

  // group by day
  const days = new Map<string, typeof entries>();
  entries.forEach((e) => days.set(e.entryDate, [...(days.get(e.entryDate) ?? []), e]));

  return (
    <>
      <DashboardTopbar title="Farm Diary" />
      <div className="p-6 lg:p-8 max-w-[860px]">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
          <div>
            <h2 className="text-lg font-extrabold flex items-center gap-2"><BookOpen size={20} className="stroke-green" /> Farm Diary</h2>
            <p className="text-sm text-ink-soft mt-0.5">{all ? "What people saw and did on the farm, day by day." : "Your own diary entries."}</p>
          </div>
          {can(access, "diary.create") && <Link href="/dashboard/diary/new" className="btn-solid"><Plus size={15} /> New entry</Link>}
        </div>

        <div className="flex flex-wrap gap-2 mb-6" aria-label="Filter by category">
          <Link href="/dashboard/diary" className={chip(!category)}>All</Link>
          {DIARY_CATEGORIES.map((c) => <Link key={c} href={`/dashboard/diary?category=${c}`} className={chip(category === c)}>{c}</Link>)}
        </div>

        {entries.length === 0 ? (
          <div className="bg-white border border-border rounded-md p-10 text-center">
            <p className="font-extrabold">{category ? `No ${category.toLowerCase()} entries.` : "The diary is empty."}</p>
            <p className="text-sm text-ink-soft mt-1">Write down what you notice on the farm. It becomes the farm&apos;s memory.</p>
            {can(access, "diary.create") && <Link href="/dashboard/diary/new" className="btn-solid mt-4 inline-flex"><Plus size={15} /> Write the first entry</Link>}
          </div>
        ) : (
          <div className="space-y-6">
            {Array.from(days.entries()).map(([day, list]) => (
              <section key={day} aria-label={formatDiaryDate(day)}>
                <h3 className="text-xs font-extrabold uppercase tracking-wide text-ink-soft mb-2">{formatDiaryDate(day)}</h3>
                <ul className="bg-white border border-border rounded-md divide-y divide-border">
                  {list.map((e) => (
                    <li key={e.id}>
                      <Link href={`/dashboard/diary/${e.id}`} className="block px-5 py-4 hover:bg-surface">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className={`text-[11px] font-bold px-2 py-0.5 rounded-sm ${CATEGORY_TONE[e.category as DiaryCategory] ?? ""}`}>{e.category}</span>
                          <span className="text-sm font-extrabold">{e.title}</span>
                        </div>
                        <p className="text-sm text-ink-soft mt-1 line-clamp-2">{e.body}</p>
                        <p className="text-xs text-ink-soft mt-1.5">{e.authorName} · {timeAgo(e.createdAt)}{e.editedAt ? " · edited" : ""}</p>
                      </Link>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
        )}
      </div>
    </>
  );
}
