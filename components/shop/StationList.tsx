"use client";

import { useState } from "react";
import { formatMoney, toMinor } from "@/lib/cart";
import { etaText, type Station } from "@/lib/delivery";

/** Searchable pickup station list. Without onSelect it is read-only (product page). */
export function StationList({ stations, selected, onSelect }: { stations: Station[]; selected?: string | null; onSelect?: (id: string) => void }) {
  const [query, setQuery] = useState("");
  if (!stations.length) return <p className="text-sm font-semibold">No pickup station in this region can take this order yet.</p>;
  const q = query.trim().toLowerCase();
  const shown = q ? stations.filter((s) => `${s.name} ${s.city} ${s.address} ${s.landmark}`.toLowerCase().includes(q)) : stations;
  return (
    <div>
      {stations.length > 4 && <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search by area, station or landmark" aria-label="Search pickup stations" className="w-full border border-border rounded-md px-3 py-2 text-sm mb-2" />}
      <ul className="space-y-2 max-h-[340px] overflow-y-auto">
        {shown.map((s) => (
          <li key={s.id}>
            <label className={`border rounded-md p-3 flex gap-3 bg-white ${onSelect ? "cursor-pointer" : ""} ${selected === s.id ? "border-green" : "border-border"}`}>
              {onSelect && <input type="radio" name="station" checked={selected === s.id} onChange={() => onSelect(s.id)} className="mt-1" />}
              <span className="flex-1 text-sm">
                <b>{s.name}</b>
                <span className="block">{s.address}, {s.city}{s.landmark && ` (${s.landmark})`}</span>
                <span className="block text-xs text-ink-soft">
                  {s.opening_hours}{s.phone && ` · ${s.phone}`}
                  {s.map_url && <> · <a href={s.map_url} target="_blank" rel="noopener noreferrer" className="text-green font-bold">Map</a></>}
                </span>
                <span className="block text-xs text-ink-soft">Ready {etaText(s.eta_from, s.eta_to)}</span>
              </span>
              <b className="text-sm">{s.fee === 0 ? "Free" : formatMoney(toMinor(s.fee))}</b>
            </label>
          </li>
        ))}
        {shown.length === 0 && <li className="text-sm text-ink-soft">No station matches that.</li>}
      </ul>
    </div>
  );
}
