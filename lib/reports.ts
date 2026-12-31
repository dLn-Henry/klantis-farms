// Report definitions and safe CSV. The same columns drive CSV, Excel and the printable page.

export type Column = { key: string; label: string };
export type ReportDef = {
  id: string; title: string; table: string; dateColumn: string; select: string; dated: boolean;
  needs: string[]; columns: Column[];
};

const c = (...pairs: [string, string][]): Column[] => pairs.map(([key, label]) => ({ key, label }));

export const REPORTS: ReportDef[] = [
  { id: "sales", title: "Sales (paid orders)", table: "orders", dateColumn: "order_date", dated: true, needs: ["reports.sales", "orders.view"],
    select: "order_number, order_date, status, payment_method, subtotal, delivery_fee, discount, total, refunded_amount",
    columns: c(["order_number", "Order"], ["order_date", "Date"], ["status", "Status"], ["payment_method", "Payment"], ["subtotal", "Items"], ["delivery_fee", "Delivery"], ["discount", "Discount"], ["total", "Total"], ["refunded_amount", "Refunded"]) },
  { id: "stock", title: "Stock on hand", table: "inventory_items", dateColumn: "name", dated: false, needs: ["reports.operations", "inventory.view"],
    select: "sku, name, category, quantity, unit, reorder_level, location",
    columns: c(["sku", "Code"], ["name", "Item"], ["category", "Category"], ["quantity", "Quantity"], ["unit", "Unit"], ["reorder_level", "Reorder at"], ["location", "Location"]) },
  { id: "movements", title: "Stock movements", table: "inventory_transactions", dateColumn: "transaction_date", dated: true, needs: ["reports.operations", "inventory.view"],
    select: "transaction_date, transaction_type, quantity_change, reference, inventory_items(name, unit)",
    columns: c(["transaction_date", "Date"], ["inventory_items.name", "Item"], ["transaction_type", "Type"], ["quantity_change", "Change"], ["inventory_items.unit", "Unit"], ["reference", "Reference"]) },
  { id: "flocks", title: "Flock daily records", table: "flock_logs", dateColumn: "log_date", dated: true, needs: ["reports.operations", "livestock.view"],
    select: "log_date, output_qty, feed_qty, deaths, removed, added, note, flocks(name)",
    columns: c(["log_date", "Date"], ["flocks.name", "Flock"], ["output_qty", "Produced"], ["feed_qty", "Feed used"], ["deaths", "Deaths"], ["removed", "Sold or culled"], ["added", "Added"], ["note", "Note"]) },
  { id: "harvests", title: "Harvests", table: "harvests", dateColumn: "harvest_date", dated: true, needs: ["reports.operations", "harvests.view"],
    select: "code, harvest_date, quantity, unit, quality_grade, status",
    columns: c(["code", "Harvest"], ["harvest_date", "Date"], ["quantity", "Quantity"], ["unit", "Unit"], ["quality_grade", "Grade"], ["status", "Status"]) },
  { id: "expenses", title: "Expenses", table: "expenses", dateColumn: "expense_date", dated: true, needs: ["reports.financial", "finance.view"],
    select: "expense_date, category, amount, description, payment_method",
    columns: c(["expense_date", "Date"], ["category", "Category"], ["amount", "Amount (GHS)"], ["description", "Description"], ["payment_method", "Paid by"]) },
];

export function cell(row: Record<string, unknown>, key: string): string | number {
  const value = key.split(".").reduce<unknown>((v, k) => (v as Record<string, unknown> | null)?.[k], row);
  return typeof value === "number" ? value : value == null ? "" : String(value);
}

/** Text a spreadsheet would run as a formula is prefixed so it stays text. */
export function safeText(v: string | number): string | number {
  return typeof v === "string" && /^[=+\-@\t\r]/.test(v) ? `'${v}` : v;
}

export function toCsv(columns: Column[], rows: Record<string, unknown>[]): string {
  const quote = (v: string | number) => { const s = String(safeText(v)); return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  return "\uFEFF" + [columns.map((x) => quote(x.label)), ...rows.map((r) => columns.map((x) => quote(cell(r, x.key))))].map((l) => l.join(",")).join("\r\n");
}

export const isDay = (v: string | null | undefined): v is string => !!v && /^\d{4}-\d{2}-\d{2}$/.test(v);
