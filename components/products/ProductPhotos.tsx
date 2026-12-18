"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { AlertCircle, ImagePlus, Loader2, Star, Trash2 } from "lucide-react";
import { makePrimaryProductImage, removeProductImage } from "@/lib/actions/products";
import { uploadProductPhotos } from "@/lib/media/product-upload";
import { MAX_PHOTOS } from "@/lib/products";
import type { ProductPhoto } from "@/lib/data/repositories/products";

export function ProductPhotos({ productId, farmId, photos, editable }: { productId: string; farmId: string; photos: ProductPhoto[]; editable: boolean }) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [pending, start] = useTransition();
  const [uploading, setUploading] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);
  const room = MAX_PHOTOS - photos.length;

  async function onFiles(files: FileList | null) {
    if (!files || files.length === 0) return;
    const list = Array.from(files).slice(0, room);
    setErrors(files.length > room ? [`Only ${room} more ${room === 1 ? "photo fits" : "photos fit"} (the limit is ${MAX_PHOTOS}).`] : []);
    setUploading(true);
    const failures = await uploadProductPhotos(list, farmId, productId);
    setUploading(false);
    if (failures.length) setErrors((e) => [...e, ...failures]);
    if (input.current) input.current.value = "";
    router.refresh();
  }

  const act = (fn: () => Promise<{ success: boolean; error?: string }>) => {
    setErrors([]);
    start(async () => { const r = await fn(); if (!r.success) setErrors([r.error ?? "Something went wrong."]); router.refresh(); });
  };

  return (
    <section className="bg-white border border-border rounded-md p-6" aria-label="Photos">
      <h3 className="text-sm font-extrabold">Photos <span className="font-normal text-ink-soft">({photos.length} of {MAX_PHOTOS})</span></h3>
      <p className="text-xs text-ink-soft mt-1 mb-4">The first photo is the main one shown on the shop. JPG, PNG or WebP, up to 5 MB each. A product needs at least one photo before it can be published.</p>

      {photos.length > 0 && (
        <ul className="grid grid-cols-2 sm:grid-cols-4 gap-4 mb-4">
          {photos.map((ph, i) => (
            <li key={ph.id} className="border border-border rounded-md overflow-hidden">
              {ph.url && (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={ph.url} alt={ph.alt || "Product photo"} loading="lazy" className="w-full aspect-square object-cover" />
              )}
              <div className="p-2 flex items-center justify-between gap-1">
                {i === 0 ? <span className="text-[11px] font-bold text-green flex items-center gap-1"><Star size={12} /> Main</span> : editable ? (
                  <button type="button" disabled={pending} className="text-[11px] font-bold text-green hover:underline" onClick={() => act(() => makePrimaryProductImage(productId, ph.id))}>Make main</button>
                ) : <span />}
                {editable && <button type="button" disabled={pending} aria-label="Remove photo" className="w-7 h-7 rounded-full flex items-center justify-center hover:bg-surface" onClick={() => act(() => removeProductImage(productId, ph.id))}><Trash2 size={14} /></button>}
              </div>
            </li>
          ))}
        </ul>
      )}

      {editable && room > 0 && (
        <>
          <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" multiple className="sr-only" id="product-photos" onChange={(e) => void onFiles(e.target.files)} />
          <label htmlFor="product-photos" className={`btn-outline cursor-pointer ${uploading ? "opacity-60 pointer-events-none" : ""}`}>
            {uploading ? <Loader2 size={15} className="animate-spin" /> : <ImagePlus size={15} />} {uploading ? "Uploading…" : "Add photos"}
          </label>
        </>
      )}
      {errors.length > 0 && (
        <ul role="alert" className="mt-3 space-y-1">
          {errors.map((e, i) => <li key={i} className="flex gap-2 text-sm font-semibold text-[#C62828]"><AlertCircle size={16} className="flex-shrink-0 mt-0.5" /> {e}</li>)}
        </ul>
      )}
    </section>
  );
}
