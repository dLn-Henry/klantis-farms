// Delivery facts shared by the admin screens and the shop. Fees are computed by
// the database (get_delivery_options, migration 0031), never here.
export const GHANA_REGIONS = [
  "Ahafo", "Ashanti", "Bono", "Bono East", "Central", "Eastern", "Greater Accra", "North East",
  "Northern", "Oti", "Savannah", "Upper East", "Upper West", "Volta", "Western", "Western North",
] as const;

export const SIZES = ["Small", "Medium", "Large", "Bulky"] as const;
export type Size = (typeof SIZES)[number];
export const FEE_KEYS = ["fee_small", "fee_medium", "fee_large", "fee_bulky"] as const;

export type Quote = { fee: number; normal_fee: number; eta_from: string; eta_to: string };
export type Station = Quote & {
  id: string; name: string; region: string; city: string; address: string; landmark: string;
  phone: string; opening_hours: string; map_url: string;
};
export type DeliveryOptions = { size: Size; subtotal: number; free_over: number | null; door: Quote | null; stations: Station[] };

export type Address = {
  id: string; full_name: string; phone: string; phone2: string; region: string; city: string;
  address: string; landmark: string; email: string; is_default: boolean;
};

const day = (iso: string) =>
  new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });

export function etaText(from: string, to: string): string {
  return from === to ? day(from) : `${day(from)} to ${day(to)}`;
}
