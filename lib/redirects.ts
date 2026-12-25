// Only ever follow a return path that stays on our own site.
export function safeNextPath(raw: string | null | undefined, fallback: string | null = null): string | null {
  if (!raw || typeof raw !== "string") return fallback;
  if (!raw.startsWith("/") || raw.startsWith("//") || raw.includes("\\") || raw.includes("://") || /[\u0000-\u001f]/.test(raw)) return fallback;
  if (raw.length > 300) return fallback;
  return raw;
}
