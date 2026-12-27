"use client";

import { useState, useTransition } from "react";
import { saveCommerceSettings } from "@/lib/actions/commerce-settings";

const input = "w-full border border-border rounded-md px-3.5 py-2.5 text-sm focus:outline-none focus:border-green bg-white";
const label = "text-xs font-bold block mb-1.5";

export function CommerceSettingsForm({ initial }: { initial: Record<string, string> }) {
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const field = (k: string) => ({ id: k, name: k, defaultValue: initial[k] ?? "", maxLength: 600, className: input });

  return (
    <form
      className="bg-white border border-border rounded-md p-6 mt-8 max-w-[760px] space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        const data = new FormData(e.currentTarget);
        setMsg(null);
        start(async () => {
          const r = await saveCommerceSettings(data);
          setMsg(r.success ? { ok: true, text: "Shop settings saved." } : { ok: false, text: r.error });
        });
      }}
    >
      <h3 className="text-sm font-extrabold">Shop: delivery and pickup</h3>
      <div><label htmlFor="commerce.delivery_fee" className={label}>Delivery fee (GHS, one flat fee; empty means free)</label><input {...field("commerce.delivery_fee")} inputMode="decimal" /></div>
      <div><label htmlFor="commerce.delivery_areas" className={label}>Where you deliver</label><textarea {...field("commerce.delivery_areas")} rows={2} /></div>
      <div><label htmlFor="commerce.pickup_address" className={label}>Pickup address</label><textarea {...field("commerce.pickup_address")} rows={2} /></div>
      <div><label htmlFor="commerce.pickup_hours" className={label}>Pickup hours</label><input {...field("commerce.pickup_hours")} /></div>
      <button type="submit" disabled={pending} className="btn-solid disabled:opacity-60">Save shop settings</button>
      {msg && <p role="status" className={`text-sm font-semibold ${msg.ok ? "text-green" : "text-[#C62828]"}`}>{msg.text}</p>}
    </form>
  );
}
