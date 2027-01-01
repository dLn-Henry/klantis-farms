"use client";

import { useEnquiry } from "@/components/marketing/useEnquiry";

export function NewsletterForm({ light = false }: { light?: boolean }) {
  const { pending, msg, submit } = useEnquiry("Thank you. You're on the list.");
  return (
    <form className="w-full sm:w-auto flex-shrink-0" onSubmit={submit}>
      <input type="hidden" name="kind" value="Newsletter" />
      <input name="website" tabIndex={-1} autoComplete="off" aria-hidden="true" className="hidden" />
      <div className={light ? "space-y-2.5" : "flex gap-2.5"}>
        <input type="email" name="email" required maxLength={160} aria-label="Email address" placeholder="Enter your email"
          className={light ? "w-full border border-border rounded-lg px-3.5 py-3 text-sm focus:outline-none focus:border-green" : "bg-white/10 border border-white/20 text-white placeholder:text-[#9DB3A6] rounded-md px-4 py-3 text-[13.5px] w-full sm:w-60"} />
        <button type="submit" disabled={pending} className={light ? "btn-solid w-full justify-center" : "bg-gold text-forest font-extrabold text-sm px-5 py-3 rounded-md whitespace-nowrap"}>Subscribe</button>
      </div>
      {msg && <p role="status" className={`text-sm font-semibold mt-2 ${light ? (msg.ok ? "text-green" : "text-[#C62828]") : "text-white"}`}>{msg.text}</p>}
    </form>
  );
}
