import { and, eq, inArray } from "drizzle-orm";
import { ENV } from "./_core/env";
import { financialLedger } from "../drizzle/schema";

type LedgerTx = any;
type LedgerOrder = {
  id: number;
  restaurantId: number;
  totalKopecks: number;
  deliveryFeeKopecks: number;
  paymentMethod: "cash" | "card_on_delivery" | "online";
  paymentStatus: "not_required" | "pending" | "authorized" | "paid" | "failed" | "cancelled" | "refunded";
  status: string;
};

/**
 * Ledger amounts are signed kopecks. Positive restaurant order revenue and
 * platform commission are created together; refunds are negative reversals.
 * Delivery fees are deliberately excluded until a delivery-settlement policy
 * is selected, so the platform never reports an assumed courier margin.
 */
function amounts(order: LedgerOrder) {
  const restaurantRevenueKopecks = Math.max(0, order.totalKopecks - order.deliveryFeeKopecks);
  const commissionKopecks = Math.floor(restaurantRevenueKopecks * ENV.platformCommissionBps / 10_000);
  return { restaurantRevenueKopecks, commissionKopecks };
}

async function ensureEntry(tx: LedgerTx, values: typeof financialLedger.$inferInsert) {
  const [existing] = await tx.select().from(financialLedger).where(eq(financialLedger.sourceKey, values.sourceKey)).limit(1);
  if (existing) return existing;
  try {
    const result = await tx.insert(financialLedger).values(values);
    const [created] = await tx.select().from(financialLedger).where(eq(financialLedger.id, Number(result[0].insertId))).limit(1);
    return created;
  } catch (error) {
    // A concurrent retry may have won the unique sourceKey race.
    const [concurrent] = await tx.select().from(financialLedger).where(eq(financialLedger.sourceKey, values.sourceKey)).limit(1);
    if (concurrent) return concurrent;
    throw error;
  }
}

export async function syncOrderLedger(tx: LedgerTx, order: LedgerOrder) {
  const { restaurantRevenueKopecks, commissionKopecks } = amounts(order);
  const baseEntries = [
    await ensureEntry(tx, {
      orderId: order.id,
      restaurantId: order.restaurantId,
      account: "restaurant",
      type: "order_revenue",
      amountKopecks: restaurantRevenueKopecks,
      status: "pending",
      currency: "RUB",
      sourceKey: `order:${order.id}:restaurant-revenue`,
      description: `Выручка заведения по заказу #${order.id}`,
    }),
    await ensureEntry(tx, {
      orderId: order.id,
      restaurantId: order.restaurantId,
      account: "platform",
      type: "platform_commission",
      amountKopecks: commissionKopecks,
      status: "pending",
      currency: "RUB",
      sourceKey: `order:${order.id}:platform-commission`,
      description: `Комиссия платформы по заказу #${order.id}`,
    }),
  ];

  const settled = order.paymentMethod === "online"
    ? order.paymentStatus === "paid"
    : ["delivered", "completed"].includes(order.status);
  const reversed = ["cancelled", "restaurant_rejected", "refunded"].includes(order.status)
    || order.paymentStatus === "refunded";

  if (reversed) {
    for (const entry of baseEntries) {
      if (entry.status === "pending") {
        await tx.update(financialLedger).set({ status: "voided" }).where(eq(financialLedger.id, entry.id));
      } else if (entry.status === "posted") {
        await ensureEntry(tx, {
          orderId: order.id,
          restaurantId: order.restaurantId,
          account: entry.account,
          type: "refund",
          amountKopecks: -Math.abs(entry.amountKopecks),
          status: "posted",
          currency: "RUB",
          sourceKey: `order:${order.id}:refund:${entry.account}`,
          description: `Обратная проводка по заказу #${order.id}`,
        });
      }
    }
  } else if (settled) {
    await tx.update(financialLedger)
      .set({ status: "posted" })
      .where(and(eq(financialLedger.orderId, order.id), eq(financialLedger.status, "pending")));
  }

  return { restaurantRevenueKopecks, commissionKopecks, settled, reversed };
}

export async function getPostedLedgerEntries(db: any, restaurantId?: number) {
  const filters = [eq(financialLedger.status, "posted")];
  if (restaurantId !== undefined) filters.push(eq(financialLedger.restaurantId, restaurantId));
  return db.select().from(financialLedger).where(and(...filters)).orderBy(financialLedger.createdAt);
}

export function summarizeLedger(entries: Array<typeof financialLedger.$inferSelect>) {
  const sum = (predicate: (entry: typeof entries[number]) => boolean) => entries.filter(predicate).reduce((total, entry) => total + entry.amountKopecks, 0);
  const restaurantRevenueKopecks = sum((entry) => entry.account === "restaurant" && entry.type === "order_revenue");
  const platformCommissionKopecks = sum((entry) => entry.account === "platform" && entry.type === "platform_commission");
  const refundsKopecks = Math.abs(sum((entry) => entry.type === "refund"));
  const payoutsKopecks = Math.abs(sum((entry) => entry.account === "restaurant" && entry.type === "payout"));
  return {
    restaurantRevenueKopecks,
    platformCommissionKopecks,
    refundsKopecks,
    payoutsKopecks,
    restaurantPayableKopecks: restaurantRevenueKopecks - refundsKopecks - payoutsKopecks,
    platformIncomeKopecks: platformCommissionKopecks,
  };
}

export function ledgerCommissionRateBps() {
  return ENV.platformCommissionBps;
}
