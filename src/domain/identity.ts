/**
 * Identity verification rules (本人確認). Pure logic shared by the form, the API and the admin console.
 */
export const DOCUMENT_TYPES = {
  drivers_license: { label: "運転免許証", back: "required" },
  my_number_card: { label: "マイナンバーカード（顔写真のある表面のみ）", back: "forbidden" },
  passport: { label: "パスポート", back: "none" },
  residence_card: { label: "在留カード", back: "required" },
  special_resident: { label: "特別永住者証明書", back: "required" },
} as const;

export type DocumentType = keyof typeof DOCUMENT_TYPES;
export const DOCUMENT_TYPE_KEYS = Object.keys(DOCUMENT_TYPES) as [DocumentType, ...DocumentType[]];

/** Includes rows that were verified before document review existed. */
export const DOCUMENT_LABELS: Record<string, string> = {
  ...Object.fromEntries(DOCUMENT_TYPE_KEYS.map((k) => [k, DOCUMENT_TYPES[k].label])),
  external: "外部サービスで確認済み",
};

export function backSideRequired(type: DocumentType): boolean {
  return DOCUMENT_TYPES[type].back === "required";
}

/**
 * document: our staff review an ID document (Stripe is only used for payouts)
 * stripe:   Stripe Connect's identity check is enough
 * both:     both checks must have succeeded
 */
export const IDENTITY_METHODS = ["document", "stripe", "both"] as const;
export type IdentityMethod = (typeof IDENTITY_METHODS)[number];

export type IdentityStatus = "unverified" | "pending" | "verified" | "rejected" | "requires_action";

export function combineIdentity(method: IdentityMethod, document: IdentityStatus, stripe: IdentityStatus): IdentityStatus {
  if (method === "document") return document;
  if (method === "stripe") return stripe;
  for (const s of ["rejected", "requires_action", "unverified", "pending"] as const) {
    if (document === s || stripe === s) return s;
  }
  return "verified";
}

/** Calendar age check in Japan time: turns 18 on the birthday (YYYY-MM-DD strings compare lexically). */
export function isAdult(dateOfBirth: string | null, todayJst: string, years = 18): boolean {
  if (!dateOfBirth || !isRealDate(dateOfBirth)) return false;
  const limit = `${String(Number(todayJst.slice(0, 4)) - years).padStart(4, "0")}${todayJst.slice(4)}`;
  return dateOfBirth <= limit;
}

/** Rejects impossible dates such as 2000-02-31 (which Date would silently roll over). */
export function isRealDate(v: string): boolean {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v);
  if (!m) return false;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const date = new Date(Date.UTC(y, mo - 1, d));
  return y >= 1900 && date.getUTCFullYear() === y && date.getUTCMonth() === mo - 1 && date.getUTCDate() === d;
}

/** Same person written differently ("山田　太郎" / "山田 太郎" / "ﾔﾏﾀﾞ ﾀﾛｳ") for duplicate detection. */
export function normalizeName(name: string): string {
  return name.normalize("NFKC").replace(/\s+/g, "").toLowerCase();
}
