"use client";

import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

/** "Check out as guest": a temporary account in this browser, no sign-up. */
export function GuestStart() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function go() {
    setBusy(true); setError(null);
    const { error } = await createClient().auth.signInAnonymously();
    if (error) {
      setBusy(false);
      return setError(error.status === 429 ? "Too many guest checkouts from this connection. Try again later or sign in." : "Guest checkout isn't available right now. Please sign in or create an account.");
    }
    router.refresh();
  }
  return (
    <div className="grid sm:grid-cols-2 gap-5 max-w-[720px] mx-auto">
      <div className="border border-border rounded-md p-6 bg-white">
        <h2 className="text-base font-extrabold mb-1">Check out as a guest</h2>
        <p className="text-sm text-ink-soft mb-4">No sign-up. We&apos;ll email you a link to track your order.</p>
        <button className="btn-solid w-full justify-center" disabled={busy} onClick={go}>{busy ? "Please wait…" : "Continue as guest"}</button>
        {error && <p role="alert" className="text-sm font-semibold text-[#C62828] mt-3">{error}</p>}
      </div>
      <div className="border border-border rounded-md p-6 bg-surface">
        <h2 className="text-base font-extrabold mb-1">Have an account?</h2>
        <p className="text-sm text-ink-soft mb-4">Use your saved addresses and see your order history.</p>
        <Link href="/login?next=/checkout" className="btn-outline w-full justify-center">Sign in</Link>
        <Link href="/register" className="block text-center text-xs font-bold text-green mt-3">Create an account</Link>
      </div>
    </div>
  );
}
