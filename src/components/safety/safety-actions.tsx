"use client";

import { useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { Ban, Flag, Share2, ShieldOff } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { api, ApiError, errorMessage } from "@/lib/api-client";
import { cn } from "@/lib/utils";

export const REPORT_OPTIONS: { value: string; label: string }[] = [
  { value: "spam", label: "迷惑行為" },
  { value: "harassment", label: "ハラスメント" },
  { value: "inappropriate_speech", label: "不適切な発言" },
  { value: "solicitation", label: "外部サービスへの不適切な勧誘" },
  { value: "impersonation", label: "なりすまし" },
  { value: "fraud", label: "詐欺" },
  { value: "sexual_request", label: "性的サービスの要求" },
  { value: "minor", label: "未成年者に関する問題" },
  { value: "other", label: "その他" },
];

export function ReportDialog({
  open,
  onOpenChange,
  target,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  target: { creatorId?: string; targetUserId?: string; callSessionId?: string; reviewId?: string };
}) {
  const [category, setCategory] = useState("");
  const [detail, setDetail] = useState("");
  const [busy, setBusy] = useState(false);
  const router = useRouter();
  const pathname = usePathname();
  async function submit() {
    if (!category) {
      toast.error("通報の理由を選択してください");
      return;
    }
    setBusy(true);
    try {
      await api("/api/reports", { body: { ...target, category, detail: detail || null } });
      toast.success("通報を受け付けました。運営が内容を確認します");
      onOpenChange(false);
      setCategory("");
      setDetail("");
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) router.push(`/login?next=${encodeURIComponent(pathname)}`);
      else toast.error(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>通報する</DialogTitle>
          <DialogDescription>相手に通報者は通知されません。緊急時は110番へ。</DialogDescription>
        </DialogHeader>
        <fieldset className="grid gap-2">
          <legend className="mb-1 text-sm font-bold">理由</legend>
          {REPORT_OPTIONS.map((o) => (
            <label key={o.value} className="flex items-center gap-2 rounded-md border p-2.5 text-sm has-checked:border-primary has-checked:bg-accent">
              <input type="radio" name="report-category" value={o.value} checked={category === o.value} onChange={() => setCategory(o.value)} className="accent-[var(--primary)]" />
              {o.label}
            </label>
          ))}
        </fieldset>
        <label className="grid gap-1.5 text-sm">
          <span className="font-bold">詳細（任意）</span>
          <Textarea value={detail} onChange={(e) => setDetail(e.target.value)} maxLength={2000} rows={3} placeholder="いつ・どのようなことがあったか" />
        </label>
        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            キャンセル
          </Button>
          <Button onClick={submit} disabled={busy}>
            通報を送信
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function BlockDialog({ open, onOpenChange, target, name }: { open: boolean; onOpenChange: (v: boolean) => void; target: { creatorId?: string; userId?: string; callSessionId?: string }; name: string }) {
  const [busy, setBusy] = useState(false);
  const router = useRouter();
  const pathname = usePathname();
  async function submit() {
    setBusy(true);
    try {
      await api("/api/blocks", { body: { ...target, action: "block" } });
      toast.success(`${name}さんをブロックしました`);
      onOpenChange(false);
      router.refresh();
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) router.push(`/login?next=${encodeURIComponent(pathname)}`);
      else toast.error(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{name}さんをブロックしますか？</DialogTitle>
          <DialogDescription>
            お互いに通話・予約・通知ができなくなります（設定からいつでも解除できます）。
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            キャンセル
          </Button>
          <Button variant="destructive" onClick={submit} disabled={busy}>
            ブロックする
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Removes a block again (the same people can be unblocked from the settings page too). */
export function UnblockButton({ target, name, size = "sm" }: { target: { creatorId?: string; userId?: string }; name: string; size?: "sm" | "default" }) {
  const [busy, setBusy] = useState(false);
  const router = useRouter();
  return (
    <Button
      type="button"
      variant="outline"
      size={size}
      disabled={busy}
      onClick={async () => {
        setBusy(true);
        try {
          await api("/api/blocks", { body: { ...target, action: "unblock" } });
          toast.success(`${name}さんのブロックを解除しました`);
          router.refresh();
        } catch (e) {
          toast.error(errorMessage(e));
        } finally {
          setBusy(false);
        }
      }}
    >
      <ShieldOff aria-hidden />
      ブロックを解除
    </Button>
  );
}

/** Report / block a member (shown to the creators they have dealt with). */
export function MemberSafetyBar({ userId, name, blocked, className }: { userId: string; name: string; blocked: boolean; className?: string }) {
  const [report, setReport] = useState(false);
  const [block, setBlock] = useState(false);
  return (
    <div className={cn("flex flex-wrap items-center gap-2", className)}>
      <Button variant="ghost" size="sm" onClick={() => setReport(true)}>
        <Flag aria-hidden />
        通報
      </Button>
      {blocked ? (
        <UnblockButton target={{ userId }} name={name} />
      ) : (
        <Button variant="ghost" size="sm" onClick={() => setBlock(true)}>
          <Ban aria-hidden />
          ブロック
        </Button>
      )}
      <ReportDialog open={report} onOpenChange={setReport} target={{ targetUserId: userId }} />
      <BlockDialog open={block} onOpenChange={setBlock} target={{ userId }} name={name} />
    </div>
  );
}

export function ProfileSafetyBar({ creatorId, name, shareUrl, canModerate, blocked = false }: { creatorId: string; name: string; shareUrl: string; canModerate: boolean; blocked?: boolean }) {
  const [report, setReport] = useState(false);
  const [block, setBlock] = useState(false);
  async function share() {
    const url = `${shareUrl}?utm_source=share&utm_medium=social`;
    try {
      if (navigator.share) {
        await navigator.share({ title: `${name}さんと話す`, url });
      } else {
        await navigator.clipboard.writeText(url);
        toast.success("リンクをコピーしました");
      }
      void fetch("/api/analytics", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ event: "share_click", creatorId }) });
    } catch {
      // share sheet dismissed
    }
  }
  return (
    <div className="flex flex-wrap items-center gap-1">
      <Button variant="ghost" size="sm" onClick={share}>
        <Share2 aria-hidden />
        共有
      </Button>
      {canModerate && (
        <>
          <Button variant="ghost" size="sm" onClick={() => setReport(true)}>
            <Flag aria-hidden />
            通報
          </Button>
          {!blocked && (
            <Button variant="ghost" size="sm" onClick={() => setBlock(true)}>
              <Ban aria-hidden />
              ブロック
            </Button>
          )}
          <ReportDialog open={report} onOpenChange={setReport} target={{ creatorId }} />
          <BlockDialog open={block} onOpenChange={setBlock} target={{ creatorId }} name={name} />
        </>
      )}
    </div>
  );
}
