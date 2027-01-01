"use client";

import { ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { useEnquiry } from "@/components/marketing/useEnquiry";

const input = "w-full border border-border rounded-lg px-3.5 py-3 text-sm focus:outline-none focus:border-green";
const label = "text-xs font-bold block mb-1.5";

export function ContactForm() {
  const { pending, msg, submit } = useEnquiry("Thank you. Your message has reached the farm.");
  return (
    <form onSubmit={submit}>
      <input type="hidden" name="kind" value="Enquiry" />
      <input name="website" tabIndex={-1} autoComplete="off" aria-hidden="true" className="hidden" />
      <div className="grid sm:grid-cols-2 gap-4.5 mb-4.5">
        <div><label className={label} htmlFor="name">Full name</label><input id="name" name="name" required maxLength={80} autoComplete="name" className={input} /></div>
        <div><label className={label} htmlFor="phone">Phone number</label><input id="phone" name="phone" type="tel" maxLength={30} autoComplete="tel" placeholder="+233 ..." className={input} /></div>
      </div>
      <div className="mb-4.5"><label className={label} htmlFor="email">Email address (or leave a phone number)</label><input id="email" name="email" type="email" maxLength={160} autoComplete="email" className={input} /></div>
      <div className="mb-4.5"><label className={label} htmlFor="subject">Subject</label><input id="subject" name="subject" maxLength={120} placeholder="e.g. Bulk order enquiry" className={input} /></div>
      <div className="mb-4.5"><label className={label} htmlFor="message">Message</label><textarea id="message" name="message" required minLength={5} maxLength={2000} rows={5} className={input} /></div>
      <Button type="submit">{pending ? "Sending…" : "Send message"} <ArrowRight size={15} /></Button>
      {msg && <p role="status" className={`text-sm font-semibold mt-3 ${msg.ok ? "text-green" : "text-[#C62828]"}`}>{msg.text}</p>}
    </form>
  );
}
