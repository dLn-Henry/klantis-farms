// Pure helpers shared by the bell, the inbox and the preferences page.
// (No database access here, so it can be unit-tested.)

export type Severity = "info" | "success" | "warning" | "critical";
export const CATEGORIES = ["Tasks", "Approvals", "Health", "Inventory", "Workforce", "Orders", "Documents", "Messages", "System"] as const;
export type Category = (typeof CATEGORIES)[number];

export type AppNotification = {
  id: string;
  typeKey: string;
  severity: Severity;
  title: string;
  body: string;
  link: string | null;
  createdAt: string;
  readAt: string | null;
};

export const SEVERITY_LABEL: Record<Severity, string> = {
  info: "Info", success: "Done", warning: "Needs attention", critical: "Urgent",
};
// Colour is never the only signal: every severity also has a text label and icon in the UI.
export const SEVERITY_DOT: Record<Severity, string> = {
  info: "bg-[#2878A8]", success: "bg-[#2E7D32]", warning: "bg-[#ED9F22]", critical: "bg-[#C62828]",
};

/** Only same-site dashboard links are ever followed (no external or protocol-relative URLs). */
export function safeLink(link: string | null | undefined): string | null {
  if (!link) return null;
  if (!link.startsWith("/dashboard/") && link !== "/dashboard") return null;
  if (link.startsWith("//") || link.includes("://") || link.includes("\\")) return null;
  return link;
}

export function timeAgo(iso: string, now: Date = new Date()): string {
  const secs = Math.max(0, Math.round((now.getTime() - new Date(iso).getTime()) / 1000));
  if (secs < 60) return "just now";
  const mins = Math.floor(secs / 60);
  if (mins < 60) return `${mins} min ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs} hour${hrs === 1 ? "" : "s"} ago`;
  const days = Math.floor(hrs / 24);
  if (days < 7) return `${days} day${days === 1 ? "" : "s"} ago`;
  return new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}

/** "9" stays "9", anything over 99 shows "99+" so the bell badge never overflows. */
export function badgeText(count: number): string {
  if (!Number.isFinite(count) || count <= 0) return "";
  return count > 99 ? "99+" : String(Math.floor(count));
}

export type Row = {
  id: string; type_key: string; severity: string; title: string; body: string | null;
  link: string | null; created_at: string; read_at: string | null;
};
export function toNotification(r: Row): AppNotification {
  const sev = (["info", "success", "warning", "critical"] as const).includes(r.severity as Severity) ? (r.severity as Severity) : "info";
  return { id: r.id, typeKey: r.type_key, severity: sev, title: r.title, body: r.body ?? "", link: safeLink(r.link), createdAt: r.created_at, readAt: r.read_at };
}
