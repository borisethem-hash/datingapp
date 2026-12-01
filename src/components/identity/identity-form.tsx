"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Camera, CircleCheck, Loader2, Send, TriangleAlert } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field, FormError, describedBy } from "@/components/forms/field";
import { errorMessage } from "@/lib/api-client";
import { ACCEPTED_IMAGE_TYPES, prepareImage, uploadForm } from "@/lib/client-image";
import { DOCUMENT_TYPES, DOCUMENT_TYPE_KEYS, backSideRequired, isRealDate, type DocumentType } from "@/domain/identity";
import { cn } from "@/lib/utils";

type Side = "front" | "back" | "selfie";
interface Picked {
  blob: Blob;
  previewUrl: string;
}

const SIDE_LABEL: Record<Side, string> = { front: "書類の表面", back: "書類の裏面", selfie: "書類を持った本人の顔写真" };
const SIDE_HINT: Record<Side, string> = {
  front: "四隅がすべて入るように、文字がはっきり読める明るさで撮影してください",
  back: "住所変更などの記載がない場合も提出してください",
  selfie: "顔と書類（顔写真のある面）が一緒に写るように撮影してください",
};

function ImagePicker({ side, value, error, disabled, onPick }: { side: Side; value: Picked | undefined; error?: string; disabled: boolean; onPick: (f: File) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const id = `identity-${side}`;
  return (
    <div className="grid gap-1.5">
      <p className="text-sm font-bold" id={`${id}-label`}>
        {SIDE_LABEL[side]}
        <span className="ml-1.5 text-xs font-normal text-destructive">必須</span>
      </p>
      <button
        type="button"
        disabled={disabled}
        onClick={() => input.current?.click()}
        aria-labelledby={`${id}-label`}
        aria-describedby={`${id}-hint`}
        className={cn(
          "relative grid aspect-[8/5] w-full place-items-center overflow-hidden rounded-2xl border-2 border-dashed bg-secondary/50 text-muted-foreground transition hover:border-primary hover:text-primary disabled:opacity-60",
          value ? "border-solid border-success/40" : "border-border",
          error && "border-destructive",
        )}
      >
        {value ? (
          <>
            {/* eslint-disable-next-line @next/next/no-img-element -- local object URL preview */}
            <img src={value.previewUrl} alt={`${SIDE_LABEL[side]}のプレビュー`} className="size-full object-contain" />
            <span className="absolute right-2 bottom-2 inline-flex items-center gap-1 rounded-full bg-white/95 px-2 py-1 text-xs font-bold text-foreground shadow-sm">
              <CircleCheck className="size-3.5 text-success" aria-hidden />
              選び直す
            </span>
          </>
        ) : (
          <span className="grid justify-items-center gap-1 p-4 text-center text-sm">
            <Camera className="size-7" aria-hidden />
            写真を撮る・選ぶ
          </span>
        )}
      </button>
      <p id={`${id}-hint`} className={cn("text-xs", error ? "text-destructive" : "text-muted-foreground")} role={error ? "alert" : undefined}>
        {error ?? SIDE_HINT[side]}
      </p>
      <input
        ref={input}
        id={id}
        type="file"
        accept={ACCEPTED_IMAGE_TYPES}
        className="sr-only"
        tabIndex={-1}
        aria-hidden
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (f) onPick(f);
        }}
      />
    </div>
  );
}

