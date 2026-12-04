import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

/**
 * PAYMENTS_MODE=mock (development before Stripe is connected): the simulated provider on a real
 * deployment. Pressing the pay button must settle at once and ring the creator, with no card form.
 */
vi.mock("@/server/providers/payments", async (original) => {
  const { mockPaymentProvider } = await import("@/server/providers/payments/demo");
  return { ...(await original<typeof import("@/server/providers/payments")>()), getPaymentProvider: async () => mockPaymentProvider };
});

import { getDb, one } from "@/server/db";
import { acceptCall, cancelCall, cancelIntentQuietly, demoAuthorize, endCall, recordVoiceEvent, requestCall } from "@/server/services/calls";
import { getEnv, getServiceStatus, paymentsSimulated, resetEnvCache } from "@/server/env";
import { mockPaymentProvider } from "@/server/providers/payments/demo";
import { demoCreator, otherCustomer, sessionRow, setHumanOnline } from "./helpers";

let creator: Awaited<ReturnType<typeof demoCreator>>;
const ago = (s: number) => new Date(Date.now() - s * 1000);

async function payment(sessionId: string) {
  return one<{ status: string; provider: string; mode: string; authorized_amount: number; captured_amount: number; provider_intent_id: string }>(
    await getDb(),
    "select status, provider, mode, authorized_amount, captured_amount, provider_intent_id from public.payments where call_session_id = $1",
    [sessionId],
  );
}

beforeAll(async () => {
  await getDb();
  creator = await demoCreator();
});

describe("PAYMENTS_MODE=mock", () => {
  it("rings the creator straight after the pay button, recorded as a simulated payment", async () => {
    const customer = await otherCustomer(3);
    await setHumanOnline(creator.creatorId);
    const r = await requestCall(customer, { creatorId: creator.creatorId, maxMinutes: 10 });
    expect(r.status).toBe("ringing");
    expect(r.provider).toBe("demo");
    const p = await payment(r.sessionId);
    expect(p).toMatchObject({ status: "authorized", provider: "demo", mode: "demo", authorized_amount: r.amount });
    expect(p.provider_intent_id).toMatch(/^mock_pi_/);
    // A repeated confirmation (3-D Secure return URL, double click) changes nothing.
    expect((await demoAuthorize(customer, r.sessionId, "approve")).status).toBe("ringing");
    await cancelCall(customer, r.sessionId);
    await cancelIntentQuietly(r.sessionId);
    expect((await mockPaymentProvider.retrieveIntent(p.provider_intent_id)).status).toBe("canceled");
  });

  it("settles a finished call for exactly the talked minutes, with no intent table", async () => {
    await (await getDb()).query("delete from public.demo_intents");
    const customer = await otherCustomer(4);
    await setHumanOnline(creator.creatorId);
    const r = await requestCall(customer, { creatorId: creator.creatorId, maxMinutes: 10 });
    expect(r.status).toBe("ringing");
    await acceptCall(creator, r.sessionId);
    const start = ago(3 * 60);
    for (const [role, id, conn] of [["customer", customer.id, "c"], ["creator", creator.id, "k"]] as const) {
      await recordVoiceEvent({ sessionId: r.sessionId, type: "audio_on", identity: `${role}:${id}`, connectionId: conn, occurredAt: start, source: "demo", externalId: `mock-on:${conn}` });
    }
    for (const [role, id, conn] of [["customer", customer.id, "c"], ["creator", creator.id, "k"]] as const) {
      await recordVoiceEvent({ sessionId: r.sessionId, type: "left", identity: `${role}:${id}`, connectionId: conn, occurredAt: new Date(start.getTime() + 150_000), source: "demo", externalId: `mock-off:${conn}` });
    }
    await endCall(customer, r.sessionId);
    const s = await sessionRow(r.sessionId);
    expect(s.status).toBe("completed");
    expect(s.billed_minutes).toBe(3);
    const p = await payment(r.sessionId);
    expect(p).toMatchObject({ status: "captured", mode: "demo", captured_amount: s.final_amount });
    expect((await mockPaymentProvider.retrieveIntent(p.provider_intent_id)).status).toBe("succeeded");
    const stored = await one<{ n: number }>(await getDb(), "select count(*)::int as n from public.demo_intents");
    expect(stored.n).toBe(0);
  });

  it("offers no pretend saved card", async () => {
    expect(await mockPaymentProvider.listCards("demo_cus_x")).toEqual([]);
  });
});

describe("environment", () => {
  const KEYS = ["DEMO_MODE", "PAYMENTS_MODE", "LIVEKIT_URL", "NEXT_PUBLIC_LIVEKIT_URL", "LIVEKIT_API_KEY", "LIVEKIT_API_SECRET", "STRIPE_SECRET_KEY"];
  const saved = Object.fromEntries(KEYS.map((k) => [k, process.env[k]]));
  afterEach(() => {
    for (const k of KEYS) {
      if (saved[k] === undefined) delete process.env[k];
      else process.env[k] = saved[k];
    }
    resetEnvCache();
  });

  it("reads PAYMENTS_MODE=mock and LiveKit Cloud's LIVEKIT_URL name on a real deployment", () => {
    Object.assign(process.env, {
      DEMO_MODE: "false",
      PAYMENTS_MODE: "mock",
      LIVEKIT_URL: "wss://example.livekit.cloud",
      LIVEKIT_API_KEY: "key",
      LIVEKIT_API_SECRET: "secret",
    });
    delete process.env.NEXT_PUBLIC_LIVEKIT_URL;
    resetEnvCache();
    expect(getEnv().livekitUrl).toBe("wss://example.livekit.cloud");
    expect(paymentsSimulated()).toBe(true);
    expect(getServiceStatus()).toMatchObject({ payments: "demo", voice: "ok" });
  });

  it("keeps real payments required when PAYMENTS_MODE is not set", () => {
    Object.assign(process.env, { DEMO_MODE: "false" });
    delete process.env.PAYMENTS_MODE;
    delete process.env.STRIPE_SECRET_KEY;
    resetEnvCache();
    expect(paymentsSimulated()).toBe(false);
    expect(getServiceStatus().payments).toBe("missing");
  });
});
