import { describe, expect, it } from "vitest";
import { CALL_STATUSES, assertTransition, canTransition, isLive } from "@/domain/call-state";
import { computeIntervals, connectedSeconds, presentRoles, type PresenceEvent } from "@/domain/intervals";
import { holdUntil, isReleasable, scheduledPayoutDate } from "@/domain/payout";

const t0 = new Date("2026-12-01T03:00:00Z");
const at = (s: number) => new Date(t0.getTime() + s * 1000);
const ev = (type: PresenceEvent["type"], role: PresenceEvent["role"], s: number, connectionId = `${role}-1`): PresenceEvent => ({
  type,
  role,
  connectionId,
  at: at(s),
});

describe("通話ステータス遷移", () => {
  it("正常系の遷移を許可する", () => {
    const path = ["requested", "ringing", "accepted", "connecting", "active", "reconnecting", "active", "ending", "completed"] as const;
    for (let i = 0; i < path.length - 1; i++) expect(canTransition(path[i]!, path[i + 1]!)).toBe(true);
  });

  it("不正な遷移を拒否する", () => {
    expect(() => assertTransition("requested", "active")).toThrow();
    expect(() => assertTransition("completed", "active")).toThrow();
    expect(() => assertTransition("ringing", "completed")).toThrow();
    expect(() => assertTransition("active", "requested")).toThrow();
  });

  it("終了状態からはどこにも遷移しない", () => {
    for (const terminal of ["completed", "rejected", "missed", "cancelled", "failed"] as const) {
      for (const to of CALL_STATUSES) expect(canTransition(terminal, to)).toBe(false);
      expect(isLive(terminal)).toBe(false);
    }
  });
});

describe("課金区間の算出", () => {
  it("双方が入室しマイクを公開した時点から課金", () => {
    const events = [
      ev("joined", "customer", 0),
      ev("audio_on", "customer", 2),
      ev("joined", "creator", 10),
      ev("audio_on", "creator", 12),
      ev("end", null, 12 + 625),
    ];
    const intervals = computeIntervals(events);
    expect(intervals).toHaveLength(1);
    expect(connectedSeconds(intervals, at(10000))).toBe(625);
  });

  it("再接続中は課金しない", () => {
    const events = [
      ev("audio_on", "customer", 0),
      ev("audio_on", "creator", 0),
      ev("left", "creator", 100),
      ev("audio_on", "creator", 160, "creator-2"),
      ev("end", null, 260),
    ];
    const intervals = computeIntervals(events);
    expect(intervals).toHaveLength(2);
    expect(connectedSeconds(intervals, at(1000))).toBe(200);
  });

  it("Webhookの重複・順序逆転でも同じ結果", () => {
    const base = [ev("audio_on", "customer", 0), ev("audio_on", "creator", 5), ev("left", "customer", 65), ev("end", null, 70)];
    const shuffled = [base[3]!, base[1]!, base[0]!, base[2]!, base[1]!, base[0]!];
    expect(connectedSeconds(computeIntervals(shuffled), at(1000))).toBe(connectedSeconds(computeIntervals(base), at(1000)));
    expect(connectedSeconds(computeIntervals(base), at(1000))).toBe(60);
  });

  it("別端末からの接続（新接続→旧切断の順）を切断と誤認しない", () => {
    const events = [
      ev("audio_on", "customer", 0, "c-old"),
      ev("audio_on", "creator", 0),
      ev("audio_on", "customer", 30, "c-new"),
      ev("left", "customer", 31, "c-old"),
      ev("end", null, 120),
    ];
    const intervals = computeIntervals(events);
    expect(intervals).toHaveLength(1);
    expect(connectedSeconds(intervals, at(1000))).toBe(120);
  });

  it("片方しか入室していない間は0秒", () => {
    const events = [ev("audio_on", "customer", 0), ev("end", null, 300)];
    expect(connectedSeconds(computeIntervals(events), at(1000))).toBe(0);
  });

  it("進行中の区間は現在時刻まで計測", () => {
    const events = [ev("audio_on", "customer", 0), ev("audio_on", "creator", 0)];
    expect(connectedSeconds(computeIntervals(events), at(42))).toBe(42);
    expect(presentRoles(events)).toEqual({ customer: true, creator: true });
  });
});

describe("支払予定日", () => {
  it("確定から14日後の翌日0時(JST)に支払可能", () => {
    const captured = new Date("2026-12-01T06:00:00Z"); // 15:00 JST
    const until = holdUntil(captured, 14);
    expect(until.toISOString()).toBe("2026-12-15T15:00:00.000Z"); // 2026-12-16 00:00 JST
    expect(scheduledPayoutDate(until)).toBe("2026-12-16");
    expect(isReleasable(until, new Date("2026-12-15T14:59:59Z"))).toBe(false);
    expect(isReleasable(until, new Date("2026-12-15T15:00:00Z"))).toBe(true);
  });

  it("保留0日なら即時", () => {
    const captured = new Date("2026-12-01T06:00:00Z");
    expect(holdUntil(captured, 0).getTime()).toBe(captured.getTime());
  });
});
