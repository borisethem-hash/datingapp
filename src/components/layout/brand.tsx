import Link from "next/link";
import { Phone } from "lucide-react";

export function BrandLogo({ name, logoUrl, href = "/" }: { name: string; logoUrl?: string | null; href?: string }) {
  return (
    <Link href={href} className="flex items-center gap-2 rounded-md font-bold text-foreground" aria-label={`${name} ホーム`}>
      {logoUrl ? (
        // eslint-disable-next-line @next/next/no-img-element -- admin-configured external logo URL
        <img src={logoUrl} alt="" className="h-8 w-auto" />
      ) : (
        <span className="grid size-8 place-items-center rounded-lg bg-brand text-white" aria-hidden>
          <Phone className="size-4" />
        </span>
      )}
      <span className="text-lg tracking-tight">{name}</span>
    </Link>
  );
}
