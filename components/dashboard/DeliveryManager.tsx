"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { deleteDeliveryPlace, saveDeliveryPlace, saveFreeDelivery } from "@/lib/actions/delivery";
import { FEE_KEYS, GHANA_REGIONS, SIZES } from "@/lib/delivery";

type Row = Record<string, string | number | boolean | null> & { id: string };
type Kind = "pickup_stations" | "delivery_zones";

const input = "w-full border border-border rounded-md px-3 py-2 text-sm focus:outline-none focus:border-green bg-white";
const label = "text-xs font-bold block mb-1";
const val = (r: Row | null, k: string, d = "") => (r?.[k] === null || r?.[k] === undefined ? d : String(r[k]));

export function DeliveryManager({ stations, zones, freeOver, cod, codMax, returnDays, codGuests }: { stations: Row[]; zones: Row[]; freeOver: number | null; cod: boolean; codMax: number | null; returnDays: number; codGuests: boolean }) {
  const router = useRouter();
  const [tab, setTab] = useState<Kind>("pickup_stations");
  const [editing, setEditing] = useState<Row | "new" | null>(null);
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const station = tab === "pickup_stations";
  const rows = station ? stations : zones;
  const current = editing === "new" ? null : editing;

  const run = (f: () => Promise<{ success: true } | { success: false; error: string }>) => start(async () => {
    setError(null);
    const r = await f();
    if (r.success) { setEditing(null); router.refresh(); } else setError(r.error);
  });

  return (
    <div className="space-y-6">
      <form className="bg-white border border-border rounded-md p-5 flex flex-wrap items-end gap-3"
        onSubmit={(e) => { e.preventDefault(); const f = new FormData(e.currentTarget); run(() => saveFreeDelivery(f)); }}>
        <div>
          <label htmlFor="free_over" className={label}>Free delivery for orders of at least (GHS)</label>
          <input id="free_over" name="free_over" inputMode="decimal" defaultValue={freeOver ?? ""} placeholder="Empty = never free" className={input} />
        </div>
        <label className="flex items-center gap-2 text-sm py-2"><input type="checkbox" name="cod_enabled" defaultChecked={cod} /> Allow pay on delivery</label>
        <label className="flex items-center gap-2 text-sm py-2"><input type="checkbox" name="cod_guests" defaultChecked={codGuests} /> …also for guests (riskier)</label>
        <div><label htmlFor="cod_max" className={label}>Pay on delivery up to (GHS)</label><input id="cod_max" name="cod_max" inputMode="decimal" defaultValue={codMax ?? ""} placeholder="Empty = no limit" className={input} /></div>
        <div><label htmlFor="return_days" className={label}>Return period (days, 0 = none)</label><input id="return_days" name="return_days" type="number" min={0} max={90} defaultValue={returnDays} className={input} /></div>
        <button disabled={pending} className="btn-outline">Save</button>
      </form>

      <div className="flex flex-wrap justify-between gap-3">
        <div role="tablist" className="flex gap-2">
          {([["pickup_stations", `Pickup stations (${stations.length})`], ["delivery_zones", `Door delivery zones (${zones.length})`]] as const).map(([k, t]) => (
            <button key={k} role="tab" aria-selected={tab === k} onClick={() => { setTab(k); setEditing(null); setError(null); }}
              className={tab === k ? "btn-solid" : "btn-outline"}>{t}</button>
          ))}
        </div>
        <button className="btn-solid" onClick={() => { setEditing("new"); setError(null); }}>{station ? "Add station" : "Add zone"}</button>
      </div>

      {error && <p role="alert" className="text-sm font-semibold text-[#C62828]">{error}</p>}

      {editing && (
        <form key={`${tab}-${current?.id ?? "new"}`} className="bg-white border border-border rounded-md p-5 space-y-4"
          onSubmit={(e) => { e.preventDefault(); const f = new FormData(e.currentTarget); run(() => saveDeliveryPlace(tab, current?.id ?? null, f)); }}>
          <h3 className="text-sm font-extrabold">{current ? "Edit" : "New"} {station ? "pickup station" : "door delivery zone"}</h3>
          <div className="grid sm:grid-cols-3 gap-3">
            {station && <div><label className={label} htmlFor="name">Station name</label><input id="name" name="name" required maxLength={80} defaultValue={val(current, "name")} className={input} /></div>}
            <div><label className={label} htmlFor="region">Region</label>
              <select id="region" name="region" required defaultValue={val(current, "region", "Greater Accra")} className={input}>{GHANA_REGIONS.map((r) => <option key={r}>{r}</option>)}</select></div>
            <div><label className={label} htmlFor="city">{station ? "City or area" : "City or area (empty = rest of region)"}</label>
              <input id="city" name="city" required={station} maxLength={60} defaultValue={val(current, "city")} className={input} /></div>
          </div>
          {station && (
            <div className="grid sm:grid-cols-2 gap-3">
              <div><label className={label} htmlFor="address">Address</label><input id="address" name="address" required minLength={5} maxLength={300} defaultValue={val(current, "address")} className={input} /></div>
              <div><label className={label} htmlFor="landmark">Landmark</label><input id="landmark" name="landmark" maxLength={120} defaultValue={val(current, "landmark")} className={input} /></div>
              <div><label className={label} htmlFor="phone">Station phone</label><input id="phone" name="phone" maxLength={20} defaultValue={val(current, "phone")} className={input} /></div>
              <div><label className={label} htmlFor="opening_hours">Opening hours</label><input id="opening_hours" name="opening_hours" maxLength={200} defaultValue={val(current, "opening_hours")} className={input} /></div>
              <div className="sm:col-span-2"><label className={label} htmlFor="map_url">Map link</label><input id="map_url" name="map_url" type="url" maxLength={500} placeholder="https://" defaultValue={val(current, "map_url")} className={input} /></div>
            </div>
          )}
          <fieldset>
            <legend className={label}>Fee by parcel size (GHS). Leave a size empty if you can&apos;t carry it.</legend>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {FEE_KEYS.map((k, i) => <div key={k}><label className={label} htmlFor={k}>{SIZES[i]}</label><input id={k} name={k} required={i === 0} inputMode="decimal" defaultValue={val(current, k)} className={input} /></div>)}
            </div>
          </fieldset>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 items-end">
            <div><label className={label} htmlFor="min_days">Fastest (days)</label><input id="min_days" name="min_days" type="number" min={0} max={60} required defaultValue={val(current, "min_days", "1")} className={input} /></div>
            <div><label className={label} htmlFor="max_days">Slowest (days)</label><input id="max_days" name="max_days" type="number" min={0} max={60} required defaultValue={val(current, "max_days", "3")} className={input} /></div>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="is_active" defaultChecked={current ? !!current.is_active : true} /> Offered to customers</label>
          </div>
          <div className="flex gap-3"><button disabled={pending} className="btn-solid">Save</button><button type="button" className="btn-outline" onClick={() => setEditing(null)}>Cancel</button></div>
        </form>
      )}

      <div className="bg-white border border-border rounded-md overflow-x-auto">
        {rows.length === 0 ? <p className="p-6 text-sm text-ink-soft">{station ? "No pickup stations yet. Add your farm gate or a partner shop." : "No door delivery zones yet."}</p> : (
          <table className="w-full text-sm">
            <thead><tr className="text-left text-xs text-ink-soft border-b border-border">
              {[station ? "Station" : "Zone", ...SIZES, "Days", "Status", ""].map((h) => <th key={h} className="px-4 py-3">{h}</th>)}
            </tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id} className="border-b border-border last:border-0">
                  <td className="px-4 py-3"><b>{station ? r.name : r.city || "Rest of region"}</b><span className="block text-xs text-ink-soft">{station ? `${r.city}, ${r.region}` : r.region}</span></td>
                  {FEE_KEYS.map((k) => <td key={k} className="px-4 py-3">{r[k] === null ? "no" : Number(r[k]).toFixed(2)}</td>)}
                  <td className="px-4 py-3 whitespace-nowrap">{String(r.min_days)} to {String(r.max_days)}</td>
                  <td className="px-4 py-3">{r.is_active ? "Offered" : "Off"}</td>
                  <td className="px-4 py-3 whitespace-nowrap text-right">
                    <button className="text-green font-bold mr-3" onClick={() => { setEditing(r); setError(null); }}>Edit</button>
                    <button className="text-[#C62828] font-bold" disabled={pending}
                      onClick={(e) => { const b = e.currentTarget; if (b.dataset.sure) run(() => deleteDeliveryPlace(tab, r.id)); else { b.dataset.sure = "1"; b.textContent = "Confirm delete"; } }}>Delete</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
