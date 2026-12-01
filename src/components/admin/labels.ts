/**
 * Japanese labels + badge tones for admin tables. Pure data (no server-only imports) so both
 * Server and Client Components can use it.
 */
export type Tone = "default" | "success" | "warning" | "danger" | "info";
export interface LabelTone {
  label: string;
  tone: Tone;
}

function lookup(map: Record<string, LabelTone>, key: string | null | undefined): LabelTone {
  if (!key) return { label: "-", tone: "default" };
  return map[key] ?? { label: key, tone: "default" };
}

export const ROLE_LABELS: Record<string, string> = {
  customer: "会員",
  creator: "出品者",
  moderator: "モデレーター",
  admin: "管理者",
};

const ACCOUNT_STATUS: Record<string, LabelTone> = {
  active: { label: "有効", tone: "success" },
  suspended: { label: "一時停止", tone: "warning" },
  banned: { label: "永久停止", tone: "danger" },
  deleted: { label: "退会済み", tone: "default" },
};
export const accountStatus = (s: string | null | undefined) => lookup(ACCOUNT_STATUS, s);

const CREATOR_STATUS: Record<string, LabelTone> = {
  draft: { label: "下書き", tone: "default" },
  pending_review: { label: "審査待ち", tone: "warning" },
  approved: { label: "承認済み", tone: "success" },
  rejected: { label: "否認", tone: "danger" },
  suspended: { label: "停止中", tone: "danger" },
  hidden: { label: "非公開", tone: "default" },
};
export const creatorStatus = (s: string | null | undefined) => lookup(CREATOR_STATUS, s);
export const CREATOR_STATUS_KEYS = Object.keys(CREATOR_STATUS);

const VERIFICATION: Record<string, LabelTone> = {
  unverified: { label: "未確認", tone: "default" },
  pending: { label: "確認中", tone: "warning" },
  verified: { label: "本人確認済み", tone: "success" },
  rejected: { label: "否認", tone: "danger" },
  requires_action: { label: "追加情報が必要", tone: "warning" },
};
export const verificationStatus = (s: string | null | undefined) => lookup(VERIFICATION, s);

const IDENTITY: Record<string, LabelTone> = {
  submitted: { label: "確認待ち", tone: "warning" },
  approved: { label: "承認", tone: "success" },
  rejected: { label: "否認", tone: "danger" },
  withdrawn: { label: "取り下げ", tone: "default" },
};
export const identityStatus = (s: string | null | undefined) => lookup(IDENTITY, s);

const DISPUTE: Record<string, LabelTone> = {
  warning_needs_response: { label: "照会（要回答）", tone: "warning" },
  warning_under_review: { label: "照会（確認中）", tone: "warning" },
  warning_closed: { label: "照会（終了）", tone: "default" },
  needs_response: { label: "要回答", tone: "danger" },
  under_review: { label: "審査中", tone: "warning" },
  won: { label: "勝訴", tone: "success" },
  lost: { label: "敗訴", tone: "default" },
};
export const disputeStatus = (s: string | null | undefined) => lookup(DISPUTE, s);

export const CALL_EVENT_LABELS: Record<string, string> = {
  requested: "通話の申し込み",
  status_changed: "状態の変更",
  token_issued: "参加トークンの発行",
  participant_joined: "入室",
  participant_left: "退室",
  track_published: "音声オン",
  track_unpublished: "音声オフ",
  call_ended: "通話終了",
  room_finished: "ルーム終了",
};

const PROFILE_REVIEW: Record<string, LabelTone> = {
  pending: { label: "未審査", tone: "warning" },
  approved: { label: "承認", tone: "success" },
  rejected: { label: "否認", tone: "danger" },
};
export const profileReviewStatus = (s: string | null | undefined) => lookup(PROFILE_REVIEW, s);

