import { test } from "vitest";
process.loadEnvFile(".env.local");
process.env.DEMO_MODE = "false";
const t = async (label: string, fn: () => Promise<unknown>) => {
  const s = Date.now();
  try { const r = await fn(); console.log(label, Date.now() - s, "ms", Array.isArray(r) ? `rows=${r.length}` : ""); }
  catch (e) { console.log(label, "ERR", Date.now() - s, "ms", (e as Error).message); }
};
test("probe", async () => {
  const { resetEnvCache, getEnv } = await import("@/server/env");
  resetEnvCache();
  console.log("demoMode", getEnv().demoMode);
  const settings = await import("@/server/services/settings");
  const creators = await import("@/server/services/creators");
  await t("getSettings#1", () => settings.getSettings());
  await t("listCategories", () => creators.listCategories());
  await t("listOnlineCreators", () => creators.listOnlineCreators(12, null));
  await t("listPopularCreators", () => creators.listPopularCreators(8, null));
  await t("listNewCreators", () => creators.listNewCreators(4, null));
  await t("searchCreators", () => creators.searchCreators({} as never));
  await t("parallel x5", () => Promise.all([creators.listOnlineCreators(12, null), creators.listPopularCreators(8, null), creators.listNewCreators(4, null), creators.listCategories(), settings.getSettings()]));
}, 300_000);
