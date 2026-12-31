// Retries anything not sent at the time. Vercel Cron sends "Authorization: Bearer $CRON_SECRET".
import { NextResponse } from "next/server";
import { dispatchMessages, sendReminders } from "@/lib/messaging";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) return NextResponse.json({ ok: false }, { status: 401 });
  return NextResponse.json({ ok: true, reminders: await sendReminders(), sent: await dispatchMessages(50) });
}
