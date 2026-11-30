import { z } from "zod";
import { apiRoute } from "@/server/http/route";
import { getDb, one } from "@/server/db";
import { getPaymentProvider } from "@/server/providers/payments";

/** Saved cards are listed straight from the payment provider; card details are never stored locally. */
async function customerRef(userId: string, email: string | null): Promise<string | null> {
  const provider = await getPaymentProvider();
  const db = await getDb();
  const row = await one<{ stripe_customer_id: string | null }>(db, "select stripe_customer_id from public.profiles where id = $1", [userId]);
  const ref = await provider.ensureCustomer({ userId, email, existing: row.stripe_customer_id });
  if (ref && provider.kind === "stripe" && ref !== row.stripe_customer_id) {
    await db.query("update public.profiles set stripe_customer_id = $2 where id = $1", [userId, ref]);
  }
  return ref;
}

export const GET = apiRoute({ auth: "user", rateLimit: { name: "cards", limit: 30, windowSeconds: 60 } }, async ({ user }) => {
  const provider = await getPaymentProvider();
  const ref = await customerRef(user!.id, user!.email);
  return { cards: ref ? await provider.listCards(ref) : [], provider: provider.kind };
});

export const POST = apiRoute({ auth: "user", rateLimit: { name: "cards-setup", limit: 10, windowSeconds: 60 } }, async ({ user }) => {
  const provider = await getPaymentProvider();
  const ref = await customerRef(user!.id, user!.email);
  if (!ref) return { clientSecret: null };
  return provider.createSetupIntent(ref);
});

export const DELETE = apiRoute(
  { auth: "user", body: z.object({ paymentMethodId: z.string().min(3).max(100) }), rateLimit: { name: "cards-delete", limit: 10, windowSeconds: 60 } },
  async ({ user, body }) => {
    const provider = await getPaymentProvider();
    const ref = await customerRef(user!.id, user!.email);
    if (ref) await provider.detachCard(ref, body.paymentMethodId);
    return { ok: true };
  },
);
