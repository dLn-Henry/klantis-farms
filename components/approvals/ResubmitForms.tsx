"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { AlertCircle, Loader2 } from "lucide-react";
import { resubmitHarvest, resubmitVetReport } from "@/lib/actions/approvals";

type Result = { success: true } | { success: false; error: string };

function Shell({ note, onSubmit, children }: { note: string; onSubmit: (f: FormData) => Promise<Result>; children: React.ReactNode }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState("");
  return (
    <form
      action={(f) => { setError(""); start(async () => { const r = await onSubmit(f); if (!r.success) setError(r.error); else router.refresh(); }); }}
      className="bg-white border border-border rounded-md p-5 mt-6 space-y-4"
    >
      <div className="bg-[#FFF4E0] border border-[#F0D9A8] rounded-md px-4 py-3">
        <p className="text-xs font-bold uppercase tracking-wide text-[#B4801F]">Changes requested</p>
        <p className="text-sm mt-1 whitespace-pre-wrap">{note || "The reviewer asked you to update this."}</p>
      </div>
      {children}
      {error && <p role="alert" className="flex gap-2 text-sm font-semibold text-[#C62828]"><AlertCircle size={16} className="flex-shrink-0 mt-0.5" /> {error}</p>}
      <button type="submit" disabled={pending} className="btn-solid disabled:opacity-60">{pending && <Loader2 size={14} className="animate-spin" />} Update and resubmit</button>
    </form>
  );
}

const field = "w-full border border-border rounded-md px-3 py-2 text-sm";
const label = "block text-xs font-bold text-ink-soft uppercase tracking-wide mb-1";

export function VetResubmitForm({ id, note, initial }: { id: string; note: string; initial: { reason: string; findings: string; diagnosis: string; treatmentPlan: string } }) {
  return (
    <Shell note={note} onSubmit={(f) => resubmitVetReport(id, f)}>
      <div><label className={label} htmlFor="reason">Reason for visit</label><textarea id="reason" name="reason" defaultValue={initial.reason} rows={2} required className={field} /></div>
      <div><label className={label} htmlFor="findings">Findings</label><textarea id="findings" name="findings" defaultValue={initial.findings} rows={4} required className={field} /></div>
      <div><label className={label} htmlFor="diagnosis">Diagnosis</label><textarea id="diagnosis" name="diagnosis" defaultValue={initial.diagnosis} rows={2} className={field} /></div>
      <div><label className={label} htmlFor="treatmentPlan">Treatment plan</label><textarea id="treatmentPlan" name="treatmentPlan" defaultValue={initial.treatmentPlan} rows={3} className={field} /></div>
    </Shell>
  );
}

export function HarvestResubmitForm({ id, note, initial }: { id: string; note: string; initial: { harvestDate: string; quantity: number; unit: string; qualityGrade: string; destination: string } }) {
  return (
    <Shell note={note} onSubmit={(f) => resubmitHarvest(id, f)}>
      <div className="grid sm:grid-cols-2 gap-4">
        <div><label className={label} htmlFor="harvestDate">Harvest date</label><input id="harvestDate" name="harvestDate" type="date" defaultValue={initial.harvestDate} required className={field} /></div>
        <div><label className={label} htmlFor="quantity">Quantity</label><input id="quantity" name="quantity" type="number" step="any" min="0" defaultValue={initial.quantity} required className={field} /></div>
        <div><label className={label} htmlFor="unit">Unit</label><input id="unit" name="unit" defaultValue={initial.unit} required className={field} /></div>
        <div><label className={label} htmlFor="qualityGrade">Quality grade</label><input id="qualityGrade" name="qualityGrade" defaultValue={initial.qualityGrade} className={field} /></div>
        <div className="sm:col-span-2"><label className={label} htmlFor="destination">Destination</label><input id="destination" name="destination" defaultValue={initial.destination} className={field} /></div>
      </div>
    </Shell>
  );
}
