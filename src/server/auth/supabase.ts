import "server-only";
import { createServerClient } from "@supabase/ssr";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { cookies } from "next/headers";
import { getEnv } from "@/server/env";
import { Errors } from "@/server/errors";

/** Supabase client bound to the request cookies (Server Components, Route Handlers, Server Actions). */
export async function supabaseServer(): Promise<SupabaseClient> {
  const env = getEnv();
  if (!env.supabaseUrl || !env.supabaseAnonKey) throw Errors.notConfigured("認証サービス（Supabase）");
  const store = await cookies();
  return createServerClient(env.supabaseUrl, env.supabaseAnonKey, {
    cookies: {
      getAll() {
        return store.getAll();
      },
      setAll(list) {
        try {
          for (const { name, value, options } of list) store.set(name, value, options);
        } catch {
          // Called from a Server Component: cookies are refreshed by the proxy instead.
        }
      },
    },
  });
}

let admin: SupabaseClient | null = null;

/** Service-role client (bypasses RLS). Server only, never sent to browsers. */
export function supabaseAdmin(): SupabaseClient {
  const env = getEnv();
  if (!env.supabaseUrl || !env.supabaseServiceRoleKey) throw Errors.notConfigured("Supabase サービスロールキー");
  if (!admin) {
    admin = createClient(env.supabaseUrl, env.supabaseServiceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
  }
  return admin;
}
