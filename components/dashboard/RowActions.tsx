"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { clearError, deleteEnquiry, setHandled } from "@/lib/actions/contact";

export function EnquiryActions({ id, handled }: { id: string; handled: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [sure, setSure] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const run = (f: () => Promise<{ success: true } | { success: false; error: string }>) => start(async () => { const r = await f(); if (r.success) router.refresh(); else setError(r.error); });
  return (
    <div className="flex gap-3 items-center text-xs font-bold">
      <button disabled={pending} className="text-green" onClick={() => run(() => setHandled(id, !handled))}>{handled ? "Reopen" : "Mark handled"}</button>
      <button disabled={pending} className="text-[#C62828]" onClick={() => (sure ? run(() => deleteEnquiry(id)) : setSure(true))}>{sure ? "Confirm delete" : "Delete"}</button>
      {error && <span role="alert" className="text-[#C62828]">{error}</span>}
    </div>
  );
}

export function ClearError({ id }: { id: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  return (
    <span className="text-xs font-bold">
      <button disabled={pending} className="text-green" onClick={() => start(async () => { const r = await clearError(id); if (r.success) router.refresh(); else setError(r.error); })}>Clear</button>
      {error && <span role="alert" className="text-[#C62828] ml-2">{error}</span>}
    </span>
  );
}