const CALL_STATUS: Record<string, LabelTone> = {
  requested: { label: "決済待ち", tone: "default" },
  ringing: { label: "呼び出し中", tone: "info" },
  accepted: { label: "応答済み", tone: "info" },
  connecting: { label: "接続中", tone: "info" },
  active: { label: "通話中", tone: "info" },
  reconnecting: { label: "再接続中", tone: "warning" },
  ending: { label: "終了処理中", tone: "warning" },
  completed: { label: "完了", tone: "success" },
  rejected: { label: "応答拒否", tone: "default" },
  missed: { label: "不在", tone: "default" },
  cancelled: { label: "キャンセル", tone: "default" },
  failed: { label: "失敗", tone: "danger" },
};
export const callStatus = (s: string | null | undefined) => lookup(CALL_STATUS, s);
export const CALL_STATUS_KEYS = Object.keys(CALL_STATUS);

export const END_REASON_LABELS: Record<string, string> = {
  customer_ended: "購入者が終了",
  creator_ended: "出品者が終了",
  limit_reached: "上限時間に到達",
  disconnected: "切断",
  admin_terminated: "運営が終了",
  blocked: "ブロック",
  emergency: "緊急終了",
  rejected: "応答拒否",
  missed: "不在",
  cancelled: "キャンセル",
  payment_failed: "決済失敗",
  connect_timeout: "接続タイムアウト",
  creator_unavailable: "出品者が対応不可",
  system: "システム",
};

const PAYMENT_STATUS: Record<string, LabelTone> = {
  requires_payment_method: { label: "支払い方法待ち", tone: "default" },
  requires_action: { label: "認証待ち", tone: "warning" },
  processing: { label: "処理中", tone: "info" },
  authorized: { label: "与信済み", tone: "info" },
  captured: { label: "確定", tone: "success" },
  partially_refunded: { label: "一部返金", tone: "warning" },
  refunded: { label: "返金済み", tone: "default" },
  canceled: { label: "取消", tone: "default" },
  failed: { label: "失敗", tone: "danger" },
  capture_failed: { label: "確定失敗", tone: "danger" },
  disputed: { label: "チャージバック", tone: "danger" },
};
export const paymentStatus = (s: string | null | undefined) => lookup(PAYMENT_STATUS, s);
export const PAYMENT_STATUS_KEYS = Object.keys(PAYMENT_STATUS);

const REFUND_STATUS: Record<string, LabelTone> = {
  pending: { label: "処理中", tone: "warning" },
  succeeded: { label: "完了", tone: "success" },
  failed: { label: "失敗", tone: "danger" },
  canceled: { label: "取消", tone: "default" },
};
export const refundStatus = (s: string | null | undefined) => lookup(REFUND_STATUS, s);

const PAYOUT_STATUS: Record<string, LabelTone> = {
  processing: { label: "処理中", tone: "info" },
  paid: { label: "着金済み", tone: "success" },
  failed: { label: "失敗", tone: "danger" },
  canceled: { label: "取消", tone: "default" },
};
export const payoutStatus = (s: string | null | undefined) => lookup(PAYOUT_STATUS, s);

const EARNING_STATUS: Record<string, LabelTone> = {
  pending: { label: "確定待ち", tone: "default" },
  held: { label: "保留中", tone: "warning" },
  available: { label: "出金可能", tone: "info" },
  processing: { label: "出金処理中", tone: "info" },
  paid: { label: "支払済み", tone: "success" },
  failed: { label: "失敗", tone: "danger" },
  reversed: { label: "取消", tone: "default" },
};
export const earningStatus = (s: string | null | undefined) => lookup(EARNING_STATUS, s);
export const EARNING_STATUS_KEYS = Object.keys(EARNING_STATUS);

const RESERVATION_TONES: Record<string, Tone> = {
  pending: "warning",
  confirmed: "info",
  in_progress: "info",
  completed: "success",
  rejected: "default",
  expired: "default",
  no_show_customer: "danger",
  no_show_creator: "danger",
};
export const reservationTone = (s: string): Tone => RESERVATION_TONES[s] ?? "default";

const REPORT_STATUS: Record<string, LabelTone> = {
  open: { label: "未対応", tone: "danger" },
  in_review: { label: "対応中", tone: "warning" },
  resolved: { label: "解決済み", tone: "success" },
  dismissed: { label: "却下", tone: "default" },
};
export const reportStatus = (s: string | null | undefined) => lookup(REPORT_STATUS, s);
export const REPORT_STATUS_KEYS = ["open", "in_review", "resolved", "dismissed"] as const;
export type ReportStatus = (typeof REPORT_STATUS_KEYS)[number];

