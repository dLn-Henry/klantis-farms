import { createClient } from "@/lib/supabase/client";
import { registerTaskFile } from "@/lib/actions/tasks";
import { ALLOWED_MIME, EXT_FOR_MIME, MAX_UPLOAD_BYTES, formatBytes } from "@/lib/media/constants";

export const MAX_FILES_PER_TASK = 15;

export function checkTaskFile(f: File): string | null {
  if (!ALLOWED_MIME["private-media"].includes(f.type)) return `${f.name}: use a JPG, PNG, WebP or PDF.`;
  if (f.size > MAX_UPLOAD_BYTES) return `${f.name}: larger than ${formatBytes(MAX_UPLOAD_BYTES)}.`;
  return null;
}

// Browser -> private `task-files` bucket, then the server re-checks the real bytes.
export async function uploadTaskFiles(files: File[], farmId: string, taskId: string, kind: "Instruction" | "Evidence"): Promise<string[]> {
  const supabase = createClient();
  const failures: string[] = [];
  for (const f of files) {
    const problem = checkTaskFile(f);
    if (problem) { failures.push(problem); continue; }
    const path = `${farmId}/${taskId}/${crypto.randomUUID()}.${EXT_FOR_MIME[f.type]}`;
    const { error } = await supabase.storage.from("task-files").upload(path, f, { contentType: f.type, upsert: false });
    if (error) { failures.push(`${f.name}: ${error.message}`); continue; }
    const res = await registerTaskFile({ taskId, path, fileName: f.name, kind });
    if (!res.success) failures.push(`${f.name}: ${res.error}`);
  }
  return failures;
}
