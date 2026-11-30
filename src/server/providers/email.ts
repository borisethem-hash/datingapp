import "server-only";
import { Resend } from "resend";
import { getEnv, getServiceStatus } from "@/server/env";
import { getDb } from "@/server/db";

export interface EmailMessage {
  to: string;
  subject: string;
  text: string;
}

/**
 * E-mail port. Resend in production; in demo mode messages are captured in the demo outbox
 * (/demo/mailbox) so flows such as password reset can be completed without a mail server.
 * Returns false (and logs) when e-mail is not configured – callers must not treat that as success.
 */
export async function sendEmail(msg: EmailMessage): Promise<boolean> {
  const env = getEnv();
  if (env.demoMode) {
    const db = await getDb();
    await db.query("insert into public.demo_outbox (to_email, subject, body) values ($1, $2, $3)", [
      msg.to,
      msg.subject,
      msg.text,
    ]);
    return true;
  }
  if (getServiceStatus().email !== "ok") {
    console.warn("[email] RESEND_API_KEY / EMAIL_FROM not configured – e-mail not sent:", msg.subject);
    return false;
  }
  try {
    const resend = new Resend(env.resendApiKey);
    const { error } = await resend.emails.send({ from: env.emailFrom!, to: msg.to, subject: msg.subject, text: msg.text });
    if (error) {
      console.error("[email] send failed", error.name);
      return false;
    }
    return true;
  } catch (e) {
    console.error("[email] send failed", e instanceof Error ? e.message : "unknown");
    return false;
  }
}
