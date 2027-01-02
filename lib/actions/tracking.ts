"use server";

import { lookupOrder, type Progress } from "@/lib/tracking";

export async function trackByNumber(_: unknown, f: FormData): Promise<Progress | { error: string }> {
  return lookupOrder(String(f.get("number") ?? ""), String(f.get("contact") ?? ""));
}
