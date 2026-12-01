"use client";

import { ApiError } from "@/lib/api-client";

export const ACCEPTED_IMAGE_TYPES = "image/jpeg,image/png,image/webp,image/heic,image/heif";
/** Matches MAX_UPLOAD_BYTES on the server (src/server/providers/storage.ts). */
export const MAX_IMAGE_BYTES = 8 * 1024 * 1024;

export interface PreparedImage {
  blob: Blob;
  /** Object URL for an instant preview. Revoke it when no longer shown. */
  previewUrl: string;
}

async function decode(file: Blob): Promise<ImageBitmap | HTMLImageElement> {
  if (typeof createImageBitmap === "function") {
    try {
      // "from-image" applies EXIF orientation so phone photos are upright.
      return await createImageBitmap(file, { imageOrientation: "from-image" });
    } catch {
      // Fall through to <img> decoding (older Safari, some HEIC files).
    }
  }
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.decoding = "async";
    img.src = url;
    await img.decode();
    return img;
  } finally {
    URL.revokeObjectURL(url);
  }
}

/**
 * Shrinks a photo in the browser before upload (faster on mobile data, avoids server body limits).
 * `square: true` centre-crops to a square (avatars). The server still validates and re-encodes
 * the result, stripping all metadata, so this is purely an optimisation: if the browser cannot
 * decode the file (e.g. HEIC on Chrome) the original file is uploaded instead.
 */
export async function prepareImage(file: File, opts: { maxSize: number; square?: boolean }): Promise<PreparedImage> {
  if (!file.type.startsWith("image/")) throw new ApiError(422, "invalid_input", "画像ファイルを選択してください");
  if (file.size > MAX_IMAGE_BYTES) throw new ApiError(422, "invalid_input", "画像サイズは8MB以下にしてください");
  let source: ImageBitmap | HTMLImageElement;
  try {
    source = await decode(file);
  } catch {
    return { blob: file, previewUrl: URL.createObjectURL(file) };
  }
  const sw = "naturalWidth" in source ? source.naturalWidth : source.width;
  const sh = "naturalHeight" in source ? source.naturalHeight : source.height;
  let sx = 0;
  let sy = 0;
  let cw = sw;
  let ch = sh;
  if (opts.square) {
    const side = Math.min(sw, sh);
    sx = Math.round((sw - side) / 2);
    sy = Math.round((sh - side) / 2);
    cw = side;
    ch = side;
  }
  const scale = Math.min(1, opts.maxSize / Math.max(cw, ch));
  const tw = Math.max(1, Math.round(cw * scale));
  const th = Math.max(1, Math.round(ch * scale));
  const canvas = document.createElement("canvas");
  canvas.width = tw;
  canvas.height = th;
  const ctx = canvas.getContext("2d");
  if (!ctx) return { blob: file, previewUrl: URL.createObjectURL(file) };
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(source, sx, sy, cw, ch, 0, 0, tw, th);
  if ("close" in source) source.close();
  // JPEG is encodable by every browser's canvas (Safari cannot encode WebP); the server converts to WebP.
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.9));
  if (!blob) return { blob: file, previewUrl: URL.createObjectURL(file) };
  return { blob, previewUrl: URL.createObjectURL(blob) };
}

/** Single-image upload. */
export async function uploadImage<T>(path: string, blob: Blob, fields: Record<string, string> = {}): Promise<T> {
  const form = new FormData();
  form.append("file", blob, blob instanceof File ? blob.name : "image.jpg");
  for (const [k, v] of Object.entries(fields)) form.append(k, v);
  return uploadForm<T>(path, form);
}

/** Multipart upload to one of our Route Handlers. Throws ApiError with a user-facing message. */
export async function uploadForm<T>(path: string, form: FormData): Promise<T> {
  let res: Response;
  try {
    res = await fetch(path, { method: "POST", body: form, credentials: "same-origin", cache: "no-store" });
  } catch {
    throw new ApiError(0, "network_error", "通信できませんでした。電波状況をご確認ください");
  }
  const json = (await res.json().catch(() => null)) as { error?: { code?: string; message?: string } } | null;
  if (!res.ok) {
    throw new ApiError(res.status, json?.error?.code ?? "error", json?.error?.message ?? "アップロードに失敗しました");
  }
  return json as T;
}
