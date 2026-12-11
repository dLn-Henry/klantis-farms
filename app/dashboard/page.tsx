import type { Metadata } from "next";
import Link from "next/link";
import { AlertTriangle, ArrowRight, CheckCircle2, OctagonAlert, Info } from "lucide-react";
import { DashboardTopbar } from "@/components/layout/DashboardTopbar";
import { createClient } from "@/lib/supabase/server";
import { getAccess, can, type Access } from "@/lib/auth/access";
import { VetHome } from "@/components/dashboard/VetHome";
import { RoleHome } from "@/components/dashboard/RoleHome";
import { RevenueExpenseChart } from "@/components/dashboard/charts/RevenueExpenseChart";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { getFarmOverview, getRecentActivity, getTasksDueNow } from "@/lib/data/repositories/overview";
import { QUICK_ACTIONS } from "@/lib/navigation";
import { timeAgo } from "@/lib/notifications";
import { activityLine, buildAttention, buildKpis, chartData, chartIsReliable, firstName, greeting, type Overview, type Severity } from "@/lib/overview";

export const metadata: Metadata = { title: "Dashboard" };
export const dynamic = "force-dynamic";

// Who sees what on the dashboard home:
//   farm-wide overview  -> Farm Owner, Farm Manager, Auditor (dashboard.overview)
//   veterinary home     -> a vet (only their assigned animals + own reports)
//   role home           -> everyone else (own tasks + the sections their roles include)
export default async function DashboardHomePage() {
  const access = await getAccess();
  if (!can(access, "dashboard.overview")) {
    const supabase = createClient();
    const { data: { user } } = await supabase.auth.getUser();
    const { data: profile } = user ? await supabase.from("profiles").select("display_name").eq("id", user.id).maybeSingle() : { data: null };
    const name = profile?.display_name || user?.email || "there";
    const isVet = can(access, "veterinary.create") && !can(access, "livestock.view");
    return isVet ? <VetHome name={name} /> : <RoleHome name={name} access={access} />;
  }
  return <FarmOverview access={access} />;
}

const SEVERITY_STYLE: Record<Severity, { box: string; icon: typeof Info; label: string }> = {
  critical: { box: "bg-[#FDECEA] border-[#F2C4BF]", icon: OctagonAlert, label: "Urgent" },
  warning: { box: "bg-[#FDF3E3] border-[#F0DBAF]", icon: AlertTriangle, label: "Needs attention" },
  info: { box: "bg-[#E7F1F8] border-[#C5DDEC]", icon: Info, label: "To do" },
};

