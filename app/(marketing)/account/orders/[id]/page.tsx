import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { ReturnForm } from "@/components/shop/ReturnForm";
import { ReviewLink } from "@/components/shop/ReviewLink";
import { OrderActions } from "@/components/shop/OrderActions";
import { PrintButton } from "@/components/shop/PrintButton";
import { createClient } from "@/lib/supabase/server";
import { isCheckoutReady } from "@/lib/paystack";
import { getSiteContent } from "@/lib/site-settings";
import { etaText } from "@/lib/delivery";
import { formatMoney, toMinor, trackingSteps } from "@/lib/commerce";

export const metadata: Metadata = { title: "Order" };
export const dynamic = "force-dynamic";

type MyOrder = {
  id: string; order_number: string; order_date: string; status: string; payment_status: string; delivery_method: string;
  address: string | null; delivery_fee: number; subtotal: number; total: number; contact_name: string | null; contact_phone: string | null;
  notes: string | null; paid_at: string | null;
  items: { name: string; unit: string | null; quantity: number; unit_price: number; line_total: number }[];
  payment: { reference: string; channel: string | null; paid_at: string | null; provider: string } | null;
  reservation_expires_at: string | null;
};

// What Paystack said when the customer came back. The order's own status below is what counts.
const BANNERS: Record<string, string> = {
  confirmed: "Payment received. Thank you.",
  already_confirmed: "Payment received. Thank you.",
  pending: "Your payment is still being processed. Refresh in a minute, and don't pay again yet.",
  failed: "The payment didn't go through. You can try again.",
  mismatch: "We received a payment that doesn't match this order. The farm will contact you, so please don't pay again.",
  duplicate: "We received an extra payment for this order. The farm will contact you.",
  error: "We couldn't check your payment yet. If money left your account, don't pay again. Refresh shortly.",
  unknown_reference: "We couldn't match that payment. If money left your account, contact us before paying again.",
  not_started: "Your order is saved, but the payment page didn't open. Use Pay now below.",
};
// After these, offering "Pay now" risks charging the customer twice.
const HOLD_PAYMENT = ["pending", "mismatch", "duplicate", "error", "unknown_reference"];

const time = (iso: string) => new Date(iso).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "Africa/Accra" });
const money = (n: number) => formatMoney(toMinor(n));

