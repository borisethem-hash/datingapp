import "server-only";
import sharp from "sharp";
import { randomUUID } from "node:crypto";
import { getEnv } from "@/server/env";
import { getDb, one } from "@/server/db";
import { Errors } from "@/server/errors";

export const MAX_UPLOAD_BYTES = 8 * 1024 * 1024;
const ALLOWED_INPUT = new Set(["image/jpeg", "image/png", "image/webp", "image/heic", "image/heif"]);

export interface StoredImage {
  path: string;
  url: string;
  width: number;
  height: number;
}

/**
 * Validates and re-encodes an uploaded image:
 *  - size / MIME allow-list, then real format detection by sharp (not trusting the extension)
 *  - auto-rotate, resize to max 1440px, encode as WebP
 *  - all metadata (EXIF incl. GPS, XMP, ICC) is dropped because sharp does not copy it unless asked
 */
export async function processImage(file: File, opts: { maxSize?: number } = {}): Promise<{ buffer: Buffer; width: number; height: number }> {
  if (file.size === 0) throw Errors.invalid("ファイルが空です");
  if (file.size > MAX_UPLOAD_BYTES) throw Errors.invalid("画像サイズは8MB以下にしてください");
  if (file.type && !ALLOWED_INPUT.has(file.type)) throw Errors.invalid("JPEG / PNG / WebP 形式の画像を選択してください");
  const input = Buffer.from(await file.arrayBuffer());
  let meta: Awaited<ReturnType<ReturnType<typeof sharp>["metadata"]>>;
  try {
    meta = await sharp(input, { limitInputPixels: 40_000_000 }).metadata();
  } catch {
    throw Errors.invalid("画像を読み込めませんでした");
  }
  if (!meta.format || !["jpeg", "png", "webp", "heif"].includes(meta.format)) {
    throw Errors.invalid("対応していない画像形式です");
  }
  const max = opts.maxSize ?? 1440;
  const { data, info } = await sharp(input, { limitInputPixels: 40_000_000 })
    .rotate()
    .resize({ width: max, height: max, fit: "inside", withoutEnlargement: true })
    .webp({ quality: 82 })
    .toBuffer({ resolveWithObject: true });
  return { buffer: data, width: info.width, height: info.height };
}

export async function storeImage(bucket: "creator-images" | "avatars", ownerId: string, buffer: Buffer, width: number, height: number): Promise<StoredImage> {
  const env = getEnv();
  if (env.demoMode) {
    const db = await getDb();
    const row = await one<{ id: string }>(
      db,
      "insert into public.demo_media (content_type, data) values ('image/webp', $1) returning id",
      [new Uint8Array(buffer)],
    );
    return { path: `demo/${row.id}`, url: `/api/media/${row.id}`, width, height };
  }
  const { supabaseAdmin } = await import("@/server/auth/supabase");
  const path = `${ownerId}/${randomUUID()}.webp`;
  const { error } = await supabaseAdmin().storage.from(bucket).upload(path, buffer, {
    contentType: "image/webp",
    cacheControl: "31536000",
    upsert: false,
  });
  if (error) throw Errors.invalid("画像の保存に失敗しました。時間をおいて再度お試しください");
  const { data } = supabaseAdmin().storage.from(bucket).getPublicUrl(path);
  return { path, url: data.publicUrl, width, height };
}

export async function deleteStoredImage(bucket: "creator-images" | "avatars", path: string): Promise<void> {
  const env = getEnv();
  if (env.demoMode) {
    if (path.startsWith("demo/")) {
      const db = await getDb();
      await db.query("delete from public.demo_media where id = $1", [path.slice(5)]);
    }
    return;
  }
  if (path.startsWith("demo-static/")) return;
  const { supabaseAdmin } = await import("@/server/auth/supabase");
  await supabaseAdmin().storage.from(bucket).remove([path]);
}
