import { describe, expect, it } from "vitest";
import { applyBps, splitRefund, splitRevenue, type FeePolicy } from "@/domain/fees";

const policy: FeePolicy = { feeRateBps: 1500, rounding: "floor", paymentFeeBearer: "platform", paymentFeeRateBps: 360 };

describe("手数料・報酬計算", () => {
  it("仕様書の例: 6,000円 → 運営900円 / 出品者5,100円", () => {
    const s = splitRevenue(6000, policy);
    expect(s.platformFee).toBe(900);
    expect(s.creatorNet).toBe(5100);
    expect(s.paymentFee).toBe(0);
    expect(s.applicationFee).toBe(900);
  });

  it("合計は常に総額と一致する（端数あり）", () => {
    for (const gross of [0, 1, 7, 99, 310, 3330, 12345, 999990]) {
      for (const rounding of ["floor", "round", "ceil"] as const) {
        const s = splitRevenue(gross, { ...policy, rounding });
        expect(s.platformFee + s.paymentFee + s.creatorNet).toBe(gross);
        expect(s.creatorNet).toBeGreaterThanOrEqual(0);
      }
    }
  });

  it("端数処理ルールを切り替えられる", () => {
    // 3330 * 15% = 499.5
    expect(applyBps(3330, 1500, "floor")).toBe(499);
    expect(applyBps(3330, 1500, "round")).toBe(500);
    expect(applyBps(3330, 1500, "ceil")).toBe(500);
    // 3310 * 15% = 496.5 / 3320 * 15% = 498
    expect(applyBps(3320, 1500, "ceil")).toBe(498);
  });

  it("決済手数料を出品者負担にした場合", () => {
    const s = splitRevenue(10000, { ...policy, paymentFeeBearer: "creator" });
    expect(s.platformFee).toBe(1500);
    expect(s.paymentFee).toBe(360);
    expect(s.creatorNet).toBe(8140);
    expect(s.applicationFee).toBe(1860);
  });
});

describe("返金時の報酬調整", () => {
  it("全額返金で出品者報酬が全額取り消される", () => {
    const r = splitRefund({ gross: 6000, creatorNet: 5100, alreadyRefunded: 0, alreadyReversed: 0, refund: 6000 });
    expect(r.creatorReversal).toBe(5100);
    expect(r.platformFeeRefund).toBe(900);
  });

  it("一部返金は按分、分割返金の合計は全額返金と一致", () => {
    const first = splitRefund({ gross: 3330, creatorNet: 2831, alreadyRefunded: 0, alreadyReversed: 0, refund: 1000 });
    expect(first.creatorReversal).toBe(Math.floor((2831 * 1000) / 3330));
    const second = splitRefund({
      gross: 3330,
      creatorNet: 2831,
      alreadyRefunded: 1000,
      alreadyReversed: first.creatorReversal,
      refund: 2330,
    });
    expect(first.creatorReversal + second.creatorReversal).toBe(2831);
    expect(first.refund + second.refund).toBe(3330);
  });

  it("決済額を超える返金を拒否する", () => {
    expect(() =>
      splitRefund({ gross: 3000, creatorNet: 2550, alreadyRefunded: 2000, alreadyReversed: 1700, refund: 1001 }),
    ).toThrow();
  });
});
