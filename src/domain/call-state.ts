/**
 * Call session state machine. Every status change on the server goes through assertTransition().
 */
export const CALL_STATUSES = [
  "requested",
  "ringing",
  "accepted",
  "connecting",
  "active",
  "reconnecting",
  "ending",
  "completed",
  "rejected",
  "missed",
  "cancelled",
  "failed",
] as const;

export type CallStatus = (typeof CALL_STATUSES)[number];

export const LIVE_STATUSES: readonly CallStatus[] = [
  "requested",
  "ringing",
  "accepted",
  "connecting",
  "active",
  "reconnecting",
  "ending",
];

export const TERMINAL_STATUSES: readonly CallStatus[] = ["completed", "rejected", "missed", "cancelled", "failed"];

/** States where both parties may hold a media token / be in the room. */
export const MEDIA_STATUSES: readonly CallStatus[] = ["accepted", "connecting", "active", "reconnecting"];

const TRANSITIONS: Record<CallStatus, readonly CallStatus[]> = {
  requested: ["ringing", "cancelled", "failed"],
  ringing: ["accepted", "rejected", "missed", "cancelled", "failed"],
  accepted: ["connecting", "active", "ending", "cancelled", "failed"],
  connecting: ["active", "ending", "failed", "cancelled"],
  active: ["reconnecting", "ending"],
  reconnecting: ["active", "ending"],
  ending: ["completed", "failed"],
  completed: [],
  rejected: [],
  missed: [],
  cancelled: [],
  failed: [],
};

export function canTransition(from: CallStatus, to: CallStatus): boolean {
  return TRANSITIONS[from].includes(to);
}

export class InvalidTransitionError extends Error {
  constructor(
    public readonly from: CallStatus,
    public readonly to: CallStatus,
  ) {
    super(`Invalid call status transition: ${from} -> ${to}`);
    this.name = "InvalidTransitionError";
  }
}

export function assertTransition(from: CallStatus, to: CallStatus): void {
  if (!canTransition(from, to)) throw new InvalidTransitionError(from, to);
}

export function isLive(status: CallStatus): boolean {
  return LIVE_STATUSES.includes(status);
}

export function isTerminal(status: CallStatus): boolean {
  return TERMINAL_STATUSES.includes(status);
}

export const CALL_STATUS_LABELS: Record<CallStatus, string> = {
  requested: "支払い承認待ち",
  ringing: "呼び出し中",
  accepted: "応答済み",
  connecting: "接続中",
  active: "通話中",
  reconnecting: "再接続中",
  ending: "終了処理中",
  completed: "通話完了",
  rejected: "拒否されました",
  missed: "応答なし",
  cancelled: "キャンセル",
  failed: "接続失敗",
};
