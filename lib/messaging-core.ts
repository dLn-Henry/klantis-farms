// Sending customer messages. The database writes them (migration 0032); this only delivers.
export type Message = { id: string; channel: "email" | "sms"; recipient: string; subject: string; body: string };
type Env = Record<string, string | undefined>;

export function configuredChannels(env: Env): ("email" | "sms")[] {
  const out: ("email" | "sms")[] = [];
  if (env.BREVO_API_KEY && env.MAIL_FROM) out.push("email");
  if (env.ARKESEL_API_KEY && env.SMS_SENDER_ID) out.push("sms");
  return out;
}

/** Ghana numbers to the 233XXXXXXXXX form the SMS gateway expects. */
export function smsNumber(phone: string): string {
  const d = phone.replace(/\D/g, "");
  return d.length === 10 && d.startsWith("0") ? `233${d.slice(1)}` : d;
}

/** The database writes {track:TOKEN}; only the server knows the site's address. */
export function withLinks(body: string, site: string | undefined): string {
  return body.replace(/\{track:([a-f0-9]{32})\}/g, `${(site ?? "").replace(/\/+$/, "")}/track/$1`);
}

export function requestFor(m: Message, env: Env): { url: string; headers: Record<string, string>; body: unknown } {
  return m.channel === "email"
    ? {
        url: "https://api.brevo.com/v3/smtp/email", headers: { "api-key": env.BREVO_API_KEY! },
        body: { sender: { email: env.MAIL_FROM }, to: [{ email: m.recipient }], subject: m.subject, textContent: withLinks(m.body, env.NEXT_PUBLIC_SITE_URL) },
      }
    : {
        url: "https://sms.arkesel.com/api/v2/sms/send", headers: { "api-key": env.ARKESEL_API_KEY! },
        body: { sender: env.SMS_SENDER_ID, message: m.body, recipients: [smsNumber(m.recipient)] },
      };
}
