// Pure logic for the Farm Command Centre (no database access, so it is unit-tested).
// The numbers themselves come from get_farm_overview() (migration 0025); this
// file only decides how to PRESENT them, and never invents any.

export type Months = { month: string; income: number; expenses: number }[];
export type Overview = {
  animals?: { total: number; unwell: number };
  crops?: { active: number };
  inventory?: { items: number; low: number; out: number };
  tasks?: { open: number; overdue: number; due_today: number; awaiting_verification: number | null };
  orders?: { today: number; to_fulfil: number };
  equipment?: { attention: number };
  finance?: { income_month: number; expense_month: number; months: Months };
  approvals?: { to_decide: number };
  workforce?: { clocked_in: number };
};

/** Defensive: anything missing or malformed is dropped, so the page shows nothing rather than a wrong number. */
export function parseOverview(raw: unknown): Overview {
  const o = (raw && typeof raw === "object" ? raw : {}) as Record<string, Record<string, unknown> | undefined>;
  const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : typeof v === "string" && v.trim() !== "" && Number.isFinite(Number(v)) ? Number(v) : null);
  const out: Overview = {};
  const pick = <K extends string>(sec: Record<string, unknown> | undefined, keys: readonly K[]): Record<K, number> | null => {
    if (!sec) return null;
    const r = {} as Record<K, number>;
    for (const k of keys) { const v = num(sec[k]); if (v === null) return null; r[k] = v; }
    return r;
  };
  const animals = pick(o.animals, ["total", "unwell"] as const); if (animals) out.animals = animals;
  const crops = pick(o.crops, ["active"] as const); if (crops) out.crops = crops;
  const inventory = pick(o.inventory, ["items", "low", "out"] as const); if (inventory) out.inventory = inventory;
  const t = pick(o.tasks, ["open", "overdue", "due_today"] as const);
  if (t) out.tasks = { ...t, awaiting_verification: num(o.tasks?.awaiting_verification) };
  const orders = pick(o.orders, ["today", "to_fulfil"] as const); if (orders) out.orders = orders;
  const equipment = pick(o.equipment, ["attention"] as const); if (equipment) out.equipment = equipment;
  const approvals = pick(o.approvals, ["to_decide"] as const); if (approvals) out.approvals = approvals;
  const workforce = pick(o.workforce, ["clocked_in"] as const); if (workforce) out.workforce = workforce;
  const f = pick(o.finance, ["income_month", "expense_month"] as const);
  if (f) {
    const months = Array.isArray(o.finance?.months) ? (o.finance!.months as Record<string, unknown>[]) : [];
    out.finance = {
      ...f,
      months: months.map((m) => ({ month: String(m.month ?? ""), income: num(m.income) ?? 0, expenses: num(m.expenses) ?? 0 })).filter((m) => /^\d{4}-\d{2}$/.test(m.month)),
    };
  }
  return out;
}

export type Severity = "critical" | "warning" | "info";
export type AttentionItem = { key: string; severity: Severity; text: string; href: string };

const n = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;

/** What needs the person's attention, most urgent first. Only things they can see, only when non-zero. */
export function buildAttention(o: Overview): AttentionItem[] {
  const items: AttentionItem[] = [];
  if (o.inventory && o.inventory.out > 0)
    items.push({ key: "out", severity: "critical", text: `${n(o.inventory.out, "item is", "items are")} out of stock`, href: "/dashboard/inventory" });
  if (o.tasks && o.tasks.overdue > 0)
    items.push({ key: "overdue", severity: "critical", text: `${n(o.tasks.overdue, "task is", "tasks are")} overdue`, href: "/dashboard/tasks" });
  if (o.approvals && o.approvals.to_decide > 0)
    items.push({ key: "approvals", severity: "warning", text: `${n(o.approvals.to_decide, "item is", "items are")} waiting for your decision`, href: "/dashboard/approvals" });
  if (o.tasks && (o.tasks.awaiting_verification ?? 0) > 0)
    items.push({ key: "verify", severity: "warning", text: `${n(o.tasks.awaiting_verification as number, "task is", "tasks are")} waiting to be verified`, href: "/dashboard/tasks" });
  if (o.inventory && o.inventory.low > 0)
    items.push({ key: "low", severity: "warning", text: `${n(o.inventory.low, "item is", "items are")} running low`, href: "/dashboard/inventory" });
  if (o.animals && o.animals.unwell > 0)
    items.push({ key: "unwell", severity: "warning", text: `${n(o.animals.unwell, "animal is", "animals are")} sick or in quarantine`, href: "/dashboard/livestock" });
  if (o.orders && o.orders.to_fulfil > 0)
    items.push({ key: "orders", severity: "info", text: `${n(o.orders.to_fulfil, "order needs", "orders need")} fulfilling`, href: "/dashboard/orders" });
  if (o.equipment && o.equipment.attention > 0)
    items.push({ key: "equipment", severity: "info", text: `${n(o.equipment.attention, "piece of equipment needs", "pieces of equipment need")} attention`, href: "/dashboard/equipment" });
  return items;
}

