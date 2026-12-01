import crypto from "node:crypto";
import { and, eq } from "drizzle-orm";
import { ENV } from "./_core/env";
import { getDb } from "./db";
import { orders, paymentEvents, payments } from "../drizzle/schema";
import { syncOrderLedger } from "./ledger";

export type PaymentStatus = "pending" | "authorized" | "paid" | "failed" | "cancelled" | "refunded";

export type PaymentIntentRequest = {
  orderId: number;
  restaurantId: number;
  amountKopecks: number;
  currency: string;
  idempotencyKey: string;
  description: string;
  returnUrl?: string;
};

export type PaymentIntent = {
  provider: string;
  providerPaymentId: string;
  confirmationUrl?: string;
  status: PaymentStatus;
};

/** Provider-specific implementations must never receive a client-supplied amount. */
export interface PaymentAdapter {
  readonly provider: string;
  createPayment(request: PaymentIntentRequest): Promise<PaymentIntent>;
  getPayment(providerPaymentId: string): Promise<PaymentStatus>;
  cancelPayment(providerPaymentId: string): Promise<void>;
  refundPayment(providerPaymentId: string, amountKopecks?: number): Promise<void>;
  verifyWebhook(rawPayload: string, signature: string | undefined): boolean;
  parseWebhook(rawPayload: string): PaymentWebhook;
}

export type PaymentWebhook = {
  eventId: string;
  eventType: string;
  providerPaymentId: string;
  orderId: number;
  restaurantId: number;
  amountKopecks: number;
  currency: string;
  status: PaymentStatus;
};

/**
 * The adapter is deliberately disabled until a concrete provider is selected.
 * Unknown provider protocols must not be guessed from env names.
 */
class DisabledPaymentAdapter implements PaymentAdapter {
  readonly provider = "disabled";
  async createPayment(): Promise<PaymentIntent> { throw new Error("PAYMENT_PROVIDER_NOT_CONFIGURED"); }
  async getPayment(): Promise<PaymentStatus> { throw new Error("PAYMENT_PROVIDER_NOT_CONFIGURED"); }
  async cancelPayment(): Promise<void> { throw new Error("PAYMENT_PROVIDER_NOT_CONFIGURED"); }
  async refundPayment(): Promise<void> { throw new Error("PAYMENT_PROVIDER_NOT_CONFIGURED"); }
  verifyWebhook(): boolean { return false; }
  parseWebhook(): PaymentWebhook { throw new Error("PAYMENT_PROVIDER_NOT_CONFIGURED"); }
}

export const paymentConfig = {
  enabled: ENV.onlinePaymentsEnabled && ENV.paymentProvider !== "disabled",
  provider: ENV.paymentProvider,
  shopId: ENV.paymentShopId,
  apiUrl: ENV.paymentApiUrl,
  callbackUrl: ENV.paymentCallbackUrl,
};

export function getPaymentAdapter(): PaymentAdapter {
  // Add a named provider implementation here (for example, a YooKassa adapter)
  // only after its exact API and webhook signature contract is selected.
  return new DisabledPaymentAdapter();
}

export async function createCustomerPaymentIntent(userId: number, orderId: number, idempotencyKey: string) {
  if (!paymentConfig.enabled) throw new Error("PAYMENTS_DISABLED");
  const db = await getDb();
  if (!db) throw new Error("DATABASE_UNAVAILABLE");
  const adapter = getPaymentAdapter();
  const result = await db.transaction(async (tx) => {
    const [order] = await tx.select({ id: orders.id, customerId: orders.customerId, restaurantId: orders.restaurantId, totalKopecks: orders.totalKopecks, deliveryFeeKopecks: orders.deliveryFeeKopecks, paymentMethod: orders.paymentMethod }).from(orders).where(eq(orders.id, orderId)).limit(1);
    if (!order || order.customerId !== userId) throw new Error("ORDER_NOT_FOUND");
    if (order.paymentMethod !== "online") throw new Error("ONLINE_PAYMENT_NOT_SELECTED");
    const [existing] = await tx.select().from(payments).where(eq(payments.idempotencyKey, idempotencyKey)).limit(1);
    if (existing) {
      if (existing.orderId !== order.id) throw new Error("PAYMENT_IDEMPOTENCY_CONFLICT");
      return { order, payment: existing, replayed: true };
    }
    const [inserted] = await tx.insert(payments).values({ orderId: order.id, restaurantId: order.restaurantId, provider: adapter.provider, idempotencyKey, amountKopecks: order.totalKopecks, currency: "RUB", status: "pending" });
    const paymentId = Number(inserted.insertId);
    const [payment] = await tx.select().from(payments).where(eq(payments.id, paymentId)).limit(1);
    if (!payment) throw new Error("PAYMENT_RECORD_CREATE_FAILED");
    await syncOrderLedger(tx, { ...order, paymentStatus: "pending", status: "placed", deliveryFeeKopecks: order.deliveryFeeKopecks });
    await tx.update(orders).set({ paymentStatus: "pending" }).where(eq(orders.id, order.id));
    return { order, payment, replayed: false };
  });
  if (result.replayed && result.payment.providerPaymentId) return { provider: result.payment.provider, providerPaymentId: result.payment.providerPaymentId, status: result.payment.status, replayed: true };
  const intent = await adapter.createPayment({ orderId, restaurantId: result.order.restaurantId, amountKopecks: result.order.totalKopecks, currency: "RUB", idempotencyKey, description: `Заказ #${orderId}`, returnUrl: ENV.paymentCallbackUrl || undefined });
  await db.update(payments).set({ providerPaymentId: intent.providerPaymentId, status: intent.status }).where(eq(payments.id, result.payment.id));
  return { ...intent, replayed: false };
}

