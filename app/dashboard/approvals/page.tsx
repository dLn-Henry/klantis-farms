import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { CheckCheck } from "lucide-react";
import { DashboardTopbar } from "@/components/layout/DashboardTopbar";
import { QueueList } from "@/components/approvals/QueueList";
import { ApprovalHistory } from "@/components/approvals/ApprovalHistory";
import { getApprovalQueue, getRecentDecisions } from "@/lib/data/repositories/approvals";
import { getAccess, canAny } from "@/lib/auth/access";
import { splitQueue } from "@/lib/approvals";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Approvals" };
export const dynamic = "force-dynamic";

export default async function ApprovalsPage(props: { searchParams: Promise<{ tab?: string }> }) {
  const searchParams = await props.searchParams;
  const access = await getAccess();
  const { data: { user } } = await createClient().auth.getUser();
  // Reviewers only (the menu item is hidden from everyone else too). People who
  // submit things follow them on their own pages and through notifications.
  const reviewer = canAny(access, ["veterinary.review", "harvests.approve", "timesheets.approve"]);
  if (!reviewer) redirect("/dashboard");
  const [items, decisions] = await Promise.all([getApprovalQueue(), getRecentDecisions(40)]);

  const { toDecide, returned, waiting } = splitQueue(items, user?.id ?? null);
  const tab = searchParams.tab === "history" ? "history" : searchParams.tab === "mine" ? "mine" : "decide";
  const chip = (active: boolean) => `px-3 py-1.5 rounded-full text-xs font-bold border ${active ? "bg-green text-white border-green" : "bg-white border-border hover:border-green"}`;

  return (
    <>
      <DashboardTopbar title="Approvals" />
      <div className="p-6 lg:p-8 max-w-[900px]">
        <div className="mb-5">
          <h2 className="text-lg font-extrabold flex items-center gap-2"><CheckCheck size={20} className="stroke-green" /> Approvals</h2>
          <p className="text-sm text-ink-soft mt-0.5">Everything waiting for a decision, in one place. Nobody can decide on their own submission.</p>
        </div>

        <div className="flex flex-wrap gap-2 mb-5" aria-label="Approval views">
          <Link href="/dashboard/approvals" className={chip(tab === "decide")}>To decide ({toDecide.length})</Link>
          <Link href="/dashboard/approvals?tab=mine" className={chip(tab === "mine")}>My submissions ({returned.length + waiting.length})</Link>
          <Link href="/dashboard/approvals?tab=history" className={chip(tab === "history")}>Recent decisions</Link>
        </div>

        {tab === "decide" && (
          <QueueList items={toDecide} decide empty="Nothing is waiting for your decision. You're all caught up." />
        )}

        {tab === "mine" && (
          <div className="space-y-6">
            <section>
              <h3 className="text-sm font-extrabold mb-2">Sent back to you ({returned.length})</h3>
              <QueueList items={returned} empty="Nothing has been sent back to you." />
            </section>
            <section>
              <h3 className="text-sm font-extrabold mb-2">Waiting for someone else ({waiting.length})</h3>
              <QueueList items={waiting} empty="You have nothing waiting for review." />
            </section>
          </div>
        )}

        {tab === "history" && (
          decisions.length === 0
            ? <p className="bg-white border border-border rounded-md px-5 py-8 text-center text-sm text-ink-soft">No decisions yet.</p>
            : <ApprovalHistory title="Latest decisions" events={decisions} showCode />
        )}
      </div>
    </>
  );
}
