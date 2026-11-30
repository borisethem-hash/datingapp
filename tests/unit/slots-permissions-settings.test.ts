import { describe, expect, it } from "vitest";
import { availableSlots, isSlotAvailable, windowsForDate } from "@/domain/slots";
import { hasPermission } from "@/domain/permissions";
import { DEFAULT_SETTINGS, resolveSettings } from "@/domain/settings";
import { jstDateString, jstToUtc } from "@/domain/time";

describe("予約の空き枠", () => {
  // 2026-12-07 is a Monday
  const weekly = [{ dayOfWeek: 1, startMinute: 20 * 60, endMinute: 22 * 60 }];
  const now = new Date("2026-12-01T00:00:00Z");

  it("曜日別の枠から30分刻みで枠を作る", () => {
    const slots = availableSlots(
      { fromDate: "2026-12-07", days: 1, durationMinutes: 30, now, minLeadMinutes: 0, maxAdvanceDays: 30 },
      weekly,
      [],
      [],
    );
    expect(slots.map((s) => s.start.toISOString())).toEqual([
      "2026-12-07T11:00:00.000Z",
      "2026-12-07T11:30:00.000Z",
      "2026-12-07T12:00:00.000Z",
      "2026-12-07T12:30:00.000Z",
    ]);
  });

  it("既存予約と重なる枠を除外（二重予約防止）", () => {
    const busy = [{ start: jstToUtc("2026-12-07", 20 * 60 + 30), end: jstToUtc("2026-12-07", 21 * 60) }];
    const slots = availableSlots(
      { fromDate: "2026-12-07", days: 1, durationMinutes: 60, now, minLeadMinutes: 0, maxAdvanceDays: 30 },
      weekly,
      [],
      busy,
    );
    expect(slots.map((s) => jstDateString(s.start) + s.start.toISOString().slice(11, 16))).toEqual(["2026-12-0712:00"]);
    expect(isSlotAvailable(jstToUtc("2026-12-07", 20 * 60), 60, weekly, [], busy)).toBe(false);
    expect(isSlotAvailable(jstToUtc("2026-12-07", 21 * 60), 60, weekly, [], busy)).toBe(true);
  });

  it("日付別の受付停止が優先される", () => {
    const overrides = [{ date: "2026-12-07", startMinute: 20 * 60, endMinute: 21 * 60, isAvailable: false }];
    expect(windowsForDate("2026-12-07", weekly, overrides)).toEqual([[21 * 60, 22 * 60]]);
  });

  it("受付締切（リードタイム）と予約可能期間を守る", () => {
    const late = new Date("2026-12-07T11:10:00Z");
    const slots = availableSlots(
      { fromDate: "2026-12-07", days: 1, durationMinutes: 30, now: late, minLeadMinutes: 60, maxAdvanceDays: 30 },
      weekly,
      [],
      [],
    );
    expect(slots[0]?.start.toISOString()).toBe("2026-12-07T12:30:00.000Z");
  });
});

describe("アクセス権限", () => {
  it("購入者は出品者機能を使えない", () => {
    expect(hasPermission(["customer"], "call:request")).toBe(true);
    expect(hasPermission(["customer"], "creator:view_earnings")).toBe(false);
    expect(hasPermission(["customer"], "admin:refunds")).toBe(false);
  });
  it("モデレーターは返金・設定を操作できない", () => {
    expect(hasPermission(["customer", "moderator"], "moderation:reports")).toBe(true);
    expect(hasPermission(["customer", "moderator"], "admin:refunds")).toBe(false);
    expect(hasPermission(["customer", "moderator"], "admin:settings")).toBe(false);
  });
  it("停止中アカウントは取引できない", () => {
    expect(hasPermission(["customer"], "call:request", "suspended")).toBe(false);
    expect(hasPermission(["customer"], "report:create", "suspended")).toBe(true);
    expect(hasPermission(["customer", "admin"], "admin:settings", "banned")).toBe(false);
  });
});

describe("運営設定", () => {
  it("未保存なら初期値（手数料15%、保留14日）", () => {
    const s = resolveSettings({});
    expect(s.feeRateBps).toBe(1500);
    expect(s.payoutHoldDays).toBe(14);
    expect(s.maxCallMinutes).toBe(60);
  });
  it("部分的な保存値をマージし、不正値は初期値に戻す", () => {
    const s = resolveSettings({ feeRateBps: 2000, maxCallMinutes: -5, legal: { operatorName: "テスト" } });
    expect(s.feeRateBps).toBe(2000);
    expect(s.maxCallMinutes).toBe(DEFAULT_SETTINGS.maxCallMinutes);
    expect(s.legal.operatorName).toBe("テスト");
    expect(s.legal.address).toBeNull();
  });
});
