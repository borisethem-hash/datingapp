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
export async function processImage(file: Blob, opts: { maxSize?: number } = {}): Promise<{ buffer: Buffer; width: number; height: number }> {
  if (file.size === 0) throw Errors.invalid("ファイルが空です");
  if (file.size > MAX_UPLOAD_BYTES) throw Errors.invalid("画像サイズは8MB以下にしてください");
  if (file.type && !ALLOWED_INPUT.has(file.type)) throw Errors.invalid("JPEG / PNG / WebP 形式の画像を選択してください");
  const input = Buffer.from(await file.arrayBuffer());
  let meta: Awaited<ReturnType<ReturnType<typeof sharp>["metadata"]>>;
  try {
    meta = await sharp(input, { limitInputPixels: 40_000_000 }).metadata();
  } catch {
    throw Errors.invalid("画像を読み込めませんでした。JPEG・PNG・WebP 形式の画像でお試しください");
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

/**
 * Reads the image part of a multipart/form-data request (Route Handlers only — Server Actions are
 * capped at 1 MB). Oversized bodies are rejected from Content-Length before anything is buffered.
 */
export async function readImageUpload(req: Request, field = "file"): Promise<{ file: File; form: FormData }> {
  const declared = Number(req.headers.get("content-length") ?? "0");
  if (declared > MAX_UPLOAD_BYTES + 64 * 1024) throw Errors.invalid("画像サイズは8MB以下にしてください");
  if (!(req.headers.get("content-type") ?? "").toLowerCase().startsWith("multipart/form-data")) {
    throw Errors.invalid("リクエストの形式が正しくありません");
  }
  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    throw Errors.invalid("リクエストの形式が正しくありません");
  }
  const file = form.get(field);
  if (!(file instanceof File)) throw Errors.invalid("画像ファイルを選択してください");
  return { file, form };
}

/** Reads several image parts of one multipart/form-data request (identity documents). */
export async function readMultipartForm(req: Request, maxFiles: number): Promise<FormData> {
  const declared = Number(req.headers.get("content-length") ?? "0");
  if (declared > MAX_UPLOAD_BYTES * maxFiles + 64 * 1024) throw Errors.invalid("画像サイズは1枚8MB以下にしてください");
  if (!(req.headers.get("content-type") ?? "").toLowerCase().startsWith("multipart/form-data")) {
    throw Errors.invalid("リクエストの形式が正しくありません");
  }
  try {
    return await req.formData();
  } catch {
    throw Errors.invalid("リクエストの形式が正しくありません");
  }
}

const PRIVATE_BUCKET = "identity-documents";

/**
 * Private images (identity documents). The bucket is not public and has no storage policies, so the
 * files can only be read through readPrivateImage() by code that has already checked permissions.
 */
export async function storePrivateImage(ownerId: string, buffer: Buffer): Promise<string> {
  if (getEnv().demoMode) {
    const db = await getDb();
    const row = await one<{ id: string }>(
      db,
      "insert into public.demo_private_media (content_type, data) values ('image/webp', $1) returning id",
      [new Uint8Array(buffer)],
    );
    return `demo/${row.id}`;
  }
  const { supabaseAdmin } = await import("@/server/auth/supabase");
  const path = `${ownerId}/${randomUUID()}.webp`;
  const { error } = await supabaseAdmin().storage.from(PRIVATE_BUCKET).upload(path, buffer, { contentType: "image/webp", cacheControl: "0", upsert: false });
  if (error) {
    console.error("[storage] private upload failed", error.message);
    throw Errors.invalid("画像の保存に失敗しました。時間をおいて再度お試しください");
  }
  return path;
}

export async function readPrivateImage(path: string): Promise<{ data: Uint8Array; contentType: string } | null> {
  if (getEnv().demoMode) {
    const db = await getDb();
    const rows = await db.query<{ data: Uint8Array; content_type: string }>(
      "select data, content_type from public.demo_private_media where id = $1",
      [path.replace(/^demo\//, "")],
    );
    return rows[0] ? { data: rows[0].data, contentType: rows[0].content_type } : null;
  }
  const { supabaseAdmin } = await import("@/server/auth/supabase");
  const { data, error } = await supabaseAdmin().storage.from(PRIVATE_BUCKET).download(path);
  if (error || !data) return null;
  return { data: new Uint8Array(await data.arrayBuffer()), contentType: "image/webp" };
}

/** Throws when the file could not be deleted, so callers keep it on record and retry. */
export async function deletePrivateImage(path: string): Promise<void> {
  if (getEnv().demoMode) {
    const db = await getDb();
    await db.query("delete from public.demo_private_media where id = $1", [path.replace(/^demo\//, "")]);
    return;
  }
  const { supabaseAdmin } = await import("@/server/auth/supabase");
  const { error } = await supabaseAdmin().storage.from(PRIVATE_BUCKET).remove([path]);
  if (error) throw new Error(error.message);
}

/** Maps a URL produced by storeImage() back to its storage path (null for foreign / static URLs). */
export function storagePathFromUrl(bucket: "creator-images" | "avatars", url: string | null | undefined): string | null {
  if (!url) return null;
  const demo = /^\/api\/media\/([0-9a-f-]{36})$/.exec(url);
  if (demo) return `demo/${demo[1]}`;
  const marker = `/storage/v1/object/public/${bucket}/`;
  const at = url.indexOf(marker);
  if (at < 0) return null;
  const supabaseUrl = getEnv().supabaseUrl;
  if (supabaseUrl && !url.startsWith(supabaseUrl)) return null;
  const path = decodeURIComponent(url.slice(at + marker.length).split("?")[0] ?? "");
  return /^[0-9a-f-]{36}\/[0-9a-f-]{36}\.webp$/.test(path) ? path : null;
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
