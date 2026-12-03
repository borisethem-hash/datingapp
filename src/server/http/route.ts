import "server-only";
import { NextResponse, type NextRequest } from "next/server";
import type { z } from "zod";
import * as Sentry from "@sentry/nextjs";
import { AppError, Errors, isAppError } from "@/server/errors";
import { ConfigError, getEnv } from "@/server/env";
import { hashIp } from "@/server/crypto";
import { rateLimit } from "@/server/services/rate-limit";
import { getSettings } from "@/server/services/settings";
import { getCurrentUser, requireApiPermission, requireApiUser, type SessionUser } from "@/server/auth/session";
import { runDueJobsAfterResponse } from "@/server/jobs-trigger";
import type { Permission } from "@/domain/permissions";

export interface RouteContext<TBody> {
  req: NextRequest;
  user: SessionUser | null;
  body: TBody;
  ipHash: string | undefined;
  params: Record<string, string>;
}

interface RouteOptions<TSchema extends z.ZodType | undefined> {
  /** "none" = public, "user" = any logged-in member, or a specific permission. */
  auth: "none" | "optional" | "user" | Permission;
  body?: TSchema;
  /** Requests per window, keyed by user id (or hashed IP for guests). */
  rateLimit?: { name: string; limit: number; windowSeconds: number };
  /** Cross-site request protection for state-changing methods. Disable only for signed webhooks / cron. */
  csrf?: boolean;
  /** Allow while maintenance mode is on (webhooks, cron, admin). */
  allowDuringMaintenance?: boolean;
}

export function clientIp(req: NextRequest): string | null {
  const fwd = req.headers.get("x-forwarded-for");
  if (fwd) return fwd.split(",")[0]?.trim() ?? null;
  return req.headers.get("x-real-ip");
}

function checkSameOrigin(req: NextRequest): void {
  const method = req.method.toUpperCase();
  if (method === "GET" || method === "HEAD" || method === "OPTIONS") return;
  const origin = req.headers.get("origin");
  const allowed = new Set([new URL(getEnv().appUrl).origin, req.nextUrl.origin]);
  if (origin) {
    if (!allowed.has(origin)) throw Errors.forbidden("不正なリクエスト元です");
    return;
  }
  // No Origin header (some beacons / older browsers): fall back to Fetch Metadata.
  const site = req.headers.get("sec-fetch-site");
  if (site && site !== "same-origin" && site !== "none") throw Errors.forbidden("不正なリクエスト元です");
  if (!site) throw Errors.forbidden("不正なリクエスト元です");
}

export function errorResponse(error: unknown): NextResponse {
  if (isAppError(error)) {
    return NextResponse.json(
      { error: { code: error.code, message: error.message, details: error.details ?? null } },
      { status: error.status },
    );
  }
  if (error instanceof ConfigError) {
    return NextResponse.json(
      { error: { code: "service_not_configured", message: error.message, details: { service: error.service } } },
      { status: 503 },
    );
  }
  console.error("[api] unexpected error", error instanceof Error ? error.message : "unknown");
  Sentry.captureException(error);
  return NextResponse.json(
    { error: { code: "internal_error", message: "サーバーでエラーが発生しました。時間をおいて再度お試しください" } },
    { status: 500 },
  );
}

export function apiRoute<TSchema extends z.ZodType | undefined = undefined>(
  opts: RouteOptions<TSchema>,
  handler: (ctx: RouteContext<TSchema extends z.ZodType ? z.infer<TSchema> : undefined>) => Promise<unknown>,
) {
  return async (req: NextRequest, routeCtx?: { params?: Promise<Record<string, string>> }) => {
    // The cron endpoints run the jobs themselves.
    if (!req.nextUrl.pathname.startsWith("/api/jobs/")) runDueJobsAfterResponse();
    try {
      if (opts.csrf !== false) checkSameOrigin(req);
      const ipHash = hashIp(clientIp(req));

      if (!opts.allowDuringMaintenance) {
        const settings = await getSettings();
        if (settings.maintenanceMode) {
          const u = await getCurrentUser();
          if (!u?.roles.includes("admin")) throw Errors.maintenance(settings.maintenanceMessage);
        }
      }

      let user: SessionUser | null = null;
      if (opts.auth === "user") user = await requireApiUser();
      else if (opts.auth === "optional") user = await getCurrentUser();
      else if (opts.auth !== "none") user = await requireApiPermission(opts.auth);

      if (opts.rateLimit) {
        const who = user?.id ?? ipHash ?? "anonymous";
        await rateLimit(`${opts.rateLimit.name}:${who}`, opts.rateLimit.limit, opts.rateLimit.windowSeconds);
      }

      let body: unknown = undefined;
      if (opts.body) {
        let raw: unknown;
        try {
          raw = req.method === "GET" ? Object.fromEntries(req.nextUrl.searchParams) : await req.json();
        } catch {
          throw Errors.invalid("リクエストの形式が正しくありません");
        }
        const parsed = opts.body.safeParse(raw);
        if (!parsed.success) {
          throw Errors.invalid(parsed.error.issues[0]?.message ?? "入力内容を確認してください", {
            issues: parsed.error.issues.map((i) => ({ path: i.path.join("."), message: i.message })),
          });
        }
        body = parsed.data;
      }

      const params = routeCtx?.params ? await routeCtx.params : {};
      const result = await handler({
        req,
        user,
        body: body as TSchema extends z.ZodType ? z.infer<TSchema> : undefined,
        ipHash,
        params,
      });
      if (result instanceof Response) return result;
      return NextResponse.json(result ?? { ok: true }, { headers: { "Cache-Control": "no-store" } });
    } catch (error) {
      return errorResponse(error);
    }
  };
}

export { AppError };