/** Identity document submission. Images are shrunk in the browser; the server validates and strips metadata again. */
export function IdentityForm({ defaultDateOfBirth, retentionDays }: { defaultDateOfBirth: string | null; retentionDays: number }) {
  const router = useRouter();
  const [type, setType] = useState<DocumentType>("drivers_license");
  const [name, setName] = useState("");
  const [dob, setDob] = useState(defaultDateOfBirth ?? "");
  const [agree, setAgree] = useState(false);
  const [images, setImages] = useState<Partial<Record<Side, Picked>>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [message, setMessage] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [, startRefresh] = useTransition();
  const urls = useRef<Set<string>>(new Set());

  useEffect(() => {
    const set = urls.current;
    return () => set.forEach((u) => URL.revokeObjectURL(u));
  }, []);

  const sides: Side[] = backSideRequired(type) ? ["front", "back", "selfie"] : ["front", "selfie"];

  async function pick(side: Side, file: File) {
    setErrors((e) => ({ ...e, [side]: "" }));
    try {
      const prepared = await prepareImage(file, { maxSize: 2000 });
      urls.current.add(prepared.previewUrl);
      setImages((m) => ({ ...m, [side]: prepared }));
    } catch (e) {
      setErrors((m) => ({ ...m, [side]: errorMessage(e) }));
    }
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const errs: Record<string, string> = {};
    if (!name.trim()) errs.legalName = "書類に記載された氏名を入力してください";
    if (!isRealDate(dob)) errs.dateOfBirth = "生年月日を入力してください";
    for (const s of sides) if (!images[s]) errs[s] = "画像を選択してください";
    if (!agree) errs.agree = "取り扱いへの同意が必要です";
    setErrors(errs);
    if (Object.keys(errs).length) {
      setMessage("入力内容を確認してください");
      return;
    }
    setMessage(undefined);
    setBusy(true);
    try {
      const form = new FormData();
      form.append("documentType", type);
      form.append("legalName", name.trim());
      form.append("dateOfBirth", dob);
      for (const s of sides) form.append(s, images[s]!.blob, `${s}.jpg`);
      await uploadForm("/api/identity", form);
      toast.success("本人確認書類を提出しました");
      startRefresh(() => router.refresh());
    } catch (err) {
      setMessage(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="grid gap-5" noValidate>
      <FormError message={message} />
      <fieldset className="grid gap-2">
        <legend className="mb-1 text-sm font-bold">本人確認書類の種類</legend>
        <div className="grid gap-2 sm:grid-cols-2">
          {DOCUMENT_TYPE_KEYS.map((k) => (
            <label key={k} className="flex cursor-pointer items-center gap-2 rounded-xl border border-border p-3 text-sm has-checked:border-primary has-checked:bg-accent">
              <input type="radio" name="documentType" value={k} checked={type === k} onChange={() => setType(k)} className="accent-[var(--primary)]" />
              {DOCUMENT_TYPES[k].label}
            </label>
          ))}
        </div>
        {type === "my_number_card" && (
          <p className="flex items-start gap-2 rounded-xl bg-warning-soft p-3 text-xs text-warning">
            <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
            マイナンバー（個人番号）が記載された裏面は絶対に提出しないでください。表面のみ受け付けます。
          </p>
        )}
      </fieldset>

      <div className="grid gap-4 sm:grid-cols-2">
        <Field id="legalName" label="氏名（書類の記載どおり）" required hint="公開されません" error={errors.legalName || undefined}>
          <Input id="legalName" value={name} onChange={(e) => setName(e.target.value)} maxLength={60} autoComplete="name" aria-invalid={!!errors.legalName} aria-describedby={describedBy("legalName", errors.legalName, true)} />
        </Field>
        <Field id="dateOfBirth" label="生年月日" required hint="公開されません" error={errors.dateOfBirth || undefined}>
          <Input id="dateOfBirth" type="date" value={dob} onChange={(e) => setDob(e.target.value)} min="1900-01-01" autoComplete="bday" aria-invalid={!!errors.dateOfBirth} aria-describedby={describedBy("dateOfBirth", errors.dateOfBirth, true)} />
        </Field>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        {sides.map((s) => (
          <ImagePicker key={s} side={s} value={images[s]} error={errors[s] || undefined} disabled={busy} onPick={(f) => void pick(s, f)} />
        ))}
      </div>

      <label className="flex items-start gap-2 text-sm">
        <input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} className="mt-1 size-4 accent-[var(--primary)]" aria-invalid={!!errors.agree} />
        <span>
          提出した画像が本人確認のために運営スタッフに確認されることに同意します。画像は非公開で保管され、審査の完了後
          {retentionDays > 0 ? `${retentionDays}日以内に` : "速やかに"}削除されます。
          {errors.agree && <span className="block text-xs text-destructive">{errors.agree}</span>}
        </span>
      </label>

      <Button type="submit" size="lg" className="rounded-full" disabled={busy}>
        {busy ? <Loader2 className="animate-spin" aria-hidden /> : <Send aria-hidden />}
        {busy ? "送信しています…" : "本人確認書類を提出する"}
      </Button>
    </form>
  );
}
