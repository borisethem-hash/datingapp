import Link from "next/link";
import { ChevronLeft } from "lucide-react";
import { cn } from "@/lib/utils";
import { SakuraIcon } from "./sakura";

export function PageContainer({ children, className, narrow = false }: { children: React.ReactNode; className?: string; narrow?: boolean }) {
  return <div className={cn("mx-auto w-full px-4 py-6", narrow ? "max-w-2xl" : "max-w-6xl", className)}>{children}</div>;
}

export function PageTitle({ title, description, back, actions }: { title: string; description?: string; back?: string; actions?: React.ReactNode }) {
  return (
    <div className="mb-5 flex flex-wrap items-start gap-3">
      {back && (
        <Link href={back} className="-ml-2 grid size-9 place-items-center rounded-md hover:bg-muted" aria-label="戻る">
          <ChevronLeft className="size-5" />
        </Link>
      )}
      <div className="min-w-0 flex-1">
        <h1 className="text-xl font-bold md:text-2xl">{title}</h1>
        {description && <p className="mt-1 text-sm text-muted-foreground">{description}</p>}
      </div>
      {actions && <div className="flex items-center gap-2">{actions}</div>}
    </div>
  );
}

/**
 * Section heading. With `en`, a small English label sits above the Japanese title (as on Japanese
 * matching sites: "ONLINE / 今すぐ話せる人"); without it, a short brand bar marks the heading.
 */
export function SectionTitle({ children, action, id, en }: { children: React.ReactNode; action?: React.ReactNode; id?: string; en?: string }) {
  return (
    <div className="mb-4 flex items-end justify-between gap-3">
      <div className="min-w-0">
        {en && (
          <p className="flex items-center gap-1.5 font-heading text-[11px] leading-none font-bold tracking-[0.28em] text-primary" aria-hidden>
            <SakuraIcon className="size-3 text-brand" />
            {en}
          </p>
        )}
        <h2 id={id} className={cn("text-lg font-bold md:text-xl", en ? "mt-1.5" : "heading-bar")}>
          {children}
        </h2>
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
}

export function StatCard({ label, value, sub, className }: { label: string; value: React.ReactNode; sub?: React.ReactNode; className?: string }) {
  return (
    <div className={cn("rounded-xl border bg-white p-3", className)}>
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="mt-1 text-lg font-bold tabular">{value}</p>
      {sub && <p className="text-xs text-muted-foreground">{sub}</p>}
    </div>
  );
}

export function StatusPill({ tone = "default", children }: { tone?: "default" | "success" | "warning" | "danger" | "info"; children: React.ReactNode }) {
  const tones = {
    default: "bg-secondary text-foreground",
    success: "bg-success-soft text-success",
    warning: "bg-warning-soft text-warning",
    danger: "bg-danger-soft text-destructive",
    info: "bg-brand-soft text-primary",
  };
  return <span className={cn("inline-flex items-center rounded-full px-2 py-0.5 text-xs font-bold whitespace-nowrap", tones[tone])}>{children}</span>;
}
