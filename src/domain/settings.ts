import { z } from "zod";
import { IDENTITY_METHODS } from "./identity";

/**
 * Platform settings editable from /admin/settings without code changes.
 * Stored as a single JSON document (platform_settings.id = 1) and merged over these defaults.
 */
const hexColor = z.string().regex(/^#[0-9a-fA-F]{6}$/, "#RRGGBB 形式で入力してください");
const optionalText = (max: number) => z.string().max(max).nullable();

export const legalInfoSchema = z.object({
  operatorName: optionalText(100),
  representative: optionalText(100),
  address: optionalText(200),
  phone: optionalText(30),
  email: optionalText(120),
  businessHours: optionalText(100),
  additionalFees: optionalText(300),
  paymentTiming: optionalText(300),
  serviceTiming: optionalText(300),
  /** 適格請求書発行事業者の登録番号 (T + 13 digits). Printed on receipts, which then qualify as 適格簡易請求書. */
  invoiceNumber: z.string().regex(/^T\d{13}$/, "「T」と13桁の数字で入力してください（例：T1234567890123）").nullable(),
});

export const settingsSchema = z
  .object({
    serviceName: z.string().min(1).max(30),
    tagline: z.string().min(1).max(60),
    logoUrl: z.string().url().nullable(),
    brandColor: hexColor,
    accentColor: hexColor,

    feeRateBps: z.number().int().min(0).max(5000),
    feeRounding: z.enum(["floor", "round", "ceil"]),
    paymentFeeBearer: z.enum(["platform", "creator"]),
    paymentFeeRateBps: z.number().int().min(0).max(1000),
    taxRateBps: z.number().int().min(0).max(3000),

    minPricePerMinute: z.number().int().min(10).max(100000),
    maxPricePerMinute: z.number().int().min(10).max(100000),
    defaultPricePerMinute: z.number().int().min(10).max(100000),
    priceStep: z.number().int().min(1).max(1000),
    maxCallMinutes: z.number().int().min(5).max(180),

    payoutHoldDays: z.number().int().min(0).max(90),
    minPayoutAmount: z.number().int().min(1).max(1000000),

    paymentWindowSeconds: z.number().int().min(60).max(1800),
    ringTimeoutSeconds: z.number().int().min(15).max(180),
    connectTimeoutSeconds: z.number().int().min(30).max(600),
    reconnectGraceSeconds: z.number().int().min(10).max(600),
    limitWarningSeconds: z.number().int().min(30).max(600),

    reservationMinLeadMinutes: z.number().int().min(0).max(10080),
    reservationMaxAdvanceDays: z.number().int().min(1).max(180),
    reservationFreeCancelHours: z.number().int().min(0).max(168),
    reservationRequiresApproval: z.boolean(),
    reservationJoinWindowMinutes: z.number().int().min(1).max(60),
    noShowGraceMinutes: z.number().int().min(1).max(60),
    noShowLimit: z.number().int().min(1).max(20),
    reservationDurations: z.array(z.number().int().min(5).max(180)).min(1).max(8),

    publicCreatorSignup: z.boolean(),
    requireCreatorReview: z.boolean(),
    identityMethod: z.enum(IDENTITY_METHODS),
    requireCustomerIdentity: z.boolean(),
    identityImageRetentionDays: z.number().int().min(0).max(180),
    maintenanceMode: z.boolean(),
    maintenanceMessage: z.string().max(300),
    paymentsEnabled: z.boolean(),

    contactEmail: z.string().email().nullable(),
    termsVersion: z.string().min(1).max(20),
    privacyVersion: z.string().min(1).max(20),
    termsOverride: z.string().max(50000),
    legal: legalInfoSchema,
  })
  .superRefine((s, ctx) => {
    if (s.minPricePerMinute > s.maxPricePerMinute) {
      ctx.addIssue({ code: "custom", path: ["minPricePerMinute"], message: "最低料金が最高料金を上回っています" });
    }
    if (s.defaultPricePerMinute < s.minPricePerMinute || s.defaultPricePerMinute > s.maxPricePerMinute) {
      ctx.addIssue({ code: "custom", path: ["defaultPricePerMinute"], message: "標準料金は最低〜最高料金の範囲で設定してください" });
    }
  });

export type PlatformSettings = z.infer<typeof settingsSchema>;
export type LegalInfo = z.infer<typeof legalInfoSchema>;

export const DEFAULT_SETTINGS: PlatformSettings = {
  serviceName: "TalkRoom",
  tagline: "話したい人と、話したいときに。",
  logoUrl: null,
  brandColor: "#EE5A82",
  accentColor: "#FF8A65",

  feeRateBps: 1500,
  feeRounding: "floor",
  paymentFeeBearer: "platform",
  paymentFeeRateBps: 360,
  taxRateBps: 1000,

  minPricePerMinute: 100,
  maxPricePerMinute: 1000,
  defaultPricePerMinute: 300,
  priceStep: 10,
  maxCallMinutes: 60,

  payoutHoldDays: 14,
  minPayoutAmount: 1000,

  paymentWindowSeconds: 300,
  ringTimeoutSeconds: 60,
  connectTimeoutSeconds: 120,
  reconnectGraceSeconds: 60,
  limitWarningSeconds: 120,

  reservationMinLeadMinutes: 180,
  reservationMaxAdvanceDays: 30,
  reservationFreeCancelHours: 24,
  reservationRequiresApproval: true,
  reservationJoinWindowMinutes: 10,
  noShowGraceMinutes: 10,
  noShowLimit: 3,
  reservationDurations: [15, 30, 60],

  publicCreatorSignup: false,
  requireCreatorReview: true,
  identityMethod: "document",
  requireCustomerIdentity: false,
  identityImageRetentionDays: 7,
  maintenanceMode: false,
  maintenanceMessage: "ただいまメンテナンス中です。しばらくお待ちください。",
  paymentsEnabled: true,

  contactEmail: null,
  termsVersion: "2026-11-draft",
  privacyVersion: "2026-11-draft",
  termsOverride: "",
  legal: {
    operatorName: null,
    representative: null,
    address: null,
    phone: null,
    email: null,
    businessHours: null,
    additionalFees: null,
    paymentTiming: null,
    serviceTiming: null,
    invoiceNumber: null,
  },
};

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function deepMerge<T>(base: T, patch: unknown): T {
  if (!isPlainObject(base) || !isPlainObject(patch)) return (patch === undefined ? base : patch) as T;
  const out: Record<string, unknown> = { ...base };
  for (const [k, v] of Object.entries(patch)) {
    if (v === undefined) continue;
    out[k] = k in base ? deepMerge((base as Record<string, unknown>)[k], v) : v;
  }
  return out as T;
}

/** Merge stored JSON over defaults; invalid stored values fall back to defaults field-by-field. */
export function resolveSettings(stored: unknown): PlatformSettings {
  const merged = deepMerge(DEFAULT_SETTINGS, isPlainObject(stored) ? stored : {});
  const parsed = settingsSchema.safeParse(merged);
  if (parsed.success) return parsed.data;
  // Drop invalid top-level keys one by one.
  const cleaned: Record<string, unknown> = { ...merged };
  for (const issue of parsed.error.issues) {
    const key = issue.path[0];
    if (typeof key === "string") cleaned[key] = (DEFAULT_SETTINGS as Record<string, unknown>)[key];
  }
  const retry = settingsSchema.safeParse(cleaned);
  return retry.success ? retry.data : DEFAULT_SETTINGS;
}

/** The subset safe to send to every browser. */
export function publicSettings(s: PlatformSettings) {
  return {
    serviceName: s.serviceName,
    tagline: s.tagline,
    logoUrl: s.logoUrl,
    brandColor: s.brandColor,
    accentColor: s.accentColor,
    feeRateBps: s.feeRateBps,
    minPricePerMinute: s.minPricePerMinute,
    maxPricePerMinute: s.maxPricePerMinute,
    priceStep: s.priceStep,
    maxCallMinutes: s.maxCallMinutes,
    payoutHoldDays: s.payoutHoldDays,
    publicCreatorSignup: s.publicCreatorSignup,
    paymentsEnabled: s.paymentsEnabled,
    reservationFreeCancelHours: s.reservationFreeCancelHours,
    reservationDurations: s.reservationDurations,
    contactEmail: s.contactEmail,
    requireCustomerIdentity: s.requireCustomerIdentity,
  };
}
export type PublicSettings = ReturnType<typeof publicSettings>;
