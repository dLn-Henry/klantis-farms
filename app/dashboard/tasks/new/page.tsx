import type { Metadata } from "next";
import Link from "next/link";
import { ChevronLeft } from "lucide-react";
import { DashboardTopbar } from "@/components/layout/DashboardTopbar";
import { NewTaskForm } from "@/components/dashboard/NewTaskForm";
import { NoAccess } from "@/components/dashboard/NoAccess";
import { getAssignableFarmMembers } from "@/lib/data/repositories/tasks";
import { getAccess, can } from "@/lib/auth/access";

export const metadata: Metadata = { title: "New Task" };

export default async function NewTaskPage() {
  const [members, access] = await Promise.all([getAssignableFarmMembers(), getAccess()]);
  if (!can(access, "tasks.create")) return <NoAccess section="creating tasks" roles={access.roles} />;

  return (
    <>
      <DashboardTopbar title="Tasks" />
      <div className="p-6 lg:p-8">
        <Link href="/dashboard/tasks" className="inline-flex items-center gap-1 text-xs font-bold text-ink-soft hover:text-green mb-5">
          <ChevronLeft size={14} /> Back to Tasks
        </Link>
        <h2 className="text-lg font-extrabold mb-1">New Task</h2>
        <p className="text-sm text-ink-soft mb-7">Assign work to one or more people, add a checklist, and choose whether it needs photo evidence or verification.</p>
        <NewTaskForm members={members} />
      </div>
    </>
  );
}