export async function getCustomerPaymentStatus(userId: number, orderId: number) {
  const db = await getDb();
  if (!db) throw new Error("DATABASE_UNAVAILABLE");
  const [row] = await db.select({ orderId: orders.id, restaurantId: orders.restaurantId, paymentMethod: orders.paymentMethod, orderPaymentStatus: orders.paymentStatus, provider: payments.provider, providerPaymentId: payments.providerPaymentId, status: payments.status, amountKopecks: payments.amountKopecks, currency: payments.currency }).from(orders).leftJoin(payments, eq(payments.orderId, orders.id)).where(and(eq(orders.id, orderId), eq(orders.customerId, userId))).limit(1);
  if (!row) throw new Error("ORDER_NOT_FOUND");
  return row;
}

function safeEqualHex(a: string, b: string): boolean {
  try {
    const left = Buffer.from(a, "hex");
    const right = Buffer.from(b, "hex");
    return left.length > 0 && left.length === right.length && crypto.timingSafeEqual(left, right);
  } catch { return false; }
}

/** Common HMAC helper for a future provider adapter; no secret is accepted from a request. */
export function verifyHmacSha256(rawPayload: string, signature: string | undefined, secret = ENV.paymentWebhookSecret): boolean {
  if (!secret || !signature) return false;
  const expected = crypto.createHmac("sha256", secret).update(rawPayload, "utf8").digest("hex");
  return safeEqualHex(expected, signature.replace(/^sha256=/i, ""));
}

const statusRank: Record<PaymentStatus, number> = { pending: 1, authorized: 2, paid: 3, failed: 2, cancelled: 2, refunded: 4 };

/**
 * Webhook contract is provider-neutral and intentionally strict. Provider adapters
 * must normalize their payload into this shape before this function is called.
 */
export async function processPaymentWebhook(rawPayload: string, signature?: string) {
  if (!paymentConfig.enabled) throw new Error("PAYMENTS_DISABLED");
  const adapter = getPaymentAdapter();
  if (!adapter.verifyWebhook(rawPayload, signature)) throw new Error("INVALID_PAYMENT_SIGNATURE");
  const event = adapter.parseWebhook(rawPayload);
  if (!Number.isInteger(event.orderId) || !Number.isInteger(event.restaurantId) || event.amountKopecks < 0 || event.currency !== "RUB") throw new Error("INVALID_PAYMENT_EVENT");

  const db = await getDb();
  if (!db) throw new Error("DATABASE_UNAVAILABLE");
  return db.transaction(async (tx) => {
    const [existingEvent] = await tx.select({ id: paymentEvents.id }).from(paymentEvents).where(and(eq(paymentEvents.provider, adapter.provider), eq(paymentEvents.providerEventId, event.eventId))).limit(1);
    if (existingEvent) return { accepted: true, duplicate: true };

    const [order] = await tx.select({ id: orders.id, restaurantId: orders.restaurantId, totalKopecks: orders.totalKopecks, deliveryFeeKopecks: orders.deliveryFeeKopecks, paymentMethod: orders.paymentMethod, paymentStatus: orders.paymentStatus, status: orders.status }).from(orders).where(eq(orders.id, event.orderId)).limit(1);
    if (!order || order.restaurantId !== event.restaurantId || order.paymentMethod !== "online" || order.totalKopecks !== event.amountKopecks) throw new Error("PAYMENT_ORDER_MISMATCH");

    const [payment] = await tx.select().from(payments).where(and(eq(payments.orderId, event.orderId), eq(payments.restaurantId, event.restaurantId))).limit(1);
    if (!payment || payment.provider !== adapter.provider || payment.amountKopecks !== event.amountKopecks || payment.currency !== event.currency || (payment.providerPaymentId && payment.providerPaymentId !== event.providerPaymentId)) throw new Error("PAYMENT_RECORD_MISMATCH");

    await tx.insert(paymentEvents).values({ provider: adapter.provider, providerEventId: event.eventId, providerPaymentId: event.providerPaymentId, orderId: event.orderId, restaurantId: event.restaurantId, eventType: event.eventType, payload: rawPayload });
    const currentRank = order.paymentStatus === "not_required" ? 0 : statusRank[order.paymentStatus as PaymentStatus];
    const nextRank = statusRank[event.status];
    if (nextRank >= currentRank || event.status === "refunded") {
      await tx.update(payments).set({ providerPaymentId: event.providerPaymentId, status: event.status, rawMetadata: rawPayload, paidAt: event.status === "paid" ? new Date() : payment.paidAt }).where(eq(payments.id, payment.id));
      await tx.update(orders).set({ paymentStatus: event.status }).where(eq(orders.id, order.id));
      await syncOrderLedger(tx, { ...order, paymentStatus: event.status });
    }
    return { accepted: true, duplicate: false, orderId: order.id, status: event.status };
  });
}
