import { revalidatePath } from "next/cache";
import { apiRoute } from "@/server/http/route";
import { Errors } from "@/server/errors";
import { deleteCreatorImage } from "@/server/services/creators";

/** Delete one of the signed-in creator's own profile photos. */
export const DELETE = apiRoute(
  { auth: "creator:manage_own", rateLimit: { name: "creator-image-delete", limit: 30, windowSeconds: 60 } },
  async ({ user, params }) => {
    const creatorId = user!.creatorId;
    if (!creatorId) throw Errors.forbidden();
    const id = params.id ?? "";
    if (!/^[0-9a-f-]{36}$/.test(id)) throw Errors.notFound("画像が見つかりません");
    await deleteCreatorImage(creatorId, id);
    revalidatePath("/creator/profile");
    revalidatePath("/creator/dashboard");
    if (user!.creatorSlug) revalidatePath(`/creators/${user!.creatorSlug}`);
    return { ok: true };
  },
);
