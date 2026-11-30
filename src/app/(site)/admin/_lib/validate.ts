import "server-only";
import type { z } from "zod";
import { Errors } from "@/server/errors";
import { zodFieldErrors } from "@/lib/schemas";
import { jaErrorMap } from "@/components/admin/zod-ja";

/** Validates untrusted Server Action input; throws an AppError whose fieldErrors runAction() forwards. */
export function parseInput<T extends z.ZodType>(schema: T, input: unknown): z.infer<T> {
  const r = schema.safeParse(input, { error: jaErrorMap });
  if (!r.success) {
    throw Errors.invalid(r.error.issues[0]?.message ?? "入力内容を確認してください", { fieldErrors: zodFieldErrors(r.error) });
  }
  return r.data;
}
