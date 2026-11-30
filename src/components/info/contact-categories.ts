import type { z } from "zod";
import type { contactSchema } from "@/lib/schemas";

export type ContactCategory = z.infer<typeof contactSchema>["category"];

/** Labels for contactSchema.category (shared by the form and the operator notification). */
export const CONTACT_CATEGORIES: Record<ContactCategory, string> = {
  account: "アカウント・ログイン",
  payment: "お支払い・返金",
  call: "通話・予約",
  creator: "出品者について",
  report: "通報・トラブルの報告",
  other: "その他",
};

export function isContactCategory(v: string | undefined): v is ContactCategory {
  return !!v && Object.prototype.hasOwnProperty.call(CONTACT_CATEGORIES, v);
}
