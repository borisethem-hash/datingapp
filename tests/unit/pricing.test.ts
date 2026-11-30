import { describe, expect, it } from "vitest";
import {
  authorizationAmount,
  billableMinutes,
  computeCallCharge,
  includedTax,
  maxMinuteOptions,
  validatePrice,
} from "@/domain/pricing";

describe("通話料金計算", () => {
  it("仕様書の例: 300円/分で10分25秒 → 11分 3,300円", () => {
    const c = computeCallCharge(10 * 60 + 25, 300, 60);
    expect(c.billedMinutes).toBe(11);
    expect(c.amount).toBe(3300);
  });

  it("ちょうど10分は10分課金（切り上げ境界）", () => {
    expect(billableMinutes(600, 60)).toBe(10);
    expect(billableMinutes(601, 60)).toBe(11);
    expect(billableMinutes(599, 60)).toBe(10);
  });

  it("1秒でも接続されれば1分課金、0秒は0円", () => {
    expect(billableMinutes(1, 60)).toBe(1);
    expect(computeCallCharge(0, 300, 60).amount).toBe(0);
  });

  it("小数秒は切り捨ててから判定する", () => {
    expect(billableMinutes(60.9, 60)).toBe(1);
    expect(billableMinutes(0.4, 60)).toBe(0);
  });

  it("承認額（最大通話時間）を超えて請求しない", () => {
    // 30分承認で、遅延終了により30分3秒接続されたケース
    const c = computeCallCharge(30 * 60 + 3, 300, 30);
    expect(c.billedMinutes).toBe(30);
    expect(c.amount).toBe(9000);
    expect(c.amount).toBeLessThanOrEqual(authorizationAmount(300, 30));
  });

  it("仕様書の例: 300円/分×30分 承認9,000円、10分通話で3,000円", () => {
    expect(authorizationAmount(300, 30)).toBe(9000);
    expect(computeCallCharge(600, 300, 30).amount).toBe(3000);
  });

  it("金額は常に整数", () => {
    for (let s = 0; s < 4000; s += 37) {
      expect(Number.isInteger(computeCallCharge(s, 310, 60).amount)).toBe(true);
    }
  });

  it("不正な入力を拒否する", () => {
    expect(() => computeCallCharge(10, 299.5, 60)).toThrow();
    expect(() => computeCallCharge(-1, 300, 60)).toThrow();
    expect(() => authorizationAmount(300, 0)).toThrow();
  });
});

describe("料金設定バリデーション", () => {
  const rules = { minPricePerMinute: 100, maxPricePerMinute: 1000, priceStep: 10 };
  it("範囲・刻みを検証する", () => {
    expect(validatePrice(300, rules)).toBeNull();
    expect(validatePrice(90, rules)).toMatch(/以上/);
    expect(validatePrice(1010, rules)).toMatch(/以下/);
    expect(validatePrice(305, rules)).toMatch(/単位/);
    expect(validatePrice(300.5, rules)).toMatch(/整数/);
  });
});

describe("最大通話時間の選択肢", () => {
  it("上限以下のみ、上限そのものを含む", () => {
    expect(maxMinuteOptions(60)).toEqual([5, 10, 15, 20, 30, 45, 60]);
    expect(maxMinuteOptions(60, 25)).toEqual([5, 10, 15, 20, 25]);
    expect(maxMinuteOptions(60, 0)).toEqual([]);
  });
});

describe("内税計算", () => {
  it("10%内税（切り捨て）", () => {
    expect(includedTax(3300, 1000)).toBe(300);
    expect(includedTax(6000, 1000)).toBe(545);
  });
});
