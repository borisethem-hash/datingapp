import { BadgeCheck, Heart, Lock, PhoneOff } from "lucide-react";
import { BrandMark } from "@/components/layout/brand";
import { SakuraBranch, SakuraFall } from "@/components/common/sakura";
import { cn } from "@/lib/utils";

/** Centered card on the soft dusk wash, shared by every sign-in / sign-up screen. */
export function AuthShell({
  title,
  description,
  children,
  className,
  showTrust = false,
}: {
  title: string;
  description?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
  showTrust?: boolean;
}) {
  return (
    <div className="bg-blush bg-hearts relative overflow-hidden px-4 py-8 md:py-14">
      <SakuraBranch className="absolute -top-4 -right-12 w-52 opacity-90 md:top-0 md:right-0 md:w-[26rem]" />
      <SakuraBranch flip className="absolute -bottom-10 -left-16 hidden w-[24rem] rotate-180 opacity-70 md:block" />
      <SakuraFall count={6} />
      <div className={cn("relative mx-auto w-full max-w-md", className)}>
        <div className="rounded-3xl border border-white/80 bg-white/90 p-6 shadow-lift backdrop-blur md:p-8">
          <div className="flex flex-col items-center text-center">
            <BrandMark className="size-12 rounded-2xl" />
            <h1 className="mt-4 text-2xl">{title}</h1>
            {description && <p className="mt-2 text-sm text-muted-foreground [word-break:auto-phrase] [text-wrap:balance]">{description}</p>}
          </div>
          <div className="mt-6">{children}</div>
        </div>
        {showTrust && (
          <ul className="mt-5 grid grid-cols-2 gap-2 sm:grid-cols-4 text-center text-[11px] text-muted-foreground">
            {[
              { icon: PhoneOff, label: "電話番号は不要" },
              { icon: Lock, label: "個人情報は非公開" },
              { icon: BadgeCheck, label: "出品者は本人確認済み" },
              { icon: Heart, label: "登録は無料" },
            ].map(({ icon: Icon, label }) => (
              <li key={label} className="flex flex-col items-center gap-1 rounded-2xl bg-white/80 px-2 py-2.5 shadow-sm [word-break:auto-phrase] [text-wrap:balance]">
                <Icon className="size-4 text-primary" aria-hidden />
                {label}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

export function Notice({ tone, children }: { tone: "success" | "danger" | "info"; children: React.ReactNode }) {
  const tones = {
    success: "border-success/20 bg-success-soft text-success",
    danger: "border-destructive/20 bg-danger-soft text-destructive",
    info: "border-brand/20 bg-brand-soft text-primary",
  };
  return (
    <p role={tone === "danger" ? "alert" : "status"} className={cn("mb-5 flex items-start gap-2 rounded-xl border p-3 text-sm [word-break:auto-phrase]", tones[tone])}>
      {children}
    </p>
  );
}

export function OrDivider({ label = "または" }: { label?: string }) {
  return (
    <div className="flex items-center gap-3 text-xs text-muted-foreground">
      <span className="h-px flex-1 bg-border" />
      {label}
      <span className="h-px flex-1 bg-border" />
    </div>
  );
}
