import "server-only";
import type { NextRequest } from "next/server";
import { getEnv } from "@/server/env";
import { safeEqual } from "@/server/crypto";
import { Errors } from "@/server/errors";
import { getCurrentUser } from "@/server/auth/session";

/**
 * Cron endpoints accept `Authorization: Bearer <CRON_SECRET>` (Vercel Cron / Supabase pg_net).
 * In demo mode an administrator session may also trigger them from the admin console.
 */
export async function assertCronAuthorized(req: NextRequest): Promise<void> {
  const env = getEnv();
  const header = req.headers.get("authorization") ?? "";
  if (env.cronSecret && header.startsWith("Bearer ") && safeEqual(header.slice(7), env.cronSecret)) return;
  if (env.demoMode) {
    const user = await getCurrentUser();
    if (user?.roles.includes("admin")) return;
  }
  throw Errors.unauthorized();
}
