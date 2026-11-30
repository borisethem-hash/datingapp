import { NextResponse, type NextRequest } from "next/server";
import { getDb, maybeOne } from "@/server/db";
import { getEnv } from "@/server/env";

/** DEMO ONLY: serves images uploaded in demo mode (stored in the embedded DB instead of Supabase Storage). */
export async function GET(_req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  if (!getEnv().demoMode) return new NextResponse(null, { status: 404 });
  const { id } = await ctx.params;
  if (!/^[0-9a-f-]{36}$/.test(id)) return new NextResponse(null, { status: 404 });
  const db = await getDb();
  const row = await maybeOne<{ data: Uint8Array; content_type: string }>(db, "select data, content_type from public.demo_media where id = $1", [id]);
  if (!row) return new NextResponse(null, { status: 404 });
  return new NextResponse(Buffer.from(row.data), {
    headers: {
      "Content-Type": row.content_type,
      "Cache-Control": "public, max-age=31536000, immutable",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'",
    },
  });
}
