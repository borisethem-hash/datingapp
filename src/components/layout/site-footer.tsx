import Link from "next/link";
import { BrandLogo } from "./brand";

const LINKS = [
  { href: "/terms", label: "利用規約" },
  { href: "/privacy", label: "プライバシーポリシー" },
  { href: "/legal", label: "特定商取引法に基づく表記" },
  { href: "/guidelines", label: "出品者ガイドライン" },
  { href: "/creator-terms", label: "出品者利用規約" },
  { href: "/prohibited", label: "禁止事項" },
  { href: "/refund-policy", label: "キャンセル・返金ポリシー" },
  { href: "/verification-policy", label: "本人確認方針" },
  { href: "/safety", label: "安心・安全への取り組み" },
  { href: "/contact", label: "お問い合わせ" },
];

export function SiteFooter({ serviceName }: { serviceName: string }) {
  return (
    <footer className="bg-seigaiha bg-seigaiha-fade mt-16 overflow-hidden border-t border-border bg-secondary/70 [--seigaiha-opacity:0.1]">
      <div className="mx-auto max-w-6xl px-4 py-10">
        <div className="flex flex-col gap-8 md:flex-row md:items-start md:justify-between">
          <div className="max-w-xs space-y-4">
            <BrandLogo name={serviceName} />
            <p className="inline-flex items-center gap-2 rounded-full border border-primary/25 bg-white px-3 py-1.5 text-xs font-bold text-primary">
              <span className="grid size-6 place-items-center rounded-full bg-cta text-[11px] text-white tabular" aria-hidden>
                18
              </span>
              18歳未満の方はご利用いただけません
            </p>
          </div>
          <nav aria-label="フッターメニュー" className="md:max-w-2xl md:flex-1">
            <ul className="grid grid-cols-2 gap-x-6 gap-y-2.5 text-sm sm:grid-cols-3">
              {LINKS.map((l) => (
                <li key={l.href}>
                  <Link href={l.href} className="text-muted-foreground hover:text-primary hover:underline">
                    {l.label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        </div>
        <p className="mt-8 border-t border-border pt-6 text-xs text-muted-foreground">
          {serviceName}は、一般的な雑談・相談・コミュニケーションのための音声通話サービスです。性的なサービス、出会いを目的とした利用、未成年者の利用は禁止しています。
        </p>
        <p className="mt-2 text-xs text-muted-foreground">© {new Date().getFullYear()} {serviceName}</p>
      </div>
    </footer>
  );
}
