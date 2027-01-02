import { createClient } from "@/lib/supabase/server";

export async function getPublicPage(slug: string): Promise<{ title: string; body: string; updated_at: string } | null> {
  const { data } = await createClient().rpc("get_public_page", { p_slug: slug });
  return (data as { title: string; body: string; updated_at: string }[] | null)?.[0] ?? null;
}
export async function getFooterPages(): Promise<{ slug: string; title: string }[]> {
  const { data } = await createClient().rpc("get_footer_pages");
  return (data ?? []) as { slug: string; title: string }[];
}
