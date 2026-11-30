import { z } from "zod";

export const announcementSchema = z.object({
  title: z.string().trim().min(1, "タイトルを入力してください").max(100, "100文字以内で入力してください"),
  body: z.string().trim().min(1, "本文を入力してください").max(5000, "5000文字以内で入力してください"),
  audience: z.enum(["all", "customers", "creators"]),
  publish: z.boolean(),
});

export type AnnouncementInput = z.input<typeof announcementSchema>;
