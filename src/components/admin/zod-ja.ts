import { z } from "zod";

const ja = z.locales.ja();

/**
 * Friendly Japanese messages for schemas that do not define their own (custom messages on the
 * schema always win). Falls back to Zod's built-in Japanese locale.
 */
export const jaErrorMap: z.core.$ZodErrorMap = (iss) => {
  switch (iss.code) {
    case "invalid_type":
      if (iss.expected === "number" || iss.expected === "int") return "数値を入力してください";
      break;
    case "too_small":
      if (iss.origin === "number" || iss.origin === "int") return `${iss.minimum}以上の値を入力してください`;
      if (iss.origin === "string") return Number(iss.minimum) <= 1 ? "入力してください" : `${iss.minimum}文字以上で入力してください`;
      if (iss.origin === "array") return `${iss.minimum}件以上入力してください`;
      break;
    case "too_big":
      if (iss.origin === "number" || iss.origin === "int") return `${iss.maximum}以下の値を入力してください`;
      if (iss.origin === "string") return `${iss.maximum}文字以内で入力してください`;
      if (iss.origin === "array") return `${iss.maximum}件以内で入力してください`;
      break;
    case "invalid_format":
      if (iss.format === "email") return "メールアドレスの形式が正しくありません";
      if (iss.format === "url") return "URLの形式が正しくありません";
      break;
  }
  return ja.localeError(iss);
};
