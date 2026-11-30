import Link from "next/link";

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
    <footer className="mt-16 border-t bg-secondary/70">
      <div className="mx-auto max-w-6xl px-4 py-8">
        <nav aria-label="フッターメニュー">
          <ul className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm sm:grid-cols-3 lg:grid-cols-5">
            {LINKS.map((l) => (
              <li key={l.href}>
                <Link href={l.href} className="text-muted-foreground hover:text-foreground hover:underline">
                  {l.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
        <p className="mt-6 text-xs text-muted-foreground">
          {serviceName}は、一般的な雑談・相談・コミュニケーションのための音声通話サービスです。性的なサービス、出会いを目的とした利用、未成年者の利用は禁止しています。
        </p>
        <p className="mt-2 text-xs text-muted-foreground">© {new Date().getFullYear()} {serviceName}</p>
      </div>
    </footer>
  );
}
