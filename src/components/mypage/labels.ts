import type { CallStatus } from "@/domain/call-state";

export type Tone = "default" | "success" | "warning" | "danger" | "info";

/** payments.status → label shown to the customer. */
export const PAYMENT_STATUS: Record<string, { label: string; tone: Tone }> = {
  requires_payment_method: { label: "支払い未完了", tone: "default" },
  requires_action: { label: "カード認証待ち", tone: "warning" },
  processing: { label: "処理中", tone: "warning" },
  authorized: { label: "承認済み・精算待ち", tone: "info" },
  captured: { label: "決済完了", tone: "success" },
  partially_refunded: { label: "一部返金", tone: "warning" },
  refunded: { label: "返金済み", tone: "default" },
  canceled: { label: "請求なし", tone: "default" },
  failed: { label: "決済失敗", tone: "danger" },
  capture_failed: { label: "決済確認中", tone: "warning" },
  disputed: { label: "異議申し立て中", tone: "danger" },
};

export function paymentStatus(status: string | null | undefined): { label: string; tone: Tone } {
  if (!status) return { label: "-", tone: "default" };
  return PAYMENT_STATUS[status] ?? { label: status, tone: "default" };
}

/** Payments that have a final, receipt-worthy amount. */
export const RECEIPT_STATUSES = ["captured", "partially_refunded", "refunded"] as const;

export function hasReceipt(status: string, receiptNumber: string | null): boolean {
  return !!receiptNumber && (RECEIPT_STATUSES as readonly string[]).includes(status);
}

export const CALL_TONE: Record<CallStatus, Tone> = {
  requested: "warning",
  ringing: "info",
  accepted: "info",
  connecting: "info",
  active: "info",
  reconnecting: "warning",
  ending: "warning",
  completed: "success",
  rejected: "default",
  missed: "default",
  cancelled: "default",
  failed: "danger",
};

export const RESERVATION_TONE: Record<string, Tone> = {
  pending: "warning",
  confirmed: "success",
  in_progress: "info",
  completed: "default",
  rejected: "default",
  cancelled_by_customer: "default",
  cancelled_by_creator: "warning",
  cancelled_by_admin: "warning",
  expired: "default",
  no_show_customer: "danger",
  no_show_creator: "warning",
};
