"use client";

import { useState } from "react";

export function ReportDownloads({ reports }: { reports: { id: string; title: string; dated: boolean }[] }) {
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const query = (id: string) => new URLSearchParams({ report: id, ...(from ? { from } : {}), ...(to ? { to } : {}) }).toString();
  const input = "border border-border rounded-md px-3 py-2 text-sm bg-white";
  return (
    <section className="bg-white border border-border rounded-md p-5 mb-8">
      <h3 className="text-sm font-extrabold mb-3">Download reports</h3>
      <div className="flex flex-wrap gap-3 mb-3">
        <label className="text-xs font-bold">From<br /><input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className={input} /></label>
        <label className="text-xs font-bold">To<br /><input type="date" value={to} onChange={(e) => setTo(e.target.value)} className={input} /></label>
      </div>
      <ul className="divide-y divide-border">
        {reports.map((r) => (
          <li key={r.id} className="py-2.5 flex flex-wrap justify-between gap-3 text-sm">
            <span>{r.title}{!r.dated && <span className="text-xs text-ink-soft"> (current)</span>}</span>
            <span className="flex gap-4 font-bold text-green">
              <a href={`/api/reports?${query(r.id)}&format=xlsx`}>Excel</a>
              <a href={`/api/reports?${query(r.id)}`}>CSV</a>
              <a href={`/print/report?${query(r.id)}`} target="_blank">PDF / Print</a>
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
