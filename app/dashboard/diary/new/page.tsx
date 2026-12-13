import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { DashboardTopbar } from "@/components/layout/DashboardTopbar";
import { DiaryForm } from "@/components/diary/DiaryForm";
import { getRelatedOptions } from "@/lib/data/repositories/diary";
import { getAccess, can } from "@/lib/auth/access";
import { dateBounds } from "@/lib/diary";

export const metadata: Metadata = { title: "New diary entry" };
export const dynamic = "force-dynamic";

export default async function NewDiaryEntryPage() {
  const access = await getAccess();
  if (!can(access, "diary.create")) redirect("/dashboard/diary");
  const options = await getRelatedOptions();
  const { min, max } = dateBounds();
  return (
    <>
      <DashboardTopbar title="Farm Diary" />
      <div className="p-6 lg:p-8">
        <Link href="/dashboard/diary" className="inline-flex items-center gap-1.5 text-sm font-bold text-green mb-4"><ArrowLeft size={14} /> Back to the diary</Link>
        <h2 className="text-lg font-extrabold mb-5">New diary entry</h2>
        <DiaryForm mode="create" today={max} minDate={min} options={options} />
      </div>
    </>
  );
}
