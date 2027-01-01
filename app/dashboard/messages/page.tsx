import type { Metadata } from "next";
import { DashboardTopbar } from "@/components/layout/DashboardTopbar";
import { EnquiryActions } from "@/components/dashboard/RowActions";
import { NoAccess } from "@/components/dashboard/NoAccess";
import { getAccess, can } from "@/lib/auth/access";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Enquiries" };
export const dynamic = "force-dynamic";

export default async function MessagesPage() {
  const access = await getAccess();
  if (!access.farmId || !can(access, "messages.manage")) return <NoAccess section="Enquiries" roles={access.roles} />;
  const { data, error } = await createClient().from("contact_messages").select("*").eq("farm_id", access.farmId).order("handled").order("created_at", { ascending: false }).limit(500);
  const enquiries = (data ?? []).filter((m) => m.kind === "Enquiry");
  const subscribers = (data ?? []).filter((m) => m.kind === "Newsletter");
  return (
    <>
      <DashboardTopbar title="Enquiries" />
      <div className="p-6 lg:p-8 max-w-[900px] space-y-6">
        {error && <p role="alert" className="text-sm font-semibold">Couldn&apos;t load enquiries. Has migration 0038 been run?</p>}
        <ul className="bg-white border border-border rounded-md divide-y divide-border">
          {enquiries.length === 0 && <li className="p-5 text-sm text-ink-soft">No enquiries yet.</li>}
          {enquiries.map((m) => (
            <li key={m.id as string} className={`p-4 text-sm ${m.handled ? "opacity-60" : ""}`}>
              <p><b>{m.name as string}</b> <span className="text-xs text-ink-soft">{new Date(m.created_at as string).toLocaleString("en-GB", { timeZone: "Africa/Accra" })}</span></p>
              <p className="text-xs">{m.phone && <a className="text-green font-bold mr-3" href={`tel:${m.phone}`}>{m.phone as string}</a>}{m.email && <a className="text-green font-bold" href={`mailto:${m.email}`}>{m.email as string}</a>}</p>
              {m.subject && <p className="font-bold mt-1">{m.subject as string}</p>}
              <p className="whitespace-pre-wrap my-1">{m.message as string}</p>
              <EnquiryActions id={m.id as string} handled={!!m.handled} />
            </li>
          ))}
        </ul>
        {subscribers.length > 0 && (
          <details className="bg-white border border-border rounded-md p-4 text-sm">
            <summary className="font-extrabold cursor-pointer">Newsletter sign-ups ({subscribers.length})</summary>
            <ul className="mt-2">{subscribers.map((s) => <li key={s.id as string}>{s.email as string}</li>)}</ul>
          </details>
        )}
      </div>
    </>
  );
}