const APPEAL_STATUS: Record<string, LabelTone> = {
  open: { label: "未対応", tone: "danger" },
  accepted: { label: "承認", tone: "success" },
  rejected: { label: "却下", tone: "default" },
};
export const appealStatus = (s: string | null | undefined) => lookup(APPEAL_STATUS, s);

const SUPPORT_STATUS: Record<string, LabelTone> = {
  open: { label: "未対応", tone: "danger" },
  in_progress: { label: "対応中", tone: "warning" },
  closed: { label: "完了", tone: "success" },
};
export const supportStatus = (s: string | null | undefined) => lookup(SUPPORT_STATUS, s);
export const SUPPORT_STATUS_KEYS = ["open", "in_progress", "closed"] as const;
export type SupportStatus = (typeof SUPPORT_STATUS_KEYS)[number];

export const SUPPORT_CATEGORY_LABELS: Record<string, string> = {
  account: "アカウント",
  payment: "お支払い",
  call: "通話",
  creator: "出品者",
  report: "通報",
  other: "その他",
};

const JOB_STATUS: Record<string, LabelTone> = {
  running: { label: "実行中", tone: "info" },
  succeeded: { label: "成功", tone: "success" },
  failed: { label: "失敗", tone: "danger" },
  skipped: { label: "スキップ", tone: "default" },
};
export const jobStatus = (s: string | null | undefined) => lookup(JOB_STATUS, s);

export const JOB_LABELS: Record<string, string> = {
  reconcile: "定期整合処理",
  payouts: "報酬確定・出金",
};

export const AUDIENCE_LABELS: Record<string, string> = {
  all: "全員",
  customers: "購入者のみ",
  creators: "出品者のみ",
};

const MODE: Record<string, LabelTone> = {
  demo: { label: "デモ", tone: "default" },
  test: { label: "テスト", tone: "warning" },
  live: { label: "本番", tone: "success" },
};
export const paymentMode = (s: string | null | undefined) => lookup(MODE, s);

export const AUDIT_ACTION_LABELS: Record<string, string> = {
  "role.grant": "権限付与",
  "role.revoke": "権限削除",
  "creator.invite": "出品者招待",
  "creator.review.approved": "プロフィール承認",
  "creator.review.rejected": "プロフィール否認",
  "report.update": "通報の更新",
  "appeal.accepted": "異議申し立て承認",
  "appeal.rejected": "異議申し立て却下",
  "moderation.warning": "注意・警告",
  "moderation.suspend": "一時停止",
  "moderation.ban": "永久停止",
  "moderation.hide_profile": "プロフィール非公開",
  "moderation.unhide_profile": "プロフィール再公開",
  "moderation.restore": "停止解除",
  "review.hidden": "レビュー非公開",
  "review.published": "レビュー再公開",
  "support.update": "問い合わせ更新",
  "settings.update": "設定変更",
  "category.create": "カテゴリー作成",
  "category.update": "カテゴリー更新",
  "announcement.create": "お知らせ作成",
  "export.csv": "CSV出力",
  "payment.refund": "返金",
  "payouts.run_manual": "出金ジョブ手動実行",
  "payout.resolve.paid": "出金を着金済みに確定",
  "payout.resolve.failed": "出金を未送金に確定",
  "jobs.run_manual": "整合ジョブ手動実行",
  "identity.view": "本人確認書類の閲覧",
  "identity.approved": "本人確認の承認",
  "identity.rejected": "本人確認の否認",
  "identity.revoke": "本人確認の取り消し",
  "call.terminate": "通話の強制終了",
  "reservation.cancel": "予約のキャンセル",
  "creator.invite.revoke": "出品者招待の取り消し",
  "announcement.update": "お知らせ編集",
  "announcement.publish": "お知らせ公開",
  "announcement.delete": "お知らせ削除",
};
