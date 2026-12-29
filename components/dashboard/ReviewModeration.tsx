"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { moderateReview } from "@/lib/actions/reviews";

export function ReviewModeration({ id, hidden, reply }: { id: string; hidden: boolean; reply: string }) {
  const router = useRouter();
  const [text, setText] = useState(reply);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const save = (hide: boolean) => start(async () => { setError(null); const r = await moderateReview(id, hide, text); if (r.success) router.refresh(); else setError(r.error); });
  return (
    <div className="flex flex-wrap gap-2 mt-2">
      <input value={text} maxLength={500} onChange={(e) => setText(e.target.value)} placeholder="Public reply" aria-label="Public reply" className="flex-1 min-w-[220px] border border-border rounded-md px-3 py-2 text-sm" />
      <button disabled={pending} className="btn-solid" onClick={() => save(hidden)}>Save reply</button>
      <button disabled={pending} className="btn-outline" onClick={() => save(!hidden)}>{hidden ? "Show" : "Hide"}</button>
      {error && <p role="alert" className="w-full text-xs font-semibold text-[#C62828]">{error}</p>}
    </div>
  );
}
