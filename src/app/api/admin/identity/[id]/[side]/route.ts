import { apiRoute } from "@/server/http/route";
import { Errors } from "@/server/errors";
import { readIdentityImage, type IdentitySide } from "@/server/services/identity";

/** Streams one identity document image to a reviewer (staff + MFA). Every view is audited; nothing is cached. */
export const GET = apiRoute(
  { auth: "moderation:review_profiles", rateLimit: { name: "identity-image", limit: 120, windowSeconds: 60 }, allowDuringMaintenance: true },
  async ({ user, params, ipHash }) => {
    const id = params.id ?? "";
    const side = params.side ?? "";
    if (!/^[0-9a-f-]{36}$/.test(id) || !["front", "back", "selfie"].includes(side)) throw Errors.notFound();
    const image = await readIdentityImage(user!.id, id, side as IdentitySide, ipHash);
    return new Response(Buffer.from(image.data), {
      headers: {
        "Content-Type": image.contentType,
        "Cache-Control": "private, no-store",
        "Content-Disposition": "inline",
        "X-Content-Type-Options": "nosniff",
        "Content-Security-Policy": "default-src 'none'; sandbox",
        "Cross-Origin-Resource-Policy": "same-origin",
      },
    });
  },
);
