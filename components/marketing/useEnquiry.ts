"use client";

import { useState, useTransition } from "react";
import { sendEnquiry } from "@/lib/actions/contact";

export function useEnquiry(thanks: string) {
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const submit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = e.currentTarget, data = new FormData(form);
    setMsg(null);
    start(async () => {
      try {
        const r = await sendEnquiry(data);
        if (r.success) form.reset();
        setMsg(r.success ? { ok: true, text: thanks } : { ok: false, text: r.error });
      } catch {
        setMsg({ ok: false, text: "We couldn't send that. Check your connection and try again." });
      }
    });
  };
  return { pending, msg, submit };
}
