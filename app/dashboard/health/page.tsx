import type { Metadata } from "next";
import { DashboardTopbar } from "@/components/layout/DashboardTopbar";
import { ClearError } from "@/components/dashboard/RowActions";
import { NoAccess } from "@/components/dashboard/NoAccess";
import { getAccess, can } from "@/lib/auth/access";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Site health" };
export const dynamic = "force-dynamic";

export default async function HealthPage() {
  const access = await getAccess();
  if (!access.farmId || !can(access, "audit.view")) return <NoAccess section="Site health" roles={access.roles} />;
  const { data, error } = await createClient().from("app_errors").select("*").order("last_seen", { ascending: false }).limit(100);
  return (
    <>
      <DashboardTopbar title="Site health" />
      <div className="p-6 lg:p-8 max-w-[900px]">
        <p className="text-sm text-ink-soft mb-4">Server errors visitors or staff have hit. Send one to your developer, then clear it once fixed.</p>
        {error && <p role="alert" className="text-sm font-semibold">Couldn&apos;t load. Has migration 0038 been run?</p>}
        <ul className="bg-white border border-border rounded-md divide-y divide-border">
          {!data?.length && <li className="p-5 text-sm text-ink-soft">No errors recorded.</li>}
          {data?.map((e) => (
            <li key={e.id as string} className="p-4 text-sm">
              <p className="font-bold break-all">{e.path as string}</p>
              <p className="break-words">{e.message as string}</p>
              <p className="text-xs text-ink-soft">{e.times as number} times, last {new Date(e.last_seen as string).toLocaleString("en-GB", { timeZone: "Africa/Accra" })}{e.digest ? ` · reference ${e.digest}` : ""}</p>
              <ClearError id={e.id as string} />
            </li>
          ))}
        </ul>
      </div>
    </>
  );
}
