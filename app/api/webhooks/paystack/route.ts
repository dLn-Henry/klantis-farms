import { NextResponse } from "next/server";
import { parsePaystackEvent, verifyPaystackSignature } from "@/lib/commerce";
import { settlePaymentByReference } from "@/lib/payments";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_BODY = 200_000;

// Paystack calls this when a payment happens. We do NOT trust the body:
//  1. the signature must match (HMAC-SHA512 of the raw body with our secret key);
//  2. we only read the event name and reference, then ask Paystack directly what the
//     payment really was (status, total, currency);
//  3. the database confirms it only if the figures are exactly what we asked for, and
//     does nothing on a repeat (idempotent).
// 200 = handled or safely ignored (Paystack stops retrying); 401 = bad signature;
// 5xx = a temporary problem, so Paystack retries later.
export async function POST(req: Request) {
  const secret = process.env.PAYSTACK_SECRET_KEY;
  if (!secret || !process.env.SUPABASE_SERVICE_ROLE_KEY) return new NextResponse("Payments are not configured", { status: 503 });

  const raw = await req.text();
  if (raw.length > MAX_BODY) return new NextResponse("Too large", { status: 413 });
  if (!verifyPaystackSignature(raw, req.headers.get("x-paystack-signature"), secret)) return new NextResponse("Invalid signature", { status: 401 });

  const evt = parsePaystackEvent(raw);
  if (!evt || !evt.reference || evt.event !== "charge.success") return NextResponse.json({ ok: true, ignored: true });

  try {
    const result = await settlePaymentByReference(evt.reference);
    return NextResponse.json({ ok: true, result });
  } catch {
    return new NextResponse("Temporary problem, please retry", { status: 503 });
  }
}
