import "server-only";
import { jsonParam, type Queryable } from "@/server/db";

export interface AuditInput {
  actorId: string | null;
  action: string;
  targetType?: string;
  targetId?: string;
  details?: Record<string, unknown>;
  ipHash?: string;
}

/** Append-only administrative audit log. Must be called inside the same transaction as the change. */
export async function audit(q: Queryable, input: AuditInput): Promise<void> {
  await q.query(
    `insert into public.audit_logs (actor_id, action, target_type, target_id, details, ip_hash)
     values ($1, $2, $3, $4, $5::jsonb, $6)`,
    [
      input.actorId,
      input.action,
      input.targetType ?? null,
      input.targetId ?? null,
      jsonParam(input.details ?? {}),
      input.ipHash ?? null,
    ],
  );
}
