import type { Metadata } from "next";
import Link from "next/link";
import { ChevronRight, Clock, HelpCircle, Mail, ShieldAlert } from "lucide-react";
import { InfoHero } from "@/components/info/info-hero";
import { ContactForm } from "@/components/info/contact-form";
import { isContactCategory } from "@/components/info/contact-categories";
import { getCurrentUser } from "@/server/auth/session";
import { getSettings } from "@/server/services/settings";

export const metadata: Metadata = { title: "お問い合わせ", description: "サービスに関するご質問、お支払い、トラブルのご報告などはこちらからお問い合わせください。" };

export default async function ContactPage({ searchParams }: { searchParams: Promise<{ category?: string }> }) {
  const [sp, user, settings] = await Promise.all([searchParams, getCurrentUser(), getSettings()]);
  const category = isContactCategory(sp.category) ? sp.category : "other";
  const email = user?.email && !user.email.endsWith("@invalid.local") ? user.email : "";

  return (
    <>
      <InfoHero
        kicker="お問い合わせ"
        title="お問い合わせ"
        icon={Mail}
        lead={`${settings.serviceName}に関するご質問、お支払いや通話のトラブル、ご意見・ご要望などをお寄せください。内容を確認のうえ、運営スタッフからメールでご連絡します。`}
      />
      <div className="mx-auto grid max-w-5xl gap-8 px-4 py-8 md:py-10 lg:grid-cols-[minmax(0,1fr)_18rem]">
        <div className="min-w-0">
          <ContactForm defaultEmail={email} defaultName={user?.nickname ?? ""} defaultCategory={category} loggedIn={!!user} />
        </div>
        <aside className="space-y-3 text-sm">
          <div className="rounded-2xl border border-highlight/40 bg-highlight-soft p-4">
            <p className="flex items-center gap-1.5 font-bold">
              <ShieldAlert className="size-4 text-warning" aria-hidden />
              緊急の場合
            </p>
            <p className="mt-1 leading-6 text-muted-foreground">身の危険を感じる場合は、ためらわずに警察（110番）へご連絡ください。通話中のトラブルは、通話画面の「通報・緊急終了」からもご報告いただけます。</p>
          </div>
          <div className="rounded-2xl border border-border/80 bg-white p-4 shadow-card">
            <p className="flex items-center gap-1.5 font-bold">
              <Clock className="size-4 text-primary" aria-hidden />
              お返事について
            </p>
            <p className="mt-1 leading-6 text-muted-foreground">
              通常、3営業日以内を目安にメールでお返事します。内容によってはお時間をいただく場合があります。
              {settings.legal.businessHours && <span className="mt-1 block">受付時間：{settings.legal.businessHours}</span>}
            </p>
          </div>
          <div className="rounded-2xl border border-border/80 bg-white p-4 shadow-card">
            <p className="flex items-center gap-1.5 font-bold">
              <HelpCircle className="size-4 text-primary" aria-hidden />
              お問い合わせの前に
            </p>
            <ul className="mt-2 space-y-1">
              {[
                { href: "/how-it-works#faq", label: "よくある質問" },
                { href: "/refund-policy", label: "キャンセル・返金ポリシー" },
                { href: "/safety", label: "安心・安全への取り組み" },
                ...(user ? [{ href: "/mypage/payments", label: "お支払い・領収書" }] : []),
              ].map((l) => (
                <li key={l.href}>
                  <Link href={l.href} className="inline-flex items-center gap-1 text-muted-foreground hover:text-primary hover:underline">
                    <ChevronRight className="size-3.5" aria-hidden />
                    {l.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        </aside>
      </div>
    </>
  );
}
