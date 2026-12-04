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
import { cancelCall, requestCall } from "@/server/services/calls";
import { getEnv, getServiceStatus, paymentsSimulated, resetEnvCache } from "@/server/env";
import { mockPaymentProvider } from "@/server/providers/payments/demo";
import { demoCreator, otherCustomer, setHumanOnline } from "./helpers";

let creator: Awaited<ReturnType<typeof demoCreator>>;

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
    const p = await one<{ status: string; provider: string; mode: string; authorized_amount: number }>(
      await getDb(),
      "select status, provider, mode, authorized_amount from public.payments where call_session_id = $1",
      [r.sessionId],
    );
    expect(p).toMatchObject({ status: "authorized", provider: "demo", mode: "demo", authorized_amount: r.amount });
    await cancelCall(customer, r.sessionId);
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
