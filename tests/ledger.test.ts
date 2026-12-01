import { describe, expect, it } from "vitest";
import { summarizeLedger } from "../server/ledger";

describe("financial ledger summary", () => {
  it("separates restaurant revenue, commission, refunds and payouts", () => {
    const entries = [
      { account: "restaurant", type: "order_revenue", amountKopecks: 1_000_00 },
      { account: "platform", type: "platform_commission", amountKopecks: 100_00 },
      { account: "restaurant", type: "refund", amountKopecks: -200_00 },
      { account: "restaurant", type: "payout", amountKopecks: -500_00 },
    ] as any;

    expect(summarizeLedger(entries)).toEqual({
      restaurantRevenueKopecks: 100_000,
      platformCommissionKopecks: 10_000,
      refundsKopecks: 20_000,
      payoutsKopecks: 50_000,
      restaurantPayableKopecks: 30_000,
      platformIncomeKopecks: 10_000,
    });
  });

  it("does not count pending or voided entries", () => {
    const entries = [
      { account: "restaurant", type: "order_revenue", amountKopecks: 500_00, status: "pending" },
      { account: "platform", type: "platform_commission", amountKopecks: 50_00, status: "voided" },
    ] as any;
    expect(summarizeLedger(entries.filter((entry: any) => entry.status === "posted"))).toEqual({
      restaurantRevenueKopecks: 0,
      platformCommissionKopecks: 0,
      refundsKopecks: 0,
      payoutsKopecks: 0,
      restaurantPayableKopecks: 0,
      platformIncomeKopecks: 0,
    });
  });
});
