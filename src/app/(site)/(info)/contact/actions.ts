"use server";

import { getCurrentUser } from "@/server/auth/session";
import { requestMeta, runAction } from "@/server/http/action";
import { rateLimit } from "@/server/services/rate-limit";
import { createSupportTicket } from "@/server/services/users";
import { notifyStaff } from "@/server/services/notifications";
import { getSettings } from "@/server/services/settings";
import { sendEmail } from "@/server/providers/email";
import { contactSchema, zodFieldErrors, type ActionResult } from "@/lib/schemas";
import { CONTACT_CATEGORIES } from "@/components/info/contact-categories";

/** Public contact form → support_tickets. Rate-limited per user / hashed IP; a honeypot field filters simple bots. */
export async function submitContactAction(input: unknown): Promise<ActionResult<{ reference: string }>> {
  const parsed = contactSchema.safeParse(input);
  if (!parsed.success) return { ok: false, fieldErrors: zodFieldErrors(parsed.error), message: "入力内容を確認してください" };
  const honeypot = typeof input === "object" && input !== null && "website" in input ? String((input as { website?: unknown }).website ?? "") : "";
  const meta = await requestMeta();

  return runAction(async () => {
    const user = await getCurrentUser();
    const who = user?.id ?? meta.ipHash ?? "anonymous";
    await rateLimit(`contact:${who}`, 5, 3600);
    await rateLimit(`contact-day:${who}`, 20, 86400);
    // Bots that fill the hidden field get a normal-looking response but nothing is stored.
    if (honeypot.trim()) return { reference: "--------" };

    const v = parsed.data;
    const name = v.name && v.name.trim() ? v.name.trim() : null;
    const id = await createSupportTicket({
      userId: user?.id ?? null,
      email: v.email,
      name,
      category: v.category,
      subject: v.subject,
      body: v.body,
    });
    const reference = id.replace(/-/g, "").slice(0, 8).toUpperCase();
    await notifyStaff({ title: "新しいお問い合わせがあります", body: `${CONTACT_CATEGORIES[v.category]}：${v.subject}`, link: "/admin/support" });

    // Best-effort notice to the operator's inbox (fixed recipient, never the submitter's address).
    const settings = await getSettings();
    if (settings.contactEmail) {
      await sendEmail({
        to: settings.contactEmail,
        subject: `【${settings.serviceName}】お問い合わせ（${CONTACT_CATEGORIES[v.category]}）${v.subject}`,
        text: [
          `受付番号: ${reference}`,
          `カテゴリ: ${CONTACT_CATEGORIES[v.category]}`,
          `お名前: ${name ?? "（未入力）"}`,
          `メールアドレス: ${v.email}`,
          `会員: ${user ? `${user.nickname}（${user.id}）` : "未ログイン"}`,
          "",
          `件名: ${v.subject}`,
          "",
          v.body,
        ].join("\n"),
      }).catch(() => false);
    }
    return { reference };
  });
}
