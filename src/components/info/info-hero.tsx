import Link from "next/link";
import type { LucideIcon } from "lucide-react";
import { ChevronRight } from "lucide-react";
import { SakuraBranch } from "@/components/common/sakura";

/** Hero band for visual info pages (safety, how-it-works, contact, demo). */
export function InfoHero({
  kicker,
  title,
  lead,
  icon: Icon,
  children,
}: {
  kicker: string;
  title: React.ReactNode;
  lead?: React.ReactNode;
  icon?: LucideIcon;
  children?: React.ReactNode;
}) {
  return (
    <div className="bg-blush bg-seigaiha bg-seigaiha-fade relative overflow-hidden border-b border-border/60 [--seigaiha-opacity:0.07]">
      <SakuraBranch className="absolute -top-3 -right-10 w-44 opacity-80 sm:w-64 md:-top-6 md:right-0 md:w-[22rem] md:opacity-95" />
      <div className="relative mx-auto max-w-5xl px-4 py-8 md:py-12">
        <nav aria-label="パンくずリスト" className="text-xs text-muted-foreground">
          <ol className="flex flex-wrap items-center gap-1">
            <li>
              <Link href="/" className="hover:text-foreground hover:underline">
                ホーム
              </Link>
            </li>
            <li aria-hidden>
              <ChevronRight className="size-3" />
            </li>
            <li aria-current="page" className="text-foreground">
              {kicker}
            </li>
          </ol>
        </nav>
        <div className="mt-4 flex items-start gap-4">
          {Icon && (
            <span className="hidden size-14 shrink-0 place-items-center rounded-2xl bg-brand-gradient text-white shadow-lift sm:grid">
              <Icon className="size-7" aria-hidden />
            </span>
          )}
          <div className="min-w-0">
            <h1 className="text-2xl md:text-3xl">{title}</h1>
            {lead && <p className="mt-3 max-w-2xl text-sm leading-7 text-muted-foreground md:text-base md:leading-8">{lead}</p>}
          </div>
        </div>
        {children}
      </div>
    </div>
  );
}
