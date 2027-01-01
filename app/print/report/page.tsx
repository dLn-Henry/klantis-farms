import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PrintButton } from "@/components/shop/PrintButton";
import { REPORTS, cell, isDay } from "@/lib/reports";
import { MAX_ROWS, runReport } from "@/lib/data/repositories/reports";

export const metadata: Metadata = { title: "Report", robots: { index: false } };
export const dynamic = "force-dynamic";

export default async function PrintReport(
  props: { searchParams: Promise<{ report?: string; from?: string; to?: string }> }
) {
  const searchParams = await props.searchParams;
  const def = REPORTS.find((r) => r.id === searchParams.report);
  const rows = def ? await runReport(def, searchParams.from, searchParams.to) : null;
  if (!def || !rows) notFound();
  const range = def.dated && (isDay(searchParams.from) || isDay(searchParams.to)) ? `${searchParams.from || "start"} to ${searchParams.to || "today"}` : "all dates";
  return (
    <main className="p-6 bg-white text-black text-xs">
      <div className="mb-4"><PrintButton label="Print or save as PDF" /></div>
      <h1 className="text-lg font-extrabold">{def.title}</h1>
      <p className="mb-3">{def.dated ? range : "As of today"} · {rows.length} rows{rows.length === MAX_ROWS ? " (cut off: choose a shorter period)" : ""}</p>
      <table className="w-full border-collapse">
        <thead><tr>{def.columns.map((c) => <th key={c.key} className="text-left border-b border-black p-1">{c.label}</th>)}</tr></thead>
        <tbody>{rows.map((r, i) => <tr key={i} className="break-inside-avoid">{def.columns.map((c) => <td key={c.key} className="border-b border-black/20 p-1">{cell(r, c.key)}</td>)}</tr>)}</tbody>
      </table>
    </main>
  );
}