export type Kpi = { key: string; label: string; value: string; href: string; hint?: string; tone?: "normal" | "bad" };

const fmt = (x: number) => x.toLocaleString("en-GB", { maximumFractionDigits: 0 });
const money = (x: number) => `GHS ${x.toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/** One card per section the person may see. A real zero stays a zero (with a hint), it is never hidden or faked. */
export function buildKpis(o: Overview): Kpi[] {
  const k: Kpi[] = [];
  if (o.animals) k.push({ key: "animals", label: "Animals", value: fmt(o.animals.total), href: "/dashboard/livestock", hint: o.animals.total === 0 ? "Add your first animal" : o.animals.unwell > 0 ? `${o.animals.unwell} unwell` : undefined });
  if (o.crops) k.push({ key: "crops", label: "Active crop cycles", value: fmt(o.crops.active), href: "/dashboard/crops", hint: o.crops.active === 0 ? "Start a crop cycle" : undefined });
  if (o.inventory) k.push({ key: "inventory", label: "Inventory items", value: fmt(o.inventory.items), href: "/dashboard/inventory", hint: o.inventory.items === 0 ? "Add your first item" : o.inventory.low + o.inventory.out > 0 ? `${o.inventory.low + o.inventory.out} need restocking` : undefined, tone: o.inventory.out > 0 ? "bad" : "normal" });
  if (o.tasks) k.push({ key: "tasks", label: "Open tasks", value: fmt(o.tasks.open), href: "/dashboard/tasks", hint: o.tasks.overdue > 0 ? `${o.tasks.overdue} overdue` : o.tasks.due_today > 0 ? `${o.tasks.due_today} due today` : undefined, tone: o.tasks.overdue > 0 ? "bad" : "normal" });
  if (o.orders) k.push({ key: "orders", label: "Orders today", value: fmt(o.orders.today), href: "/dashboard/orders", hint: o.orders.to_fulfil > 0 ? `${o.orders.to_fulfil} to fulfil` : undefined });
  if (o.workforce) k.push({ key: "workforce", label: "On the clock now", value: fmt(o.workforce.clocked_in), href: "/dashboard/attendance", hint: o.workforce.clocked_in === 0 ? "Nobody is clocked in" : undefined });
  if (o.finance) {
    const net = o.finance.income_month - o.finance.expense_month;
    const none = o.finance.income_month === 0 && o.finance.expense_month === 0;
    k.push({ key: "net", label: "Net this month", value: none ? money(0) : `${net < 0 ? "-" : ""}${money(Math.abs(net))}`, href: "/dashboard/finance", hint: none ? "No income or expenses recorded yet" : `${money(o.finance.income_month)} in · ${money(o.finance.expense_month)} out`, tone: net < 0 ? "bad" : "normal" });
  }
  return k;
}

/** A chart is only drawn when it can tell the truth: at least two different months with something recorded. */
export function chartIsReliable(months: Months | undefined): boolean {
  if (!months) return false;
  return months.filter((m) => m.income > 0 || m.expenses > 0).length >= 2;
}

const MONTH = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export function chartData(months: Months): { month: string; revenue: number; expenses: number }[] {
  return months.map((m) => ({ month: MONTH[Number(m.month.slice(5, 7)) - 1] ?? m.month, revenue: m.income, expenses: m.expenses }));
}

/** Greeting by the hour (the farm is in Ghana = UTC). */
export function greeting(date: Date = new Date()): string {
  const h = date.getUTCHours();
  return h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
}

export function firstName(displayName: string | null | undefined, email?: string | null): string {
  const base = (displayName || "").trim() || (email || "").split("@")[0] || "";
  const first = base.split(/\s+/)[0];
  return first ? first.charAt(0).toUpperCase() + first.slice(1) : "there";
}

export function activityLine(a: { entityType: string; entityLabel: string; action: string }): string {
  const label = a.entityLabel ? ` ${a.entityLabel}` : "";
  return `${a.entityType}${label} — ${a.action.toLowerCase()}`;
}
