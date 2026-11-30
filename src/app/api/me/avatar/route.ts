import { revalidatePath } from "next/cache";
import { apiRoute } from "@/server/http/route";
import { readImageUpload } from "@/server/providers/storage";
import { removeAvatar, updateAvatar } from "@/server/services/users";

/** Upload / replace the signed-in member's avatar (multipart/form-data, field "file"). */
export const POST = apiRoute(
  { auth: "profile:edit", rateLimit: { name: "avatar", limit: 10, windowSeconds: 600 } },
  async ({ req, user }) => {
    const { file } = await readImageUpload(req);
    const url = await updateAvatar(user!.id, file);
    revalidatePath("/", "layout");
    return { url };
  },
);

export const DELETE = apiRoute(
  { auth: "profile:edit", rateLimit: { name: "avatar", limit: 10, windowSeconds: 600 } },
  async ({ user }) => {
    await removeAvatar(user!.id);
    revalidatePath("/", "layout");
    return { ok: true };
  },
);
