import "server-only";
import { cookies } from "next/headers";
import { z } from "zod";
import { getEnv } from "@/server/env";

/**
 * Short-lived cookie that pre-fills the login form right after sign-up, so the address does not have
 * to travel in the URL (browser history, access logs).
 */
const COOKIE = "tr_registered";
const emailSchema = z.email().max(254);

export async function rememberRegisteredEmail(email: string): Promise<void> {
  (await cookies()).set(COOKIE, email, {
    httpOnly: true,
    sameSite: "lax",
    secure: getEnv().appUrl.startsWith("https://"),
    path: "/",
    maxAge: 600,
  });
}

export async function readRegisteredEmail(): Promise<string | undefined> {
  const value = (await cookies()).get(COOKIE)?.value;
  return value && emailSchema.safeParse(value).success ? value : undefined;
}

/** Server Actions / Route Handlers only (Server Components cannot write cookies). */
export async function forgetRegisteredEmail(): Promise<void> {
  const store = await cookies();
  if (store.has(COOKIE)) store.delete(COOKIE);
}
