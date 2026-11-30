"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ChevronLeft, ChevronRight, CircleAlert, ImagePlus, Loader2, Sparkles, Star, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { api, errorMessage } from "@/lib/api-client";
import { ACCEPTED_IMAGE_TYPES, prepareImage, uploadImage } from "@/lib/client-image";
import { cn } from "@/lib/utils";

export interface ManagedImage {
  id: string;
  url: string;
  isAiGenerated: boolean;
}

interface Upload {
  key: string;
  previewUrl: string | null;
  status: "preparing" | "uploading" | "done" | "error";
  error?: string;
  isAiGenerated: boolean;
}

const STATUS_LABEL: Record<Upload["status"], string> = {
  preparing: "画像を最適化中…",
  uploading: "アップロード中…",
  done: "反映中…",
  error: "失敗しました",
};

/** Grid of the creator's profile photos: upload (with preview), delete, reorder, AI-generated flag. */
export function ImageManager({ images, max }: { images: ManagedImage[]; max: number }) {
  const router = useRouter();
  const [, startRefresh] = useTransition();
  const inputRef = useRef<HTMLInputElement>(null);
  const [aiGenerated, setAiGenerated] = useState(false);
  const [uploads, setUploads] = useState<Upload[]>([]);
  const [order, setOrder] = useState<string[] | null>(null);
  const [savingOrder, setSavingOrder] = useState(false);
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<Set<string>>(() => new Set());
  const [dragOver, setDragOver] = useState(false);

  // When fresh server data arrives, drop optimistic state that it now reflects.
  const serverKey = images.map((i) => i.id).join(",");
  const [seenKey, setSeenKey] = useState(serverKey);
  if (seenKey !== serverKey) {
    setSeenKey(serverKey);
    setOrder(null);
    setUploads((u) => u.filter((x) => x.status !== "done"));
    setDeleting(new Set());
  }

  // Revoke object URLs of previews that are no longer displayed.
  const previews = useRef(new Set<string>());
  useEffect(() => {
    const current = new Set(uploads.map((u) => u.previewUrl).filter((u): u is string => !!u));
    for (const url of previews.current) if (!current.has(url)) URL.revokeObjectURL(url);
    previews.current = current;
  }, [uploads]);
  useEffect(() => {
    const ref = previews;
    return () => {
      for (const url of ref.current) URL.revokeObjectURL(url);
    };
  }, []);

  const byId = new Map(images.map((i) => [i.id, i]));
  const ordered = (order ? order.map((id) => byId.get(id)).filter((i): i is ManagedImage => !!i) : images).filter((i) => !deleting.has(i.id));
  const activeUploads = uploads.filter((u) => u.status !== "error");
  const remaining = Math.max(0, max - ordered.length - activeUploads.length);
  const busy = uploads.some((u) => u.status === "preparing" || u.status === "uploading");

  function patch(key: string, next: Partial<Upload>) {
    setUploads((list) => list.map((u) => (u.key === key ? { ...u, ...next } : u)));
  }

  async function addFiles(files: File[]) {
    if (files.length === 0) return;
    const accepted = files.slice(0, remaining);
    if (accepted.length < files.length) toast.error(`画像は最大${max}枚までです。${accepted.length}枚のみ追加します`);
    if (accepted.length === 0) return;
    const items: { file: File; key: string }[] = accepted.map((file) => ({ file, key: `${Date.now()}-${Math.random().toString(36).slice(2)}` }));
    const flag = aiGenerated;
    setUploads((list) => [...list, ...items.map((i) => ({ key: i.key, previewUrl: null, status: "preparing" as const, isAiGenerated: flag }))]);
    let succeeded = 0;
    // Sequential uploads: gentler on mobile connections and keeps the server-side order.
    for (const { file, key } of items) {
      try {
        const prepared = await prepareImage(file, { maxSize: 1440 });
        patch(key, { previewUrl: prepared.previewUrl, status: "uploading" });
        await uploadImage("/api/creator/images", prepared.blob, { isAiGenerated: String(flag) });
        patch(key, { status: "done" });
        succeeded++;
      } catch (e) {
        patch(key, { status: "error", error: errorMessage(e) });
      }
    }
    if (succeeded > 0) {
      toast.success(`${succeeded}枚の画像を追加しました`);
      startRefresh(() => router.refresh());
    }
  }

  async function move(index: number, delta: -1 | 1) {
    const target = index + delta;
    if (target < 0 || target >= ordered.length || savingOrder) return;
    const ids = ordered.map((i) => i.id);
    [ids[index], ids[target]] = [ids[target]!, ids[index]!];
    setOrder(ids);
    setSavingOrder(true);
    try {
      await api("/api/creator/images", { method: "PATCH", body: { orderedIds: ids } });
      startRefresh(() => router.refresh());
    } catch (e) {
      setOrder(null);
      toast.error(errorMessage(e));
    } finally {
      setSavingOrder(false);
    }
  }

  async function remove(id: string) {
    setConfirmId(null);
    setDeleting((s) => new Set(s).add(id));
    try {
      await api(`/api/creator/images/${id}`, { method: "DELETE" });
      toast.success("画像を削除しました");
      startRefresh(() => router.refresh());
    } catch (e) {
      setDeleting((s) => {
        const next = new Set(s);
        next.delete(id);
        return next;
      });
      toast.error(errorMessage(e));
    }
  }

  const confirmIndex = confirmId ? ordered.findIndex((i) => i.id === confirmId) : -1;

  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
        <p className="text-muted-foreground">
          <span className="font-bold text-foreground tabular">{ordered.length}</span> / {max}枚・先頭の画像が一覧やSNS共有で表示されます
        </p>
      </div>

      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4" aria-label="登録済みの画像">
        {ordered.map((img, i) => (
          <li key={img.id} className="group relative overflow-hidden rounded-xl border border-border/80 bg-secondary shadow-card">
            <div className="relative aspect-[4/5]">
              {/* eslint-disable-next-line @next/next/no-img-element -- user uploads of varying size */}
              <img src={img.url} alt={`プロフィール画像 ${i + 1}`} className="size-full object-cover" loading="lazy" decoding="async" />
              <div className="absolute top-2 left-2 flex flex-wrap gap-1">
                {i === 0 && (
                  <span className="inline-flex items-center gap-0.5 rounded-full bg-primary px-2 py-0.5 text-[11px] font-bold text-primary-foreground">
                    <Star className="size-3 fill-current" aria-hidden />
                    メイン
                  </span>
                )}
                {img.isAiGenerated && (
                  <span className="inline-flex items-center gap-0.5 rounded-full bg-black/65 px-2 py-0.5 text-[11px] font-bold text-white">
                    <Sparkles className="size-3" aria-hidden />
                    AI生成
                  </span>
                )}
              </div>
            </div>
            <div className="flex items-center gap-1 border-t border-border/70 bg-white p-1.5">
              <Button type="button" variant="ghost" size="icon-sm" onClick={() => move(i, -1)} disabled={i === 0 || savingOrder} aria-label={`${i + 1}枚目を前へ移動`}>
                <ChevronLeft aria-hidden />
              </Button>
              <Button type="button" variant="ghost" size="icon-sm" onClick={() => move(i, 1)} disabled={i === ordered.length - 1 || savingOrder} aria-label={`${i + 1}枚目を後ろへ移動`}>
                <ChevronRight aria-hidden />
              </Button>
              <span className="flex-1 text-center text-xs text-muted-foreground tabular">{i + 1}</span>
              <Button type="button" variant="ghost" size="icon-sm" onClick={() => setConfirmId(img.id)} className="text-destructive hover:bg-danger-soft hover:text-destructive" aria-label={`${i + 1}枚目を削除`}>
                <Trash2 aria-hidden />
              </Button>
            </div>
          </li>
        ))}

        {uploads.map((u) => (
          <li key={u.key} className={cn("relative overflow-hidden rounded-xl border bg-secondary", u.status === "error" ? "border-destructive/40" : "border-dashed border-brand/40")}>
            <div className="relative grid aspect-[4/5] place-items-center">
              {u.previewUrl ? (
                // eslint-disable-next-line @next/next/no-img-element -- local object URL preview
                <img src={u.previewUrl} alt="" className={cn("absolute inset-0 size-full object-cover", u.status !== "error" && "opacity-60")} />
              ) : null}
              <div className="relative z-10 grid justify-items-center gap-1.5 rounded-xl bg-white/90 px-3 py-2 text-center text-xs font-bold shadow-sm">
                {u.status === "error" ? <CircleAlert className="size-5 text-destructive" aria-hidden /> : <Loader2 className="size-5 animate-spin text-primary" aria-hidden />}
                <span role="status">{STATUS_LABEL[u.status]}</span>
              </div>
              {u.status !== "error" && (
                <div className="absolute inset-x-3 bottom-3 h-1.5 overflow-hidden rounded-full bg-white/80" aria-hidden>
                  <div
                    className={cn(
                      "h-full rounded-full bg-brand-gradient transition-all duration-500",
                      u.status === "preparing" ? "w-1/4" : u.status === "uploading" ? "w-3/4 animate-pulse" : "w-full",
                    )}
                  />
                </div>
              )}
            </div>
            {u.status === "error" && (
              <div className="flex items-start gap-1 border-t border-destructive/20 bg-white p-2">
                <p className="flex-1 text-[11px] leading-snug text-destructive">{u.error}</p>
                <button
                  type="button"
                  onClick={() => setUploads((list) => list.filter((x) => x.key !== u.key))}
                  className="grid size-6 shrink-0 place-items-center rounded-md hover:bg-muted"
                  aria-label="エラー表示を閉じる"
                >
                  <X className="size-3.5" aria-hidden />
                </button>
              </div>
            )}
          </li>
        ))}

        {remaining > 0 && (
          <li>
            <button
              type="button"
              onClick={() => inputRef.current?.click()}
              onDragOver={(e) => {
                e.preventDefault();
                setDragOver(true);
              }}
              onDragLeave={() => setDragOver(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragOver(false);
                void addFiles(Array.from(e.dataTransfer.files).filter((f) => f.type.startsWith("image/")));
              }}
              className={cn(
                "grid aspect-[4/5] w-full place-items-center rounded-xl border-2 border-dashed p-3 text-center transition-colors",
                dragOver ? "border-primary bg-brand-soft" : "border-border bg-white hover:border-brand/50 hover:bg-brand-soft/50",
              )}
            >
              <span className="grid justify-items-center gap-2">
                <span className="grid size-12 place-items-center rounded-full bg-brand-soft text-primary">
                  <ImagePlus className="size-6" aria-hidden />
                </span>
                <span className="text-sm font-bold">画像を追加</span>
                <span className="text-[11px] text-muted-foreground">あと{remaining}枚・JPEG / PNG / WebP</span>
              </span>
            </button>
          </li>
        )}
      </ul>

      <input
        ref={inputRef}
        type="file"
        accept={ACCEPTED_IMAGE_TYPES}
        multiple
        className="sr-only"
        tabIndex={-1}
        aria-hidden
        onChange={(e) => {
          const files = Array.from(e.target.files ?? []);
          e.target.value = "";
          void addFiles(files);
        }}
      />

      <label className="flex items-start gap-2 rounded-xl bg-secondary p-3 text-sm">
        <input type="checkbox" className="mt-1 size-4 accent-[var(--primary)]" checked={aiGenerated} onChange={(e) => setAiGenerated(e.target.checked)} disabled={busy} />
        <span>
          <span className="font-bold">これから追加する画像はAIで生成・加工したものです</span>
          <span className="mt-0.5 block text-xs text-muted-foreground">
            AI生成画像には「AI生成」と表示されます。登録後は変更できないため、誤って設定した場合は削除して登録し直してください。
          </span>
        </span>
      </label>
      <ul className="list-disc space-y-0.5 pl-5 text-xs text-muted-foreground">
        <li>画像は自動で縮小され、位置情報などのメタデータは削除されます（1枚8MBまで）。</li>
        <li>ご本人以外の人物の写真、連絡先・QRコードが写った画像、露出の多い画像は登録できません。</li>
      </ul>

      <Dialog open={confirmId !== null} onOpenChange={(open) => !open && setConfirmId(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>この画像を削除しますか？</DialogTitle>
            <DialogDescription>
              {confirmIndex === 0 ? "メイン画像を削除すると、2枚目の画像がメインになります。" : "削除した画像は元に戻せません。"}
            </DialogDescription>
          </DialogHeader>
          {confirmIndex >= 0 && (
            // eslint-disable-next-line @next/next/no-img-element -- preview of the image being deleted
            <img src={ordered[confirmIndex]!.url} alt="" className="mx-auto max-h-48 rounded-lg object-cover" />
          )}
          <DialogFooter>
            <Button variant="ghost" onClick={() => setConfirmId(null)}>
              キャンセル
            </Button>
            <Button variant="destructive" onClick={() => confirmId && remove(confirmId)}>
              <Trash2 aria-hidden />
              削除する
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
