import "server-only";
import { headers } from "next/headers";
import { isAppError } from "@/server/errors";
import { ConfigError } from "@/server/env";
import { hashIp } from "@/server/crypto";
import type { ActionResult } from "@/lib/schemas";

export async function requestMeta(): Promise<{ ipHash?: string; userAgent: string | null }> {
  const h = await headers();
  const ip = h.get("x-forwarded-for")?.split(",")[0]?.trim() ?? h.get("x-real-ip");
  return { ipHash: hashIp(ip), userAgent: h.get("user-agent") };
}

/** Converts thrown AppErrors into a form-friendly result; unexpected errors become a generic message. */
export async function runAction<T>(fn: () => Promise<T>): Promise<ActionResult<T>> {
  try {
    const data = await fn();
    return { ok: true, data };
  } catch (e) {
    // Let Next.js redirect()/notFound() propagate.
    if (e && typeof e === "object" && "digest" in e && typeof (e as { digest: unknown }).digest === "string" && (e as { digest: string }).digest.startsWith("NEXT_")) {
      throw e;
    }
    if (isAppError(e)) return { ok: false, message: e.message, fieldErrors: (e.details?.fieldErrors as Record<string, string>) ?? undefined };
    if (e instanceof ConfigError) return { ok: false, message: e.message };
    console.error("[action] unexpected error", e instanceof Error ? e.message : "unknown");
    return { ok: false, message: "エラーが発生しました。時間をおいて再度お試しください" };
  }
}
