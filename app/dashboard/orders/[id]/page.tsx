import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronLeft } from "lucide-react";
import { DashboardTopbar } from "@/components/layout/DashboardTopbar";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { OrderStatusActions } from "@/components/dashboard/OrderStatusActions";
import { getOrderById, getOrderExtras } from "@/lib/data/repositories/orders";
import { OrderAfterSales } from "@/components/dashboard/OrderAfterSales";
import { OrderPaymentPanel } from "@/components/dashboard/OrderPaymentPanel";
import { getAccess, can } from "@/lib/auth/access";
import { formatMoney, nextStatuses } from "@/lib/commerce";
import { etaText } from "@/lib/delivery";
import { createClient } from "@/lib/supabase/server";
import { orderSubtotal, orderTotal } from "@/lib/data/mock/orders";
import { getAllCustomers } from "@/lib/data/repositories/customers";
import { formatCurrency } from "@/lib/utils";

type Props = { params: Promise<{ id: string }> };

export async function generateMetadata(props: Props): Promise<Metadata> {
  const params = await props.params;
  const order = await getOrderById(params.id);
  return { title: order?.orderNumber ?? "Order" };
}

export default async function OrderDetailPage(props: Props) {
  const params = await props.params;
  await createClient().rpc("expire_stale_orders");
  const order = await getOrderById(params.id);
  if (!order) return notFound();
  const [extras, access] = await Promise.all([getOrderExtras(params.id), getAccess()]);

  const customers = await getAllCustomers();
  const customer = customers.find((c) => c.id === order.customerId);
  const subtotal = orderSubtotal(order);
  const total = orderTotal(order);

  return (
    <>
      <DashboardTopbar title="Orders" />

      <div className="p-6 lg:p-8 max-w-[820px]">
        <Link href="/dashboard/orders" className="inline-flex items-center gap-1 text-xs font-bold text-ink-soft hover:text-green mb-5">
          <ChevronLeft size={14} /> Back to Orders
        </Link>

        <div className="flex items-center gap-3 mb-1">
          <h2 className="text-xl font-extrabold">{order.orderNumber}</h2>
          <StatusBadge status={order.paymentStatus} />
        </div>
        <p className="text-sm text-ink-soft mb-7">
          {customer ? (
            <Link href={`/dashboard/customers/${customer.id}`} className="font-semibold text-green">{order.customerName}</Link>
          ) : order.customerName}
          {" "}· {order.date} · {order.deliveryMethod}
        </p>

        {extras.order?.needs_attention && (
          <p role="alert" className="bg-[#FFF4E0] border border-[#F0D9A8] rounded-md px-4 py-3 mb-6 text-sm font-semibold">{extras.order.needs_attention}</p>
        )}

        <div className="grid lg:grid-cols-[1.4fr_1fr] gap-6">
          <div>
            <h3 className="text-sm font-extrabold uppercase tracking-wide mb-4">Items</h3>
            <div className="bg-white border border-border rounded-md overflow-hidden mb-6">
              {order.items.map((item, i) => (
                <div key={i} className="flex items-center justify-between px-5 py-4 border-b border-border last:border-b-0">
                  <div>
                    <b className="text-sm block">{item.name}</b>
                    <span className="text-xs text-ink-soft">{item.quantity} × {formatCurrency(item.unitPrice)}</span>
                  </div>
                  <span className="text-sm font-bold">{formatCurrency(item.quantity * item.unitPrice)}</span>
                </div>
              ))}
              <div className="px-5 py-4 space-y-2 bg-surface">
                <div className="flex justify-between text-xs text-ink-soft">
                  <span>Subtotal</span><span>{formatCurrency(subtotal)}</span>
                </div>
                <div className="flex justify-between text-xs text-ink-soft">
                  <span>Delivery</span><span>{formatCurrency(order.deliveryFee)}</span>
                </div>
                <div className="flex justify-between text-sm font-extrabold pt-2 border-t border-border">
                  <span>Total</span><span className="text-green">{formatCurrency(total)}</span>
                </div>
              </div>
            </div>

            <h3 className="text-sm font-extrabold uppercase tracking-wide mb-4">Delivery</h3>
            <div className="bg-white border border-border rounded-md p-4">
              <p className="text-sm font-bold">{extras.order?.contact_name} {extras.order?.contact_phone && <a href={`tel:${extras.order.contact_phone}`} className="text-green">{extras.order.contact_phone}</a>}</p>
              <p className="text-sm mt-1 whitespace-pre-wrap">{order.address || (order.deliveryMethod === "Pickup" ? "Collects from a pickup station." : "No address given.")}</p>
              {extras.order?.contact_phone2 && <p className="text-sm">Also: {extras.order.contact_phone2}</p>}
              {extras.order?.delivery_details && <p className="text-sm font-bold mt-2">Station: {extras.order.delivery_details.name}, {extras.order.delivery_details.address}, {extras.order.delivery_details.city}</p>}
              {extras.order?.pickup_code && <p className="text-sm mt-1">Collection code to check: <b>{extras.order.pickup_code}</b></p>}
              {extras.order?.eta_from && <p className="text-sm text-ink-soft mt-1">Promised: {etaText(extras.order.eta_from, extras.order.eta_to!)}</p>}
              {extras.order?.notes && <p className="text-sm text-ink-soft mt-2 whitespace-pre-wrap">Note: {extras.order.notes}</p>}
            </div>
          </div>

          <div className="space-y-6">
            <OrderStatusActions
              orderId={order.id}
              status={order.status}
              allowed={can(access, "orders.edit") ? (extras.order?.payment_method === "OnDelivery" && order.paymentStatus === "Pending Payment"
                ? nextStatuses(order.status, "Paid").filter((s) => s !== "Delivered") : nextStatuses(order.status, order.paymentStatus)) : []}
              awaitingPayment={order.paymentStatus === "Pending Payment" && order.status !== "Cancelled" && extras.order?.payment_method !== "OnDelivery"}
            />
            <OrderAfterSales
              orderId={order.id}
              cod={extras.order?.payment_method === "OnDelivery"}
              canCollect={can(access, "orders.record_payment") && extras.order?.payment_method === "OnDelivery" && order.status === "Ready" && order.paymentStatus === "Pending Payment"}
              canDecide={can(access, "orders.refund")}
              discount={extras.order?.discount ? `${extras.order.voucher_code}: GHS ${Number(extras.order.discount).toFixed(2)} off` : null}
              returns={extras.returns.map((r) => ({ id: r.id, status: r.status, reason: r.reason, details: r.details, amount: Number(r.amount) }))}
              messages={extras.messages.map((m) => ({ id: m.id, text: `${m.channel}, ${String(m.status).toLowerCase()}: ${m.body}` }))}
            />
            <OrderPaymentPanel
              orderId={order.id}
              canRecord={can(access, "orders.record_payment") && extras.order?.payment_method !== "OnDelivery" && order.status === "Pending" && order.paymentStatus === "Pending Payment"}
              canRefund={can(access, "orders.refund") && order.paymentStatus === "Paid"}
              payments={extras.payments.map((p) => ({ id: p.id, text: `${formatMoney(p.amount_minor)}, ${p.channel ?? p.provider}, ${p.status.toLowerCase()}`, reference: p.reference, note: p.note }))}
              events={extras.events.map((e) => ({ id: e.id, event: e.event, note: e.note, at: new Date(e.created_at).toLocaleString("en-GB", { timeZone: "Africa/Accra" }) }))}
            />
          </div>
        </div>
      </div>
    </>
  );
}
