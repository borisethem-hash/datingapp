import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const callbacks: (() => Promise<void>)[] = [];
const runJob = vi.fn(async () => ({}));
const ranWithin = vi.fn(async () => false);

vi.mock("next/server", () => ({ after: (fn: () => Promise<void>) => callbacks.push(fn) }));
vi.mock("@/server/services/jobs", () => ({ runJob, ranWithin }));

/** On Vercel there is no in-process scheduler: API traffic runs the every-minute job after responding. */
describe("サーバーレス環境での定期処理", () => {
  beforeEach(() => {
    callbacks.length = 0;
    runJob.mockClear();
    ranWithin.mockClear();
    vi.resetModules();
    delete (globalThis as { __talkroomJobPoke?: number }).__talkroomJobPoke;
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.useRealTimers();
  });

  it("Vercel では、アクセスがあると応答後に整合処理を実行する（1分に1回まで）", async () => {
    vi.stubEnv("VERCEL", "1");
    vi.stubEnv("INTERNAL_SCHEDULER", "");
    vi.useFakeTimers({ toFake: ["Date"] });
    const { runDueJobsAfterResponse } = await import("@/server/jobs-trigger");
    runDueJobsAfterResponse();
    runDueJobsAfterResponse();
    expect(callbacks).toHaveLength(1);
    await callbacks[0]!();
    expect(ranWithin).toHaveBeenCalledWith("reconcile", 1);
    expect(runJob).toHaveBeenCalledWith("reconcile");
    vi.setSystemTime(Date.now() + 61_000);
    runDueJobsAfterResponse();
    expect(callbacks).toHaveLength(2);
  });

  it("別のインスタンスが直前に実行していれば、重ねて実行しない", async () => {
    vi.stubEnv("VERCEL", "1");
    vi.stubEnv("INTERNAL_SCHEDULER", "");
    ranWithin.mockResolvedValueOnce(true);
    const { runDueJobsAfterResponse } = await import("@/server/jobs-trigger");
    runDueJobsAfterResponse();
    await callbacks[0]!();
    expect(runJob).not.toHaveBeenCalled();
  });

  it("通常のサーバー（next start）ではサーバー内の定期実行に任せる", async () => {
    vi.stubEnv("VERCEL", "");
    vi.stubEnv("INTERNAL_SCHEDULER", "");
    const { runDueJobsAfterResponse } = await import("@/server/jobs-trigger");
    runDueJobsAfterResponse();
    expect(callbacks).toHaveLength(0);
  });
});
