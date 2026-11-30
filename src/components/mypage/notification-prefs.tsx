"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Mail, Smartphone } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { saveNotificationPrefsAction } from "@/app/(site)/mypage/notifications/actions";

export interface PrefRow {
  type: string;
  label: string;
  email: boolean;
  push: boolean;
  group: "member" | "creator";
}

type State = Record<string, { email: boolean; push: boolean }>;

function toState(rows: PrefRow[]): State {
  return Object.fromEntries(rows.map((r) => [r.type, { email: r.email, push: r.push }]));
}

export function NotificationPrefsForm({ rows }: { rows: PrefRow[] }) {
  const router = useRouter();
  const [state, setState] = useState<State>(() => toState(rows));
  const [saved, setSaved] = useState<State>(() => toState(rows));
  const [pending, start] = useTransition();
  const dirty = rows.some((r) => state[r.type]?.email !== saved[r.type]?.email || state[r.type]?.push !== saved[r.type]?.push);

  function set(type: string, channel: "email" | "push", value: boolean) {
    setState((s) => ({ ...s, [type]: { ...s[type]!, [channel]: value } }));
  }

  function save() {
    start(async () => {
      const res = await saveNotificationPrefsAction(state);
      if (!res.ok) {
        toast.error(res.message ?? "保存できませんでした");
        return;
      }
      setSaved(state);
      toast.success("通知設定を保存しました");
      router.refresh();
    });
  }

  const groups = [
    { key: "member" as const, title: "ご利用に関する通知" },
    { key: "creator" as const, title: "出品者向けの通知" },
  ].filter((g) => rows.some((r) => r.group === g.key));

  return (
    <div>
      <div className="overflow-hidden rounded-2xl border border-border/80 bg-white shadow-card">
        <div className="grid grid-cols-[1fr_4rem_4rem] items-center gap-2 border-b border-border/70 bg-secondary/60 px-4 py-2 text-xs font-bold text-muted-foreground">
          <span>通知の種類</span>
          <span className="flex items-center justify-center gap-1">
            <Mail className="size-3.5" aria-hidden />
            メール
          </span>
          <span className="flex items-center justify-center gap-1">
            <Smartphone className="size-3.5" aria-hidden />
            プッシュ
          </span>
        </div>
        {groups.map((g) => (
          <fieldset key={g.key} className="border-b border-border/70 last:border-b-0">
            <legend className="sr-only">{g.title}</legend>
            {groups.length > 1 && <p className="px-4 pt-3 text-xs font-bold text-primary">{g.title}</p>}
            <ul className="divide-y divide-border/60">
              {rows
                .filter((r) => r.group === g.key)
                .map((r) => (
                  <li key={r.type} className="grid grid-cols-[1fr_4rem_4rem] items-center gap-2 px-4 py-3">
                    <span className="text-sm">{r.label}</span>
                    <span className="flex justify-center">
                      <Switch checked={state[r.type]?.email ?? false} onCheckedChange={(v) => set(r.type, "email", v)} aria-label={`${r.label}のメール通知`} />
                    </span>
                    <span className="flex justify-center">
                      <Switch checked={state[r.type]?.push ?? false} onCheckedChange={(v) => set(r.type, "push", v)} aria-label={`${r.label}のプッシュ通知`} />
                    </span>
                  </li>
                ))}
            </ul>
          </fieldset>
        ))}
      </div>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs leading-5 text-muted-foreground">設定にかかわらず、すべてのお知らせはこのページの一覧に表示されます。</p>
        <Button onClick={save} disabled={!dirty || pending} className="rounded-full">
          {pending && <Loader2 className="animate-spin" aria-hidden />}
          設定を保存する
        </Button>
      </div>
    </div>
  );
}
