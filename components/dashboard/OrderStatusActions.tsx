"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { updateOrderStatus, type OrderStatus } from "@/lib/actions/orders";

/** `allowed` comes from nextStatuses() on the server; the database enforces the same steps. */
export function OrderStatusActions({ orderId, status, allowed, awaitingPayment }: {
  orderId: string; status: string; allowed: string[]; awaitingPayment: boolean;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);

  const move = (next: string) => start(async () => {
    setError(null);
    const r = await updateOrderStatus(orderId, next as OrderStatus);
    if (r.success) router.refresh(); else setError(r.error);
  });

  return (
    <div className="bg-white border border-border rounded-md p-5">
      <h3 className="text-sm font-extrabold mb-3">Order status</h3>
      <StatusBadge status={status} />
      {awaitingPayment && <p className="text-xs text-ink-soft mt-3">This order can&apos;t move forward until it is paid.</p>}
      {error && <p role="alert" className="text-xs font-semibold text-[#C62828] mt-3">{error}</p>}
      {allowed.length > 0 && (
        <div className="flex flex-wrap gap-3 mt-4">
          {allowed.map((next) => (
            <button key={next} disabled={pending} onClick={() => move(next)} className={`${next === "Cancelled" ? "btn-outline" : "btn-solid"} disabled:opacity-60`}>
              {next === "Cancelled" ? "Cancel order" : `Mark as ${next}`}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
