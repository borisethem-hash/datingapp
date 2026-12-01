import { revalidatePath } from "next/cache";
import { z } from "zod";
import { apiRoute } from "@/server/http/route";
import { Errors } from "@/server/errors";
import { DOCUMENT_TYPE_KEYS, isRealDate } from "@/domain/identity";
import { readMultipartForm } from "@/server/providers/storage";
import { submitIdentity } from "@/server/services/identity";

const fields = z.object({
  documentType: z.enum(DOCUMENT_TYPE_KEYS, { error: "本人確認書類の種類を選択してください" }),
  legalName: z.string({ error: "氏名を入力してください" }).trim().min(1, "氏名を入力してください").max(60, "60文字以内で入力してください"),
  dateOfBirth: z.string({ error: "生年月日を入力してください" }).refine(isRealDate, "生年月日を正しく入力してください"),
});

const image = (form: FormData, name: string): File | null => {
  const f = form.get(name);
  return f instanceof File && f.size > 0 ? f : null;
};

/** Submits identity documents (multipart/form-data: fields + "front", "back" when required, "selfie"). */
export const POST = apiRoute({ auth: "user", rateLimit: { name: "identity", limit: 8, windowSeconds: 3600 } }, async ({ req, user, ipHash }) => {
  if (user!.status !== "active") throw Errors.suspended();
  const form = await readMultipartForm(req, 3);
  const parsed = fields.safeParse({ documentType: form.get("documentType"), legalName: form.get("legalName"), dateOfBirth: form.get("dateOfBirth") });
  if (!parsed.success) throw Errors.invalid(parsed.error.issues[0]?.message ?? "入力内容を確認してください");
  const front = image(form, "front");
  const selfie = image(form, "selfie");
  if (!front) throw Errors.invalid("書類の表面の画像を選択してください");
  if (!selfie) throw Errors.invalid("本人の顔写真を選択してください");
  const id = await submitIdentity(user!, { ...parsed.data, front, back: image(form, "back"), selfie }, ipHash);
  revalidatePath("/mypage", "layout");
  revalidatePath("/creator", "layout");
  return { id };
});