// Every figure on this page is computed from the real records by
// get_farm_overview() (migration 0025), and only for the sections this person's
// roles may see. If the lookup fails we say so; we never show placeholder numbers.
async function FarmOverview({ access }: { access: Access }) {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  const farmId = access.farmId;
  const [{ overview, failed }, tasksNow, activity, profile, farm] = await Promise.all([
    farmId ? getFarmOverview(farmId) : Promise.resolve({ overview: {} as Overview, failed: true }),
    can(access, "tasks.view") ? getTasksDueNow(6) : Promise.resolve([]),
    can(access, "audit.view") ? getRecentActivity(8) : Promise.resolve([]),
    user ? supabase.from("profiles").select("display_name").eq("id", user.id).maybeSingle() : Promise.resolve({ data: null }),
    farmId ? supabase.from("farms").select("name").eq("id", farmId).maybeSingle() : Promise.resolve({ data: null }),
  ]);
  const name = firstName(profile.data?.display_name, user?.email);
  const kpis = buildKpis(overview);
  const attention = buildAttention(overview);
  const showChart = chartIsReliable(overview.finance?.months);
  const quick = QUICK_ACTIONS.filter((q) => can(access, q.perm)).slice(0, 6);

  return (
    <>
      <DashboardTopbar title="Dashboard" />
      <div className="p-6 lg:p-8 max-w-[1100px]">
        <h2 className="text-xl font-extrabold tracking-tight">{greeting()}, {name}.</h2>
        <p className="text-sm text-ink-soft mt-1 mb-7">Here&apos;s what&apos;s happening{farm.data?.name ? ` at ${farm.data.name}` : " on the farm"} today.</p>

        {failed && (
          <p role="alert" className="mb-6 bg-[#FDECEA] border border-[#F2C4BF] rounded-md px-4 py-3 text-sm font-semibold">
            We couldn&apos;t load the farm figures just now, so none are shown. Try refreshing. If it keeps happening, check that migration 0025 has been run.
          </p>
        )}

        {kpis.length > 0 && (
          <div className="grid grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-4 mb-8">
            {kpis.map((k) => (
              <Link key={k.key} href={k.href} className="bg-white border border-border rounded-md p-5 block hover:border-green transition-colors">
                <b className={`block text-2xl font-extrabold leading-tight ${k.tone === "bad" ? "text-[#C62828]" : ""}`}>{k.value}</b>
                <span className="block text-xs text-ink-soft font-semibold mt-1">{k.label}</span>
                {k.hint && <span className={`block text-[11px] font-semibold mt-1.5 ${k.tone === "bad" ? "text-[#C62828]" : "text-green"}`}>{k.hint}</span>}
              </Link>
            ))}
          </div>
        )}

        <div className="grid lg:grid-cols-2 gap-6">
          <section className="bg-white border border-border rounded-md p-5" aria-label="Needs your attention">
            <h3 className="text-sm font-extrabold uppercase tracking-wide mb-4">Needs Your Attention</h3>
            {attention.length === 0 ? (
              <p className="flex items-center gap-2.5 text-sm text-ink-soft"><CheckCircle2 size={18} className="stroke-green flex-shrink-0" /> {failed ? "Unavailable right now." : "Nothing needs your attention right now."}</p>
            ) : (
              <ul className="space-y-2.5">
                {attention.map((item) => {
                  const st = SEVERITY_STYLE[item.severity];
                  return (
                    <li key={item.key}>
                      <Link href={item.href} className={`flex items-center gap-3 border rounded-md px-3.5 py-3 hover:brightness-[0.98] ${st.box}`}>
                        <st.icon size={16} className="flex-shrink-0" aria-hidden />
                        <span className="text-[13px] font-semibold flex-1"><span className="sr-only">{st.label}: </span>{item.text}</span>
                        <ArrowRight size={14} className="flex-shrink-0 opacity-60" aria-hidden />
                      </Link>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          {can(access, "tasks.view") && (
            <section className="bg-white border border-border rounded-md p-5" aria-label="Today's tasks">
              <div className="flex items-center justify-between mb-4">
                <h3 className="text-sm font-extrabold uppercase tracking-wide">Due Today &amp; Overdue</h3>
                <Link href="/dashboard/tasks" className="text-xs font-bold text-green hover:underline">All tasks</Link>
              </div>
              {tasksNow.length === 0 ? (
                <p className="text-sm text-ink-soft">No tasks are due today or overdue.</p>
              ) : (
                <ul className="divide-y divide-border">
                  {tasksNow.map((t) => (
                    <li key={t.id}>
                      <Link href={`/dashboard/tasks/${t.id}`} className="flex items-center justify-between gap-3 py-2.5 hover:text-green">
                        <span className="min-w-0">
                          <span className="block text-[13px] font-semibold truncate">{t.title}</span>
                          <span className={`block text-xs ${t.overdue ? "text-[#C62828] font-bold" : "text-ink-soft"}`}>{t.overdue ? `Overdue since ${t.dueDate}` : "Due today"}</span>
                        </span>
                        <StatusBadge status={t.status} />
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          )}
        </div>

        {showChart && overview.finance && (
          <section className="bg-white border border-border rounded-md p-5 mt-6" aria-label="Income and expenses">
            <h3 className="text-sm font-extrabold mb-1">How have income and expenses changed over the last six months?</h3>
            <p className="text-xs text-ink-soft mb-4">From the income and expenses recorded in Finance.</p>
            <RevenueExpenseChart data={chartData(overview.finance.months)} />
          </section>
        )}

        <div className="grid lg:grid-cols-2 gap-6 mt-6">
          {can(access, "audit.view") && (
            <section className="bg-white border border-border rounded-md p-5" aria-label="Recent activity">
              <div className="flex items-center justify-between mb-4">
                <h3 className="text-sm font-extrabold uppercase tracking-wide">Recent Activity</h3>
                <Link href="/dashboard/audit-log" className="text-xs font-bold text-green hover:underline">Audit log</Link>
              </div>
              {activity.length === 0 ? (
                <p className="text-sm text-ink-soft">Nothing has been recorded yet. Activity appears here as your team works.</p>
              ) : (
                <ul className="space-y-3.5">
                  {activity.map((a) => (
                    <li key={a.id} className="flex gap-3.5">
                      <span className="text-xs font-bold text-green w-[72px] flex-shrink-0">{timeAgo(a.createdAt)}</span>
                      <span className="text-[13px] border-l border-border pl-3.5"><span className="font-bold">{a.who}</span> · {activityLine(a)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          )}

          {quick.length > 0 && (
            <section className="bg-white border border-border rounded-md p-5" aria-label="Quick actions">
              <h3 className="text-sm font-extrabold uppercase tracking-wide mb-4">Quick Actions</h3>
              <div className="grid sm:grid-cols-2 gap-2.5">
                {quick.map((q) => (
                  <Link key={q.href} href={q.href} className="flex items-center gap-2.5 border border-border rounded-md px-3.5 py-3 text-[13px] font-bold hover:border-green">
                    <q.icon size={16} className="stroke-green flex-shrink-0" aria-hidden /> {q.label}
                  </Link>
                ))}
              </div>
            </section>
          )}
        </div>
      </div>
    </>
  );
}
