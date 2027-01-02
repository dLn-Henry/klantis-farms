import type { Metadata } from "next";
import { DashboardTopbar } from "@/components/layout/DashboardTopbar";
import { PageEditor, type EditablePage } from "@/components/dashboard/PageEditor";
import { NoAccess } from "@/components/dashboard/NoAccess";
import { getAccess, can } from "@/lib/auth/access";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Website pages" };
export const dynamic = "force-dynamic";

export default async function PagesAdmin() {
  const access = await getAccess();
  if (!access.farmId || !can(access, "pages.manage")) return <NoAccess section="Website pages" roles={access.roles} />;
  const db = createClient();
  const [{ data, error }, { data: versions }] = await Promise.all([
    db.from("site_pages").select("*").eq("farm_id", access.farmId).order("title"),
    db.from("site_page_versions").select("*").eq("farm_id", access.farmId).order("created_at", { ascending: false }).limit(200),
  ]);
  const pages: EditablePage[] = (data ?? []).map((p) => ({
    id: p.id as string, slug: p.slug as string, title: p.title as string, body: p.body as string, published: !!p.is_published, footer: !!p.show_in_footer,
    versions: (versions ?? []).filter((v) => v.page_id === p.id).slice(0, 10).map((v) => ({ id: v.id as string, title: v.title as string, body: v.body as string, at: new Date(v.created_at as string).toLocaleString("en-GB", { timeZone: "Africa/Accra" }) })),
  }));
  return (
    <>
      <DashboardTopbar title="Website pages" />
      <div className="p-6 lg:p-8">
        {error ? <p role="alert" className="text-sm font-semibold">Couldn&apos;t load pages. Has migration 0039 been run?</p> : <PageEditor pages={pages} />}
      </div>
    </>
  );
}
