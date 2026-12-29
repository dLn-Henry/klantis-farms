import { getAllAnimals } from "@/lib/data/repositories/animals";
import { getAllCropCycles } from "@/lib/data/repositories/crop-cycles";
import { getAllHarvests } from "@/lib/data/repositories/harvests";
import { getAllInventoryItems } from "@/lib/data/repositories/inventory";
import { getInventoryStatus } from "@/lib/data/mock/inventory";
import { getAllOrders } from "@/lib/data/repositories/orders";
import { orderTotal } from "@/lib/data/mock/orders";

export async function getLivestockByStatus() {
  const animals = await getAllAnimals();
  const counts: Record<string, number> = {};
  for (const a of animals) counts[a.status] = (counts[a.status] ?? 0) + 1;
  return Object.entries(counts).map(([status, count]) => ({ status, count }));
}

export async function getCropYieldSummary() {
  const cycles = await getAllCropCycles();
  const harvests = await getAllHarvests();

  return cycles.map((cycle) => {
    const cycleHarvests = harvests.filter((h) => h.cropCycleId === cycle.id);
    const harvestedCount = cycleHarvests.length;
    return {
      crop: cycle.crop,
      field: cycle.field,
      status: cycle.status,
      harvestedCount,
    };
  });
}

export async function getInventoryStatusSummary() {
  const items = await getAllInventoryItems();
  const counts: Record<string, number> = { Normal: 0, "Low Stock": 0, "Out of Stock": 0 };
  for (const item of items) {
    const status = getInventoryStatus(item);
    counts[status] = (counts[status] ?? 0) + 1;
  }
  return Object.entries(counts).map(([status, count]) => ({ status, count }));
}

export async function getSalesByProduct() {
  const orders = await getAllOrders();
  const totals: Record<string, number> = {};
  for (const order of orders) {
    if (order.paymentStatus !== "Paid") continue;      // unpaid and refunded orders are not sales
    // share a voucher or partial refund across the lines so sales add up to money kept
    const goods = order.items.reduce((n, i) => n + i.quantity * i.unitPrice, 0);
    const kept = goods > 0 ? Math.max(0, Math.min(1, (orderTotal(order) - order.deliveryFee - (order.refunded ?? 0)) / goods)) : 0;
    for (const item of order.items) {
      totals[item.name] = (totals[item.name] ?? 0) + item.quantity * item.unitPrice * kept;
    }
  }
  return Object.entries(totals)
    .map(([product, revenue]) => ({ product, revenue }))
    .sort((a, b) => b.revenue - a.revenue);
}

export async function getOrdersByStatus() {
  const orders = await getAllOrders();
  const counts: Record<string, number> = {};
  for (const o of orders) counts[o.status] = (counts[o.status] ?? 0) + 1;
  return Object.entries(counts).map(([status, count]) => ({ status, count }));
}

export async function getTotalOrderRevenue() {
  const orders = await getAllOrders();
  return orders.filter((o) => o.paymentStatus === "Paid").reduce((sum, o) => sum + orderTotal(o) - (o.refunded ?? 0), 0);
}
