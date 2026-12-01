import "server-only";
import { getDb, jsonParam, maybeOne } from "@/server/db";
import { resolveSettings, settingsSchema, type PlatformSettings } from "@/domain/settings";
import { audit } from "./audit";
import { Errors } from "@/server/errors";

const TTL_MS = 10_000;
type Cache = { value: PlatformSettings; at: number };
const g = globalThis as unknown as { __talkroomSettings?: Cache };

export async function getSettings(): Promise<PlatformSettings> {
  const hit = g.__talkroomSettings;
  if (hit && Date.now() - hit.at < TTL_MS) return hit.value;
  const db = await getDb();
  const row = await maybeOne<{ settings: unknown }>(db, "select settings from public.platform_settings where id = 1");
  const value = resolveSettings(row?.settings ?? {});
  g.__talkroomSettings = { value, at: Date.now() };
  return value;
}

export function invalidateSettingsCache(): void {
  g.__talkroomSettings = undefined;
}

export async function updateSettings(
  actorId: string,
  patch: Partial<PlatformSettings>,
  ipHash?: string,
): Promise<PlatformSettings> {
  const current = await getSettings();
  const next = { ...current, ...patch, legal: { ...current.legal, ...(patch.legal ?? {}) } };
  const parsed = settingsSchema.safeParse(next);
  if (!parsed.success) {
    throw Errors.invalid(parsed.error.issues[0]?.message ?? "設定値が不正です", {
      issues: parsed.error.issues.map((i) => ({ path: i.path.join("."), message: i.message })),
    });
  }
  const db = await getDb();
  await db.tx(async (q) => {
    await q.query(
      `insert into public.platform_settings (id, settings, updated_by, updated_at)
       values (1, $1::jsonb, $2, now())
       on conflict (id) do update set settings = excluded.settings, updated_by = excluded.updated_by, updated_at = now()`,
      [jsonParam(parsed.data), actorId],
    );
    const changed = Object.keys(patch).filter(
      (k) => JSON.stringify((current as Record<string, unknown>)[k]) !== JSON.stringify((parsed.data as Record<string, unknown>)[k]),
    );
    await audit(q, {
      actorId,
      action: "settings.update",
      targetType: "platform_settings",
      targetId: "1",
      details: {
        changed,
        before: Object.fromEntries(changed.map((k) => [k, (current as Record<string, unknown>)[k]])),
        after: Object.fromEntries(changed.map((k) => [k, (parsed.data as Record<string, unknown>)[k]])),
      },
      ipHash,
    });
  });
  invalidateSettingsCache();
  if (parsed.data.identityMethod !== current.identityMethod) {
    const { refreshAllVerifications } = await import("./verification");
    await refreshAllVerifications();
  }
  return parsed.data;
}
