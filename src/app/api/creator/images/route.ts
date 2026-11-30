import { z } from "zod";
import { revalidatePath } from "next/cache";
import { apiRoute } from "@/server/http/route";
import { Errors } from "@/server/errors";
import { readImageUpload } from "@/server/providers/storage";
import { MAX_CREATOR_IMAGES, addCreatorImage, reorderCreatorImages } from "@/server/services/creators";

function revalidateCreatorPages(slug: string | null) {
  revalidatePath("/creator/profile");
  revalidatePath("/creator/dashboard");
  if (slug) revalidatePath(`/creators/${slug}`);
}

/** Upload one profile photo (multipart/form-data: "file" + optional "isAiGenerated" = "true"). */
export const POST = apiRoute(
  { auth: "creator:manage_own", rateLimit: { name: "creator-image", limit: 30, windowSeconds: 600 } },
  async ({ req, user }) => {
    const creatorId = user!.creatorId;
    if (!creatorId) throw Errors.forbidden();
    const { file, form } = await readImageUpload(req);
    const isAiGenerated = form.get("isAiGenerated") === "true";
    await addCreatorImage(creatorId, file, isAiGenerated);
    revalidateCreatorPages(user!.creatorSlug);
    return { ok: true };
  },
);

/** Save the display order (first image = cover photo). */
export const PATCH = apiRoute(
  {
    auth: "creator:manage_own",
    body: z.object({ orderedIds: z.array(z.uuid()).min(1).max(MAX_CREATOR_IMAGES) }),
    rateLimit: { name: "creator-image-order", limit: 60, windowSeconds: 60 },
  },
  async ({ user, body }) => {
    const creatorId = user!.creatorId;
    if (!creatorId) throw Errors.forbidden();
    if (new Set(body.orderedIds).size !== body.orderedIds.length) throw Errors.invalid("並び順が正しくありません");
    await reorderCreatorImages(creatorId, body.orderedIds);
    revalidateCreatorPages(user!.creatorSlug);
    return { ok: true };
  },
);
