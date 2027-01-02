"use client";

import { useState, useTransition } from "react";
import { deleteAddress, saveAddress } from "@/lib/actions/addresses";
import { GHANA_REGIONS, type Address } from "@/lib/delivery";

const input = "w-full border border-border rounded-md px-3 py-2.5 text-sm focus:outline-none focus:border-green bg-white";
const label = "text-xs font-bold block mb-1";

/** Used at checkout (pick one) and on My account (manage them). */
export function AddressBook({ initial, selected, onSelect, needEmail = false }: { initial: Address[]; selected?: string; onSelect?: (a: Address | null) => void; needEmail?: boolean }) {
  const [list, setList] = useState(initial);
  const [editing, setEditing] = useState<Address | "new" | null>(initial.length ? null : "new");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const current = editing === "new" ? null : editing;

  function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const t = (k: string) => String(f.get(k) ?? "");
    const values = { full_name: t("full_name"), phone: t("phone"), phone2: t("phone2"), region: t("region"), city: t("city"), address: t("address"), email: t("email"), landmark: t("landmark"), is_default: f.get("is_default") === "on" };
    setError(null);
    start(async () => {
      const r = await saveAddress(current?.id ?? null, values);
      if (!r.success) return setError(r.error);
      setList((l) => {
        const others = r.address.is_default ? l.map((a) => ({ ...a, is_default: false })) : l;
        return current ? others.map((a) => (a.id === r.address.id ? r.address : a)) : [...others, r.address];
      });
      setEditing(null);
      onSelect?.(r.address);
    });
  }

  const remove = (id: string) => start(async () => {
    const r = await deleteAddress(id);
    if (!r.success) return setError(r.error);
    setList((l) => l.filter((a) => a.id !== id));
    if (selected === id) onSelect?.(null);
  });

  const field = (name: keyof Address, text: string, props: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <div><label className={label} htmlFor={name}>{text}</label><input id={name} name={name} defaultValue={String(current?.[name] ?? "")} className={input} {...props} /></div>
  );

  return (
    <div className="space-y-3">
      {error && <p role="alert" className="text-sm font-semibold text-[#C62828]">{error}</p>}
      {!editing && list.map((a) => (
        <div key={a.id} className={`border rounded-md p-4 flex gap-3 bg-white ${selected === a.id ? "border-green" : "border-border"}`}>
          {onSelect && <input type="radio" name="address-choice" aria-label={`Deliver to ${a.full_name}, ${a.address}`} checked={selected === a.id} onChange={() => onSelect(a)} className="mt-1" />}
          <div className="flex-1 text-sm">
            <p className="font-extrabold">{a.full_name} {a.is_default && <span className="text-[11px] text-green">Default</span>}</p>
            <p>{a.address}{a.landmark && `, ${a.landmark}`}, {a.city}, {a.region}</p>
            <p className="text-ink-soft">{a.phone}{a.phone2 && ` / ${a.phone2}`}</p>
          </div>
          <div className="text-xs font-bold flex flex-col gap-2 items-end">
            <button type="button" className="text-green" onClick={() => setEditing(a)}>Edit</button>
            <button type="button" className="text-ink-soft" disabled={pending} onClick={() => remove(a.id)}>Delete</button>
          </div>
        </div>
      ))}
      {editing ? (
        <form key={current?.id ?? "new"} onSubmit={submit} className="border border-border rounded-md p-4 bg-white space-y-3">
          <div className="grid sm:grid-cols-2 gap-3">
            {field("full_name", "Full name", { required: true, maxLength: 80, autoComplete: "name" })}
            {field("phone", "Phone number", { required: true, type: "tel", maxLength: 20, placeholder: "024 123 4567" })}
            {field("phone2", "Additional phone (optional)", { type: "tel", maxLength: 20 })}
            <div><label className={label} htmlFor="region">Region</label>
              <select id="region" name="region" required defaultValue={current?.region ?? "Greater Accra"} className={input}>{GHANA_REGIONS.map((r) => <option key={r}>{r}</option>)}</select></div>
            {field("city", "City or area", { required: true, maxLength: 60 })}
            {field("landmark", "Landmark or GhanaPost GPS (optional)", { maxLength: 120 })}
          </div>
          {field("address", "Street address, house number", { required: true, minLength: 5, maxLength: 300 })}
          {field("email", needEmail ? "Email for your receipt and tracking link" : "Receipt email (optional, if different from your account)", { type: "email", required: needEmail, maxLength: 160, autoComplete: "email" })}
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="is_default" defaultChecked={current?.is_default ?? false} /> Use as my default</label>
          <div className="flex gap-3">
            <button disabled={pending} className="btn-solid">{pending ? "Saving…" : "Save address"}</button>
            {list.length > 0 && <button type="button" className="btn-outline" onClick={() => setEditing(null)}>Cancel</button>}
          </div>
        </form>
      ) : <button type="button" className="text-sm font-bold text-green" onClick={() => setEditing("new")}>+ Add a new address</button>}
    </div>
  );
}
