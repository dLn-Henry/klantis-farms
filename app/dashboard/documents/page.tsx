import type { Metadata } from "next";
import { DashboardTopbar } from "@/components/layout/DashboardTopbar";
import { DocumentManager, type Doc } from "@/components/dashboard/DocumentManager";
import { NoAccess } from "@/components/dashboard/NoAccess";
import { getAccess, can } from "@/lib/auth/access";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Documents" };
export const dynamic = "force-dynamic";

export default async function DocumentsPage() {
  const access = await getAccess();
  if (!access.farmId || !can(access, "documents.view")) return <NoAccess section="Documents" roles={access.roles} />;
  const { data, error } = await createClient().from("farm_documents").select("*").eq("farm_id", access.farmId).order("expires_on", { nullsFirst: false }).order("title");
  const today = new Date().toISOString().slice(0, 10);
  const soon = new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10);
  const docs: Doc[] = (data ?? []).map((d) => ({
    id: d.id as string, title: d.title as string, category: d.category as string, notes: d.notes as string, expires: d.expires_on as string | null,
    state: d.expires_on && (d.expires_on as string) < today ? "expired" : d.expires_on && (d.expires_on as string) <= soon ? "soon" : "ok",
  }));
  return (
    <>
      <DashboardTopbar title="Documents" />
      <div className="p-6 lg:p-8 max-w-[1000px]">
        {error ? <p role="alert" className="text-sm font-semibold">Couldn&apos;t load documents. Has migration 0037 been run?</p>
          : <DocumentManager farmId={access.farmId} docs={docs} canManage={can(access, "documents.manage")} />}
      </div>
    </>
  );
}
