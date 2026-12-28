import type { Metadata } from "next";
import { AddressBook } from "@/components/shop/AddressBook";
import { createClient } from "@/lib/supabase/server";
import type { Address } from "@/lib/delivery";

export const metadata: Metadata = { title: "Address book" };
export const dynamic = "force-dynamic";

export default async function AddressesPage() {
  const { data, error } = await createClient().from("customer_addresses").select("*").order("created_at");
  return (
    <section>
      <h2 className="text-lg font-extrabold mb-4">Address book</h2>
      {error ? <p role="alert" className="text-sm font-semibold">Couldn&apos;t load your addresses.</p> : <AddressBook initial={(data ?? []) as unknown as Address[]} />}
    </section>
  );
}
