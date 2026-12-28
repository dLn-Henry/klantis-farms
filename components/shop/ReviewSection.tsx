"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { submitReview } from "@/lib/actions/reviews";
import { Stars } from "@/components/shop/Stars";
import type { Review } from "@/lib/data/repositories/public-catalog";

export function ReviewSection({ productId, reviews, canReview }: { productId: string; reviews: Review[]; canReview: boolean }) {
  const router = useRouter();
  const [rating, setRating] = useState(0);
  const [msg, setMsg] = useState<string | null>(null);
  const [pending, start] = useTransition();

  return (
    <section>
      <h2 className="text-lg font-extrabold mb-4">Customer reviews</h2>
      {reviews.length === 0 && <p className="text-sm text-ink-soft">No reviews yet.</p>}
      <ul className="divide-y divide-border">
        {reviews.map((r, i) => (
          <li key={i} className="py-4 text-sm">
            <Stars rating={r.rating} /> <b className="ml-2">{r.title}</b>
            {r.body && <p className="mt-1 whitespace-pre-wrap">{r.body}</p>}
            <p className="text-xs text-ink-soft mt-1">{r.reviewer_name}, verified buyer · {new Date(r.created_at).toLocaleDateString("en-GB")}</p>
            {r.farm_reply && <p className="mt-2 border-l-2 border-green pl-3 text-ink-soft"><b>From the farm:</b> {r.farm_reply}</p>}
          </li>
        ))}
      </ul>
      {canReview && (
        <form className="mt-4 border border-border rounded-md p-4 space-y-3 max-w-[560px]"
          onSubmit={(e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            start(async () => {
              const r = await submitReview(productId, rating, String(f.get("title")), String(f.get("body")));
              setMsg(r.success ? "Thank you. Your review is saved." : r.error);
              if (r.success) router.refresh();
            });
          }}>
          <fieldset className="flex gap-3 text-sm"><legend className="text-xs font-bold mb-1">Your rating</legend>
            {[1, 2, 3, 4, 5].map((n) => <label key={n} className="flex items-center gap-1"><input type="radio" name="rating" required checked={rating === n} onChange={() => setRating(n)} /> {n}★</label>)}
          </fieldset>
          <input name="title" maxLength={80} placeholder="Headline" aria-label="Headline" className="w-full border border-border rounded-md px-3 py-2 text-sm" />
          <textarea name="body" rows={3} maxLength={1000} placeholder="What did you think?" aria-label="Review" className="w-full border border-border rounded-md px-3 py-2 text-sm" />
          <button disabled={pending} className="btn-solid">Save review</button>
          {msg && <p role="status" className="text-sm font-semibold">{msg}</p>}
        </form>
      )}
    </section>
  );
}
