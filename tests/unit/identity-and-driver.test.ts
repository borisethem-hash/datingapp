import { describe, expect, it } from "vitest";
import { backSideRequired, combineIdentity, isAdult, isRealDate, normalizeName } from "@/domain/identity";
import { PG_TYPES } from "@/server/db/postgres";
import { reversalBucket } from "@/server/services/ledger";
import { stripeIdentity } from "@/server/services/verification";
import { isDefinitiveProviderError } from "@/server/providers/payments";

describe("年齢・日付の判定", () => {
  it("18歳の誕生日当日から成人、前日は未成年", () => {
    expect(isAdult("2008-12-01", "2026-12-01")).toBe(true);
    expect(isAdult("2008-12-02", "2026-12-01")).toBe(false);
    expect(isAdult(null, "2026-12-01")).toBe(false);
  });
  it("うるう日生まれは3月1日に18歳になる", () => {
    expect(isAdult("2008-02-29", "2026-02-28")).toBe(false);
    expect(isAdult("2008-02-29", "2026-03-01")).toBe(true);
  });
  it("存在しない日付は受け付けない", () => {
    expect(isRealDate("2000-02-31")).toBe(false);
    expect(isRealDate("2000-13-01")).toBe(false);
    expect(isRealDate("2000-02-29")).toBe(true);
    expect(isRealDate("1899-12-31")).toBe(false);
    expect(isAdult("2000-02-31", "2026-12-01")).toBe(false);
  });
});

describe("本人確認のルール", () => {
  it("マイナンバーカードとパスポートは裏面を求めない", () => {
    expect(backSideRequired("my_number_card")).toBe(false);
    expect(backSideRequired("passport")).toBe(false);
    expect(backSideRequired("drivers_license")).toBe(true);
  });
  it("確認方法ごとに結果を合成する", () => {
    expect(combineIdentity("document", "verified", "unverified")).toBe("verified");
    expect(combineIdentity("stripe", "unverified", "verified")).toBe("verified");
    expect(combineIdentity("both", "verified", "pending")).toBe("pending");
    expect(combineIdentity("both", "verified", "rejected")).toBe("rejected");
    expect(combineIdentity("both", "verified", "verified")).toBe("verified");
  });
  it("氏名の表記ゆれを吸収する", () => {
    expect(normalizeName("山田　太郎")).toBe(normalizeName("山田 太郎"));
    expect(normalizeName("ﾔﾏﾀﾞ ﾀﾛｳ")).toBe(normalizeName("ヤマダ タロウ"));
  });
  it("Stripe アカウントの状態を本人確認の結果に変換する", () => {
    const base = { charges_enabled: true, payouts_enabled: true, details_submitted: true, requirements_due: [], disabled_reason: null };
    expect(stripeIdentity(base)).toBe("verified");
    expect(stripeIdentity({ ...base, payouts_enabled: false, requirements_due: ["x"] })).toBe("requires_action");
    expect(stripeIdentity({ ...base, payouts_enabled: false })).toBe("pending");
    expect(stripeIdentity({ ...base, charges_enabled: false, disabled_reason: "rejected.fraud" })).toBe("rejected");
    expect(stripeIdentity(null)).toBe("unverified");
  });
});

describe("データベースドライバーの型変換", () => {
  it("JSON は二重にエンコードされない（設定・通知設定・Webhook が文字列として保存される不具合の再発防止）", () => {
    const json = JSON.stringify({ a: 1, b: ["x"] });
    expect(PG_TYPES.json.serialize(json)).toBe(json);
    expect(PG_TYPES.json.serialize({ a: 1 })).toBe('{"a":1}');
    expect(PG_TYPES.json.from).toEqual([114, 3802]);
    expect(PG_TYPES.json.parse(json)).toEqual({ a: 1, b: ["x"] });
  });
});

describe("金銭処理の補助ルール", () => {
  it("送金中・送金済みの報酬の取消は、次回の出金可能額から差し引く", () => {
    expect(reversalBucket("pending")).toBe("pending");
    expect(reversalBucket("held")).toBe("held");
    expect(reversalBucket("available")).toBe("available");
    expect(reversalBucket("processing")).toBe("available");
    expect(reversalBucket("paid")).toBe("available");
  });
  it("結果が確定しないエラーは失敗として扱わない（二重送金の防止）", () => {
    expect(isDefinitiveProviderError({ statusCode: 400 })).toBe(true);
    expect(isDefinitiveProviderError({ statusCode: 402 })).toBe(true);
    expect(isDefinitiveProviderError({ statusCode: 409 })).toBe(false);
    expect(isDefinitiveProviderError({ statusCode: 429 })).toBe(false);
    expect(isDefinitiveProviderError({ statusCode: 500 })).toBe(false);
    expect(isDefinitiveProviderError(new Error("timeout"))).toBe(false);
  });
});
