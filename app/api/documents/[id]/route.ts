// A one-minute signed link to a document the person is allowed to read.
import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export async function GET(_: Request, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  const db = createClient();
  const { data } = await db.from("farm_documents").select("storage_path").eq("id", params.id).maybeSingle();
  if (!data) return NextResponse.json({ error: "Not found." }, { status: 404 });
  const { data: link } = await db.storage.from("farm-documents").createSignedUrl(data.storage_path as string, 60);
  return link ? NextResponse.redirect(link.signedUrl) : NextResponse.json({ error: "Couldn't open the file." }, { status: 502 });
}
