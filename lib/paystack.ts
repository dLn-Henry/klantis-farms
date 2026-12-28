// SERVER ONLY. Talks to Paystack with the secret key. Nothing here is ever sent to the browser.
import { parseVerifyResponse, type VerifiedTransaction } from "@/lib/commerce";

const BASE = "https://api.paystack.co";
export class PaystackError extends Error {}

type Deps = { fetchImpl?: typeof fetch; secret?: string };

async function call(path: string, init: RequestInit, deps: Deps): Promise<unknown> {
  const secret = deps.secret ?? process.env.PAYSTACK_SECRET_KEY;
  if (!secret) throw new PaystackError("Payments aren't configured.");
  const f = deps.fetchImpl ?? fetch;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 10_000);
  try {
    const res = await f(`${BASE}${path}`, { ...init, signal: ctrl.signal, cache: "no-store", headers: { Authorization: `Bearer ${secret}`, "Content-Type": "application/json", ...(init.headers ?? {}) } });
    const json = await res.json().catch(() => null);
    if (!res.ok || !json) throw new PaystackError("The payment provider couldn't be reached. Please try again.");
    return json;
  } catch (e) {
    if (e instanceof PaystackError) throw e;
    throw new PaystackError("The payment provider couldn't be reached. Please try again.");
  } finally { clearTimeout(timer); }
}

export function isPaymentsConfigured(): boolean {
  return !!process.env.PAYSTACK_SECRET_KEY && !!process.env.SUPABASE_SERVICE_ROLE_KEY;
}

/** Online ordering is only offered when a payment can be started AND the customer can be sent back. */
export function isCheckoutReady(): boolean {
  return isPaymentsConfigured() && /^https?:\/\//.test(process.env.NEXT_PUBLIC_SITE_URL ?? "");
}

export async function initializeTransaction(
  p: { email: string; amountMinor: number; reference: string; callbackUrl: string; currency?: string; channels?: string[] },
  deps: Deps = {},
): Promise<{ authorizationUrl: string }> {
  const json = (await call("/transaction/initialize", {
    method: "POST",
    body: JSON.stringify({ email: p.email, amount: p.amountMinor, currency: p.currency ?? "GHS", reference: p.reference, callback_url: p.callbackUrl, channels: p.channels }),
  }, deps)) as { status?: unknown; data?: { authorization_url?: unknown } };
  const url = json?.data?.authorization_url;
  if (json?.status !== true || typeof url !== "string") throw new PaystackError("The payment provider didn't return a payment page.");
  let host = "";
  try { const u = new URL(url); if (u.protocol !== "https:") throw new Error("not https"); host = u.hostname; } catch { throw new PaystackError("The payment provider returned an invalid payment page."); }
  if (!(host === "paystack.com" || host.endsWith(".paystack.com"))) throw new PaystackError("The payment provider returned an unexpected payment page.");
  return { authorizationUrl: url };
}

export async function verifyTransaction(reference: string, deps: Deps = {}): Promise<VerifiedTransaction | null> {
  const json = await call(`/transaction/verify/${encodeURIComponent(reference)}`, { method: "GET" }, deps);
  return parseVerifyResponse(json);
}
