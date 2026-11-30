"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Camera, Loader2, Trash2, Upload } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { UserAvatar } from "@/components/common/user-avatar";
import { api, errorMessage } from "@/lib/api-client";
import { ACCEPTED_IMAGE_TYPES, prepareImage, uploadImage } from "@/lib/client-image";
import { cn } from "@/lib/utils";

/**
 * Avatar picker: centre-crops to a square in the browser, shows the preview immediately and uploads
 * in the background. The server re-validates, strips metadata, stores a 512px WebP in Supabase
 * Storage (bucket "avatars") and deletes the previous file.
 */
export function AvatarUploader({ name, initialUrl }: { name: string; initialUrl: string | null }) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [url, setUrl] = useState<string | null>(initialUrl);
  const [preview, setPreview] = useState<string | null>(null);
  const [busy, setBusy] = useState<"upload" | "delete" | null>(null);
  const [dragging, setDragging] = useState(false);
  const [, startRefresh] = useTransition();

  useEffect(() => () => {
    if (preview) URL.revokeObjectURL(preview);
  }, [preview]);

  async function handleFile(file: File | undefined) {
    if (!file || busy) return;
    setBusy("upload");
    try {
      const prepared = await prepareImage(file, { maxSize: 768, square: true });
      setPreview(prepared.previewUrl);
      const res = await uploadImage<{ url: string }>("/api/me/avatar", prepared.blob);
      setUrl(res.url);
      toast.success("アイコンを更新しました");
      startRefresh(() => router.refresh());
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setPreview(null);
      setBusy(null);
      if (input.current) input.current.value = "";
    }
  }

  async function remove() {
    if (busy) return;
    setBusy("delete");
    try {
      await api("/api/me/avatar", { method: "DELETE" });
      setUrl(null);
      toast.success("アイコンを削除しました");
      startRefresh(() => router.refresh());
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusy(null);
    }
  }

  const shown = preview ?? url;
  return (
    <div className="flex flex-col items-center gap-5 sm:flex-row sm:items-center">
      <button
        type="button"
        onClick={() => input.current?.click()}
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          void handleFile(e.dataTransfer.files?.[0]);
        }}
        disabled={busy !== null}
        className={cn("group relative shrink-0 rounded-full transition", dragging && "scale-105")}
        aria-label="アイコン画像を選択"
      >
        <span className={cn("ring-gradient block rounded-full p-1", dragging && "shadow-lift")}>
          <UserAvatar name={name} src={shown} className="size-28 text-4xl" />
        </span>
        <span
          className={cn(
            "absolute inset-1 grid place-items-center rounded-full bg-ink/45 text-white opacity-0 transition group-hover:opacity-100 group-focus-visible:opacity-100",
            busy && "opacity-100",
          )}
          aria-hidden
        >
          {busy === "upload" ? <Loader2 className="size-7 animate-spin" /> : <Camera className="size-7" />}
        </span>
      </button>

      <div className="flex flex-col items-center gap-2 text-center sm:items-start sm:text-left">
        <div className="flex flex-wrap justify-center gap-2">
          <Button type="button" className="rounded-full" onClick={() => input.current?.click()} disabled={busy !== null}>
            {busy === "upload" ? <Loader2 className="animate-spin" aria-hidden /> : <Upload aria-hidden />}
            {busy === "upload" ? "アップロード中…" : url ? "画像を変更" : "画像を選択"}
          </Button>
          {url && (
            <Button type="button" variant="ghost" className="rounded-full text-muted-foreground" onClick={remove} disabled={busy !== null}>
              {busy === "delete" ? <Loader2 className="animate-spin" aria-hidden /> : <Trash2 aria-hidden />}
              削除
            </Button>
          )}
        </div>
        <p className="text-xs text-muted-foreground">
          JPEG・PNG・WebP（8MBまで）。正方形に切り抜かれます。
          <br className="hidden sm:inline" />
          位置情報などの撮影データは自動で削除されます。
        </p>
      </div>

      <input
        ref={input}
        type="file"
        accept={ACCEPTED_IMAGE_TYPES}
        className="sr-only"
        tabIndex={-1}
        aria-hidden
        onChange={(e) => void handleFile(e.target.files?.[0])}
      />
    </div>
  );
}
