"use client";

import { useState } from "react";
import { createClient } from "@/lib/supabase/client";

/** Turns a guest into a real account, keeping their orders. */
export function SaveAccount() {
  const [email, setEmail] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <form className="bg-mist border border-border rounded-md p-4 mb-5 print:hidden"
      onSubmit={async (e) => {
        e.preventDefault(); setBusy(true);
        const { error } = await createClient().auth.updateUser({ email }, { emailRedirectTo: `${window.location.origin}/reset-password` });
        setBusy(false);
        setMsg(error ? "We couldn't use that email. If you already have an account, sign in instead." : "Check your email and follow the link to set your password.");
      }}>
      <p className="text-sm font-extrabold">You&apos;re ordering as a guest</p>
      <p className="text-xs text-ink-soft mb-2">Add your email to keep these orders if you change phone or clear your browser.</p>
      <div className="flex flex-wrap gap-2">
        <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} aria-label="Email" placeholder="you@example.com" className="border border-border rounded-md px-3 py-2 text-sm bg-white flex-1 min-w-[200px]" />
        <button disabled={busy} className="btn-solid">Create my account</button>
      </div>
      {msg && <p role="status" className="text-sm font-semibold mt-2">{msg}</p>}
    </form>
  );
}
