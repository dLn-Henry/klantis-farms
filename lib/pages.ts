// Website pages edited in the dashboard.
export const FIXED_PAGES = ["privacy", "terms", "returns", "delivery", "faq"] as const;
export const pageHref = (slug: string) => ((FIXED_PAGES as readonly string[]).includes(slug) ? `/${slug}` : `/pages/${slug}`);
export const slugify = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60);
/** The database refuses to publish while any of these remain. */
export const blanks = (body: string): string[] => body.match(/\[[^\]\n]+\](?!\()/g) ?? [];