export default async function MyOrderPage(
  props: { params: Promise<{ id: string }>; searchParams: Promise<{ payment?: string; problem?: string }> }
) {
  const searchParams = await props.searchParams;
  const params = await props.params;
  if (!/^[0-9a-f-]{36}$/i.test(params.id)) notFound();
  const db = createClient();
  const [{ data }, { data: delivery }, { data: extra }, site] = await Promise.all([
    db.rpc("get_my_order", { p_order: params.id }), db.rpc("get_my_delivery", { p_order: params.id }),
    db.rpc("get_my_order_extras", { p_order: params.id }), getSiteContent(),
  ]);
  if (!data) notFound();
  const o = data as unknown as MyOrder;
  const d = (delivery ?? null) as { station: Record<string, string> | null; eta_from: string | null; eta_to: string | null; pickup_code: string | null } | null;

  const x = (extra ?? null) as unknown as {
    payment_method: string; discount: number; voucher_code: string | null; refunded_amount: number; pickup_code: string | null;
    items: { id: string; product_id: string | null; name: string; quantity: number }[];
    return: { status: string; amount: number; note: string | null } | null; return_until: string | null;
  } | null;
  const cod = x?.payment_method === "OnDelivery";
  const unpaid = o.status === "Pending" && o.payment_status === "Pending Payment";
  const canReturn = o.status === "Delivered" && o.payment_status === "Paid" && (!x?.return || x.return.status === "Rejected")
    && !!x?.return_until && new Date(x.return_until) > new Date();
  const banner = searchParams.payment ? BANNERS[searchParams.payment] : undefined;
  // Once paid, an old "not received" banner in the address bar would be wrong.
  const showBanner = banner && (unpaid || ["confirmed", "already_confirmed", "duplicate"].includes(searchParams.payment!));
  const canPay = isCheckoutReady() && !HOLD_PAYMENT.includes(searchParams.payment ?? "");

  return (
    <section className="space-y-5">
      <Link href="/account/orders" className="text-xs font-bold text-green print:hidden">← All orders</Link>
      {showBanner && <p role="status" className="bg-mist border border-border rounded-md px-4 py-3 text-sm font-semibold print:hidden">{banner}</p>}

      <div className="bg-white border border-border rounded-md p-6 print:border-0 print:p-0">
        <header className="flex flex-wrap justify-between gap-3 mb-5">
          <div>
            <p className="hidden print:block font-extrabold">{site.name}</p>
            <h2 className="text-lg font-extrabold">{o.payment_status === "Paid" ? "Receipt" : "Order"} {o.order_number}</h2>
            <p className="text-xs text-ink-soft">{new Date(o.order_date).toLocaleDateString("en-GB")} · {o.delivery_method}</p>
          </div>
          <div className="flex items-start gap-2"><StatusBadge status={o.payment_status} /><StatusBadge status={o.status} /></div>
        </header>

        <ol className="flex flex-wrap gap-x-5 gap-y-2 mb-6 print:hidden">
          {trackingSteps(o).map((s) => (
            <li key={s.key} aria-current={s.current ? "step" : undefined}
              className={`text-xs font-bold pb-1 border-b-2 ${s.done ? "text-green border-green" : s.current ? "text-ink border-gold" : "text-ink-soft border-border"}`}>
              {s.done ? "✓ " : ""}{s.label}
            </li>
          ))}
        </ol>

        {d?.eta_from && d.eta_to && o.status !== "Cancelled" && o.status !== "Delivered" && (
          <p className="text-sm font-bold mb-3">{d.station ? "Ready for collection" : "Delivery expected"}: {etaText(d.eta_from, d.eta_to)}</p>
        )}
        {d?.station && (
          <div className="border border-border rounded-md bg-surface p-4 mb-5 text-sm">
            <h3 className="text-xs font-bold text-ink-soft">Pickup station</h3>
            <p className="font-extrabold">{d.station.name}</p>
            <p>{d.station.address}, {d.station.city}{d.station.landmark && ` (${d.station.landmark})`}</p>
            <p className="text-ink-soft">{d.station.opening_hours}{d.station.phone && ` · ${d.station.phone}`}</p>
            {d.station.map_url && <a href={d.station.map_url} target="_blank" rel="noopener noreferrer" className="text-green font-bold text-xs">Open map</a>}
            {x?.pickup_code && <p className="mt-2">Collection code: <b className="text-lg tracking-widest">{x.pickup_code}</b></p>}
          </div>
        )}
        <ul className="text-sm divide-y divide-border border-y border-border">
          {o.items.map((i, k) => (
            <li key={k} className="py-2.5 flex justify-between gap-4">
              <span>{i.name}<span className="block text-xs text-ink-soft">{Number(i.quantity)} {i.unit ?? ""} at {money(i.unit_price)}</span></span>
              <span className="font-semibold">{money(i.line_total)}</span>
            </li>
          ))}
        </ul>
        <div className="text-sm space-y-1 mt-3">
          <p className="flex justify-between"><span>Subtotal</span><span>{money(o.subtotal)}</span></p>
          <p className="flex justify-between"><span>Delivery</span><span>{money(o.delivery_fee)}</span></p>
          {!!x && Number(x.discount) > 0 && <p className="flex justify-between text-green"><span>Voucher {x.voucher_code}</span><span>-{money(x.discount)}</span></p>}
          <p className="flex justify-between font-extrabold text-base"><span>Total</span><span>{money(o.total)}</span></p>
          {cod && o.payment_status === "Pending Payment" && <p className="font-semibold">Pay on {o.delivery_method === "Pickup" ? "collection" : "delivery"}.</p>}
          {!!x && Number(x.refunded_amount) > 0 && <p className="flex justify-between"><span>Refunded</span><span>{money(x.refunded_amount)}</span></p>}
        </div>

        <div className="text-sm mt-5 grid sm:grid-cols-2 gap-4">
          <div>
            <h3 className="text-xs font-bold text-ink-soft">Contact</h3>
            <p>{o.contact_name}<br />{o.contact_phone}</p>
            {o.address && <p className="mt-1 whitespace-pre-wrap">{o.address}</p>}
            {o.notes && <p className="mt-1 text-ink-soft whitespace-pre-wrap">{o.notes}</p>}
          </div>
          {o.payment && (
            <div>
              <h3 className="text-xs font-bold text-ink-soft">Payment</h3>
              <p>{o.payment.channel?.replace(/_/g, " ") ?? o.payment.provider}{o.payment.paid_at && `, ${new Date(o.payment.paid_at).toLocaleDateString("en-GB")}`}</p>
              <p className="text-xs text-ink-soft break-all">Reference {o.payment.reference}</p>
              {o.payment_status === "Refunded" && <p className="font-semibold mt-1">This payment was refunded.</p>}
            </div>
          )}
        </div>
      </div>

      {unpaid && (
        <>
          <p className="text-sm text-ink-soft print:hidden">
            {o.reservation_expires_at ? `Your items are held until ${time(o.reservation_expires_at)}.` : "The 30-minute hold on your items has ended. You can still pay if they're in stock."} Unpaid orders are cancelled after 24 hours.
          </p>
          <OrderActions orderId={o.id} canPay={canPay} />
        </>
      )}
      {searchParams.problem && unpaid && !cod && <p role="alert" className="text-sm font-semibold text-[#C62828] print:hidden">{searchParams.problem === "voucher" ? "Your voucher couldn't be applied, so no payment was taken. You can pay the full price below or cancel this order." : "Pay on delivery couldn't be set up for this order. Pay online below or cancel it."}</p>}
      {cod && o.status === "Confirmed" && o.payment_status === "Pending Payment" && <OrderActions orderId={o.id} canPay={false} />}

      {o.status === "Delivered" && x && (
        <p className="text-sm print:hidden">Rate what you bought: {x.items.filter((i) => i.product_id).map((i) => <ReviewLink key={i.id} productId={i.product_id!} name={i.name} />)}</p>
      )}
      {x?.return && (
        <p className="text-sm bg-mist rounded-md px-4 py-3 print:hidden"><b>Return {x.return.status.toLowerCase()}</b> ({money(x.return.amount)}){x.return.note && `. ${x.return.note}`}</p>
      )}
      {canReturn && <ReturnForm orderId={o.id} items={x!.items.map((i) => ({ id: i.id, name: i.name, quantity: Number(i.quantity) }))} />}
      {o.payment_status === "Paid" && <PrintButton />}
    </section>
  );
}
