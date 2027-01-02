"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { deletePage, savePage } from "@/lib/actions/pages";
import { MarkdownBody } from "@/components/content/MarkdownBody";
import { blanks, pageHref } from "@/lib/pages";

const input = "w-full border border-border rounded-md px-3 py-2 text-sm bg-white";
export type EditablePage = { id: string; slug: string; title: string; body: string; published: boolean; footer: boolean; versions: { id: string; title: string; body: string; at: string }[] };

export function PageEditor({ pages }: { pages: EditablePage[] }) {
  const router = useRouter();
  const [selected, setSelected] = useState<string | null>(pages[0]?.id ?? null);
  const page = pages.find((p) => p.id === selected) ?? null;
  const [draft, setDraft] = useState({ title: page?.title ?? "", body: page?.body ?? "", footer: page?.footer ?? true });
  const [preview, setPreview] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  const dirty = draft.title !== (page?.title ?? "") || draft.body !== (page?.body ?? "") || draft.footer !== (page?.footer ?? true);
  const todo = blanks(draft.body);

  function open(p: EditablePage | null) {
    if (dirty && !window.confirm("Discard your unsaved changes?")) return;
    setSelected(p?.id ?? null); setDraft({ title: p?.title ?? "", body: p?.body ?? "", footer: p?.footer ?? true }); setMsg(null); setPreview(false);
  }
  const save = (publish: boolean) => start(async () => {
    const r = await savePage(page?.id ?? null, { ...draft, publish });
    if (!r.success) return setMsg({ ok: false, text: r.error });
    setSelected(r.id); setMsg({ ok: true, text: publish ? "Published." : "Saved. Visitors can't see it." }); router.refresh();
  });

  return (
    <div className="grid lg:grid-cols-[230px_1fr] gap-6 items-start">
      <nav className="bg-white border border-border rounded-md divide-y divide-border">
        {pages.map((p) => (
          <button key={p.id} onClick={() => open(p)} className={`w-full text-left px-4 py-3 text-sm ${p.id === selected ? "bg-mist font-extrabold" : ""}`}>
            {p.title}<span className={`block text-[11px] ${p.published ? "text-green" : "text-ink-soft"}`}>{p.published ? "Published" : "Draft"}</span>
          </button>
        ))}
        <button onClick={() => open(null)} className="w-full text-left px-4 py-3 text-sm font-bold text-green">+ New page</button>
      </nav>

      <div className="bg-white border border-border rounded-md p-5 space-y-3">
        <label className="block text-xs font-bold">Title<input value={draft.title} maxLength={100} onChange={(e) => setDraft({ ...draft, title: e.target.value })} className={input} /></label>
        <div className="flex gap-2">
          <button className={preview ? "btn-outline" : "btn-solid"} onClick={() => setPreview(false)}>Write</button>
          <button className={preview ? "btn-solid" : "btn-outline"} onClick={() => setPreview(true)}>Preview</button>
        </div>
        {preview ? <div className="legal-prose border border-border rounded-md p-4"><MarkdownBody markdown={draft.body} /></div> : (
          <textarea value={draft.body} onChange={(e) => setDraft({ ...draft, body: e.target.value })} rows={20} maxLength={40000} aria-label="Page text" className={`${input} font-mono`} />
        )}
        <p className="text-xs text-ink-soft">## makes a heading, - a list item, **bold**, [link text](/contact).</p>
        {todo.length > 0 && <p className="text-xs font-semibold bg-[#FFF4E0] rounded-md p-3">Fill in before publishing ({todo.length}): {todo.slice(0, 5).join(" ")}{todo.length > 5 ? " …" : ""}</p>}
        <label className="flex gap-2 text-sm"><input type="checkbox" checked={draft.footer} onChange={(e) => setDraft({ ...draft, footer: e.target.checked })} /> Link it in the website footer</label>
        <div className="flex flex-wrap gap-3 items-center">
          <button className="btn-solid" disabled={pending || todo.length > 0} onClick={() => save(true)}>{page?.published ? "Update live page" : "Publish"}</button>
          <button className="btn-outline" disabled={pending} onClick={() => save(false)}>{page?.published ? "Unpublish" : "Save draft"}</button>
          {page?.published && <a href={pageHref(page.slug)} target="_blank" className="text-sm font-bold text-green">View live</a>}
          {page && <button className="text-xs font-bold text-[#C62828] ml-auto" disabled={pending} onClick={() => {
            if (window.confirm(`Delete "${page.title}"?`)) start(async () => { const r = await deletePage(page.id); if (r.success) { setSelected(null); setDraft({ title: "", body: "", footer: true }); router.refresh(); } else setMsg({ ok: false, text: r.error }); });
          }}>Delete</button>}
        </div>
        {msg && <p role="status" className={`text-sm font-semibold ${msg.ok ? "text-green" : "text-[#C62828]"}`}>{msg.text}</p>}
        {!!page?.versions.length && (
          <details className="text-sm"><summary className="text-xs font-bold cursor-pointer">Earlier versions ({page.versions.length})</summary>
            <ul className="mt-2 space-y-1">{page.versions.map((v) => <li key={v.id} className="text-xs flex gap-3"><span>{v.at}</span><button className="font-bold text-green" onClick={() => { setDraft({ ...draft, title: v.title, body: v.body }); setMsg({ ok: true, text: "Loaded into the editor. Save or publish to keep it." }); }}>Load</button></li>)}</ul>
          </details>
        )}
      </div>
    </div>
  );
}
