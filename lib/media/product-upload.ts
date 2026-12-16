import { createClient } from "@/lib/supabase/client";
import { registerProductImage } from "@/lib/actions/products";
import { EXT_FOR_MIME, MAX_UPLOAD_BYTES, formatBytes } from "@/lib/media/constants";

export const PRODUCT_PHOTO_TYPES = ["image/jpeg", "image/png", "image/webp"];

/** A friendly check before uploading; the database and storage check again. */
export function checkProductPhoto(f: File): string | null {
  if (!PRODUCT_PHOTO_TYPES.includes(f.type)) return `${f.name}: use a JPG, PNG or WebP photo.`;
  if (f.size > MAX_UPLOAD_BYTES) return `${f.name}: larger than ${formatBytes(MAX_UPLOAD_BYTES)}.`;
  return null;
}

// Browser -> public site-media bucket, confined by storage policy to
// <farm>/products/<product>/ ; then the server checks the real bytes and registers it.
export async function uploadProductPhotos(files: File[], farmId: string, productId: string): Promise<string[]> {
  const supabase = createClient();
  const failures: string[] = [];
  for (const f of files) {
    const problem = checkProductPhoto(f);
    if (problem) { failures.push(problem); continue; }
    const path = `${farmId}/products/${productId}/${crypto.randomUUID()}.${EXT_FOR_MIME[f.type]}`;
    const { error } = await supabase.storage.from("site-media").upload(path, f, { contentType: f.type, upsert: false });
    if (error) { failures.push(`${f.name}: ${error.message}`); continue; }
    const res = await registerProductImage({ productId, path, fileName: f.name, altText: "" });
    if (!res.success) failures.push(`${f.name}: ${res.error}`);
  }
  return failures;
}
