// Downloads a report as CSV or Excel.
import { NextResponse } from "next/server";
import { buildXlsx } from "@/lib/xlsx";
import { REPORTS, cell, toCsv } from "@/lib/reports";
import { runReport } from "@/lib/data/repositories/reports";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: Request) {
  const q = new URL(request.url).searchParams;
  const def = REPORTS.find((r) => r.id === q.get("report"));
  if (!def) return NextResponse.json({ error: "Unknown report." }, { status: 404 });
  const rows = await runReport(def, q.get("from"), q.get("to"));
  if (!rows) return NextResponse.json({ error: "You don't have access to this report." }, { status: 403 });
  const name = `${def.id}-${new Date().toISOString().slice(0, 10)}`;
  const headers = (type: string, ext: string) => ({ "Content-Type": type, "Content-Disposition": `attachment; filename="${name}.${ext}"`, "Cache-Control": "no-store" });

  if (q.get("format") !== "xlsx") return new NextResponse(toCsv(def.columns, rows), { headers: headers("text/csv; charset=utf-8", "csv") });

  const file = buildXlsx(def.title, def.columns.map((c) => c.label), rows.map((r) => def.columns.map((c) => cell(r, c.key))));
  return new NextResponse(Buffer.from(file), { headers: headers("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "xlsx") });
}
