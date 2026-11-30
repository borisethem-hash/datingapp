"use server";

import { revalidatePath } from "next/cache";
import { requireApiPermission } from "@/server/auth/session";
import { requestMeta, runAction } from "@/server/http/action";
import { upsertCategory } from "@/server/services/admin";
import type { ActionResult } from "@/lib/schemas";
import { parseInput } from "../../_lib/validate";
import { categorySchema } from "./schema";

export async function saveCategoryAction(input: unknown): Promise<ActionResult> {
  return runAction(async () => {
    const actor = await requireApiPermission("admin:categories");
    const v = parseInput(categorySchema, input);
    const { ipHash } = await requestMeta();
    await upsertCategory(
      actor.id,
      {
        id: v.id ?? null,
        slug: v.slug,
        name: v.name,
        description: v.description || null,
        icon: v.icon || null,
        sortOrder: v.sortOrder,
        isActive: v.isActive,
      },
      ipHash,
    );
    revalidatePath("/admin/categories");
    // Category lists appear on public pages (home, search, category pages).
    revalidatePath("/", "layout");
  });
}
