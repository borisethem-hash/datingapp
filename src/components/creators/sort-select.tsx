"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { NativeSelect } from "@/components/common/native-select";

const OPTIONS = [
  { value: "recommended", label: "おすすめ順" },
  { value: "rating", label: "評価が高い順" },
  { value: "popular", label: "人気順" },
  { value: "new", label: "新着順" },
  { value: "price_asc", label: "料金が安い順" },
];

export function SortSelect({ value }: { value: string }) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  return (
    <label className="flex items-center gap-2 text-sm">
      <span className="sr-only">並び替え</span>
      <NativeSelect
        value={value}
        className="w-40"
        onChange={(e) => {
          const next = new URLSearchParams(params.toString());
          next.set("sort", e.target.value);
          next.delete("page");
          router.push(`${pathname}?${next.toString()}`);
        }}
      >
        {OPTIONS.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </NativeSelect>
    </label>
  );
}
