"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { deleteDocument, recordDocument } from "@/lib/actions/documents";

const input = "w-full border border-border rounded-md px-3 py-2 text-sm bg-white";
const TYPES: Record<string, string> = { "application/pdf": "pdf", "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };
export type Doc = { id: string; title: string; category: string; expires: string | null; notes: string; state: "expired" | "soon" | "ok" };

export function DocumentManager({ farmId, docs, canManage }: { farmId: string; docs: Doc[]; canManage: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sure, setSure] = useState<string | null>(null);

  async function upload(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget, data = new FormData(form);
    const file = data.get("file") as File;
    if (!TYPES[file.type] || file.size > 10 * 1024 * 1024) return setError("Choose a PDF or picture up to 10 MB.");
    setBusy(true); setError(null);
    const storage = createClient().storage.from("farm-documents");
    const path = `${farmId}/${crypto.randomUUID()}.${TYPES[file.type]}`;
    const up = await storage.upload(path, file, { contentType: file.type });
    if (up.error) { setBusy(false); return setError("The file couldn't be uploaded. Check your permission and connection."); }
    const t = (k: string) => String(data.get(k) ?? "");
    const r = await recordDocument({ title: t("title"), category: t("category"), path, fileName: file.name, issuedOn: t("issued_on"), expiresOn: t("expires_on"), notes: t("notes") });
    if (r.success) { form.reset(); router.refresh(); } else { await storage.remove([path]); setError(r.error); }
    setBusy(false);
  }

  return (
    <div className="space-y-6">
      {error && <p role="alert" className="text-sm font-semibold text-[#C62828]">{error}</p>}
      {canManage && (
        <form onSubmit={upload} className="bg-white border border-border rounded-md p-5 grid sm:grid-cols-3 gap-3">
          <label className="text-xs font-bold">Title<input name="title" required maxLength={120} className={input} /></label>
          <label className="text-xs font-bold">Type<select name="category" className={input}>{["Certificate", "Permit", "Contract", "Insurance", "Land", "Invoice", "Other"].map((c) => <option key={c}>{c}</option>)}</select></label>
          <label className="text-xs font-bold">File (PDF or picture)<input name="file" type="file" required accept={Object.keys(TYPES).join(",")} className={input} /></label>
          <label className="text-xs font-bold">Issued on<input name="issued_on" type="date" className={input} /></label>
          <label className="text-xs font-bold">Expires on (you&apos;ll be reminded)<input name="expires_on" type="date" className={input} /></label>
          <label className="text-xs font-bold">Notes<input name="notes" maxLength={500} className={input} /></label>
          <div><button disabled={busy} className="btn-solid">{busy ? "Uploading…" : "Add document"}</button></div>
        </form>
      )}
      <ul className="bg-white border border-border rounded-md divide-y divide-border">
        {docs.length === 0 && <li className="p-5 text-sm text-ink-soft">No documents yet. Keep permits, land papers, certificates and contracts here.</li>}
        {docs.map((d) => (
          <li key={d.id} className="p-4 flex flex-wrap gap-3 items-center text-sm">
            <span className="flex-1 min-w-[220px]"><b>{d.title}</b><span className="block text-xs text-ink-soft">{d.category}{d.notes && ` · ${d.notes}`}</span></span>
            {d.expires && <span className={d.state === "ok" ? "text-xs text-ink-soft" : "text-xs font-bold text-[#C62828]"}>{d.state === "expired" ? "Expired " : "Expires "}{d.expires}</span>}
            <a href={`/api/documents/${d.id}`} target="_blank" className="font-bold text-green">Open</a>
            {canManage && <button className="text-xs font-bold text-[#C62828]" onClick={async () => {
              if (sure !== d.id) return setSure(d.id);
              const r = await deleteDocument(d.id);
              if (r.success) router.refresh(); else setError(r.error);
            }}>{sure === d.id ? "Confirm delete" : "Delete"}</button>}
          </li>
        ))}
      </ul>
    </div>
  );
}
