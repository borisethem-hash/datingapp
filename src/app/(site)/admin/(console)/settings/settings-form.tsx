"use client";

import { useState } from "react";
import { Controller, useForm, type FieldPath } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { toast } from "sonner";
import { Loader2, Save, TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { NativeSelect } from "@/components/common/native-select";
import { Field, FormError } from "@/components/forms/field";
import { jaErrorMap } from "@/components/admin/zod-ja";
import { settingsSchema, type PlatformSettings } from "@/domain/settings";
import { cn } from "@/lib/utils";
import { updateSettingsAction } from "./actions";

type F = PlatformSettings;
type Path = FieldPath<F>;

const blankToNull = (v: unknown) => (typeof v === "string" && v.trim() === "" ? null : v);
const pct = (bps: unknown) => (typeof bps === "number" && Number.isFinite(bps) ? `= ${(bps / 100).toFixed(2)}%` : "");

function Section({ title, description, children }: { title: string; description?: string; children: React.ReactNode }) {
  return (
    <fieldset className="rounded-2xl border border-border/80 bg-white p-5 shadow-card">
      <legend className="sr-only">{title}</legend>
      <h2 className="font-heading text-base font-bold" aria-hidden>
        {title}
      </h2>
      {description && <p className="mt-0.5 text-xs text-muted-foreground">{description}</p>}
      <div className="mt-4 grid gap-4 sm:grid-cols-2">{children}</div>
    </fieldset>
  );
}

function DurationsInput({ id, value, onChange, onBlur, invalid }: { id: string; value: number[]; onChange: (v: number[]) => void; onBlur: () => void; invalid: boolean }) {
  const [text, setText] = useState(value.join(", "));
  return (
    <Input
      id={id}
      value={text}
      inputMode="numeric"
      aria-invalid={invalid}
      onChange={(e) => {
        setText(e.target.value);
        const parts = e.target.value.split(/[,、\s]+/).filter(Boolean);
        onChange(parts.map((p) => Number(p)));
      }}
      onBlur={onBlur}
    />
  );
}

export function SettingsForm({ initial }: { initial: F }) {
  const [message, setMessage] = useState<string>();
  // Bumped on reset so uncontrolled-text helpers (durations) re-read the form value.
  const [generation, setGeneration] = useState(0);
  const form = useForm<F>({
    resolver: zodResolver(settingsSchema, { error: jaErrorMap }),
    defaultValues: initial,
    mode: "onBlur",
  });
  const { register, control, handleSubmit, formState, setError, reset, watch, getFieldState } = form;
  const err = (name: Path) => getFieldState(name, formState).error?.message;

  const onSubmit = handleSubmit(
    async (values) => {
      setMessage(undefined);
      const res = await updateSettingsAction(values);
      if (!res.ok) {
        setMessage(res.message);
        for (const [k, v] of Object.entries(res.fieldErrors ?? {})) setError(k as Path, { message: v });
        toast.error(res.message ?? "保存できませんでした");
        return;
      }
      if (res.data) reset(res.data);
      setGeneration((g) => g + 1);
      toast.success("設定を保存しました");
    },
    () => setMessage("入力内容に誤りがあります。赤字の項目を確認してください"),
  );

  // ---- field helpers (plain functions so inputs keep their identity between renders) ----
  const text = (name: Path, label: string, o: { hint?: React.ReactNode; nullable?: boolean; type?: string; maxLength?: number; placeholder?: string; required?: boolean; wide?: boolean } = {}) => (
    <Field id={name} label={label} hint={o.hint} error={err(name)} required={o.required} className={o.wide ? "sm:col-span-2" : undefined}>
      <Input
        id={name}
        type={o.type ?? "text"}
        maxLength={o.maxLength}
        placeholder={o.placeholder}
        aria-invalid={!!err(name)}
        {...register(name, o.nullable ? { setValueAs: blankToNull } : undefined)}
      />
    </Field>
  );

  const num = (name: Path, label: string, o: { hint?: React.ReactNode; suffix?: string; min?: number; max?: number; step?: number } = {}) => (
    <Field id={name} label={label} hint={o.hint} error={err(name)}>
      <div className="flex items-center gap-2">
        <Input
          id={name}
          type="number"
          inputMode="numeric"
          min={o.min}
          max={o.max}
          step={o.step ?? 1}
          className="w-36"
          aria-invalid={!!err(name)}
          {...register(name, { valueAsNumber: true })}
        />
        {o.suffix && <span className="text-sm text-muted-foreground">{o.suffix}</span>}
      </div>
    </Field>
  );

  const bps = (name: "feeRateBps" | "paymentFeeRateBps" | "taxRateBps", label: string, max: number, hint?: string) => (
    <Field
      id={name}
      label={label}
      error={err(name)}
      hint={
        <>
          {hint ? `${hint} ` : ""}1% = 100 で入力（{pct(watch(name))}）
        </>
      }
    >
      <div className="flex items-center gap-2">
        <Input id={name} type="number" inputMode="numeric" min={0} max={max} step={1} className="w-36" aria-invalid={!!err(name)} {...register(name, { valueAsNumber: true })} />
        <span className="text-sm text-muted-foreground">bps</span>
      </div>
    </Field>
  );

  const toggle = (name: "reservationRequiresApproval" | "publicCreatorSignup" | "requireCreatorReview" | "requireCustomerIdentity" | "maintenanceMode" | "paymentsEnabled", label: string, description: string) => (
    <Controller
      control={control}
      name={name}
      render={({ field }) => (
        <div className="flex items-start justify-between gap-4 rounded-xl border border-border/80 p-3 sm:col-span-2">
          <label htmlFor={name} className="min-w-0 cursor-pointer">
            <span className="block text-sm font-bold">{label}</span>
            <span className="block text-xs text-muted-foreground">{description}</span>
          </label>
          <Switch id={name} checked={field.value} onCheckedChange={field.onChange} onBlur={field.onBlur} className="mt-1" />
        </div>
      )}
    />
  );

  const color = (name: "brandColor" | "accentColor", label: string, hint: string) => (
    <Controller
      control={control}
      name={name}
      render={({ field }) => (
        <Field id={name} label={label} hint={hint} error={err(name)}>
          <div className="flex items-center gap-2">
            <input
              type="color"
              aria-label={`${label}をパレットから選択`}
              value={/^#[0-9a-fA-F]{6}$/.test(field.value) ? field.value : "#000000"}
              onChange={(e) => field.onChange(e.target.value.toUpperCase())}
              className="h-11 w-14 shrink-0 cursor-pointer rounded-lg border border-input bg-white p-1"
            />
            <Input
              id={name}
              value={field.value}
              onChange={(e) => field.onChange(e.target.value.trim())}
              onBlur={field.onBlur}
              maxLength={7}
              className="w-32 font-mono uppercase"
              aria-invalid={!!err(name)}
            />
          </div>
        </Field>
      )}
    />
  );

  const maintenance = watch("maintenanceMode");
  const payments = watch("paymentsEnabled");

  return (
    <form onSubmit={onSubmit} className="grid gap-6 pb-24" noValidate>
      {(maintenance || !payments) && (
        <p className="flex items-start gap-2 rounded-xl bg-warning-soft p-3 text-sm text-warning">
          <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
          {maintenance ? "メンテナンスモードが有効です。管理者以外はサービスを利用できません。" : "決済が無効になっています。新しい通話・予約の決済は受け付けられません。"}
        </p>
      )}

      <Section title="ブランド・基本情報" description="サービス名やブランドカラーは全ページに反映されます。">
        {text("serviceName", "サービス名", { maxLength: 30, required: true })}
        {text("tagline", "キャッチコピー", { maxLength: 60, required: true })}
        {text("logoUrl", "ロゴ画像のURL", { nullable: true, type: "url", placeholder: "https://…", hint: "空欄の場合は標準のロゴを表示します", wide: true })}
        {color("brandColor", "ブランドカラー", "ボタン・リンクなどのメインカラー")}
        {color("accentColor", "アクセントカラー", "強調表示やグラデーションに使用")}
        {text("contactEmail", "お問い合わせ先メールアドレス", { nullable: true, type: "email", maxLength: 254, wide: true })}
      </Section>

      <Section title="料金・手数料" description="変更は新しく開始される通話から適用されます（進行中・成立済みの通話には影響しません）。">
        {bps("feeRateBps", "運営手数料率", 5000, "出品者の売上から差し引く手数料。")}
        <Field id="feeRounding" label="手数料の端数処理" error={err("feeRounding")}>
          <NativeSelect id="feeRounding" {...register("feeRounding")}>
            <option value="floor">切り捨て</option>
            <option value="round">四捨五入</option>
            <option value="ceil">切り上げ</option>
          </NativeSelect>
        </Field>
        {bps("paymentFeeRateBps", "決済手数料率", 1000, "決済代行サービスの手数料。")}
        <Field id="paymentFeeBearer" label="決済手数料の負担者" error={err("paymentFeeBearer")}>
          <NativeSelect id="paymentFeeBearer" {...register("paymentFeeBearer")}>
            <option value="platform">運営が負担</option>
            <option value="creator">出品者が負担</option>
          </NativeSelect>
        </Field>
        {bps("taxRateBps", "消費税率", 3000)}
        {num("maxCallMinutes", "1回の通話の上限時間", { suffix: "分", min: 5, max: 180 })}
        {num("minPricePerMinute", "最低料金", { suffix: "円/分", min: 10, max: 100000 })}
        {num("maxPricePerMinute", "最高料金", { suffix: "円/分", min: 10, max: 100000 })}
        {num("defaultPricePerMinute", "標準料金", { suffix: "円/分", min: 10, max: 100000, hint: "新しく登録した出品者の初期料金" })}
        {num("priceStep", "料金の刻み", { suffix: "円", min: 1, max: 1000 })}
      </Section>

      <Section title="報酬・出金">
        {num("payoutHoldDays", "報酬の保留期間", { suffix: "日", min: 0, max: 90, hint: "返金・チャージバックに備えて報酬を保留する期間" })}
        {num("minPayoutAmount", "最低出金額", { suffix: "円", min: 1, max: 1000000 })}
      </Section>

      <Section title="通話のタイミング">
        {num("paymentWindowSeconds", "決済の受付時間", { suffix: "秒", min: 60, max: 1800 })}
        {num("ringTimeoutSeconds", "呼び出しのタイムアウト", { suffix: "秒", min: 15, max: 180 })}
        {num("connectTimeoutSeconds", "接続待ちのタイムアウト", { suffix: "秒", min: 30, max: 600 })}
        {num("reconnectGraceSeconds", "再接続の猶予", { suffix: "秒", min: 10, max: 600 })}
        {num("limitWarningSeconds", "終了前の通知", { suffix: "秒前", min: 30, max: 600, hint: "上限時間の何秒前に残り時間を知らせるか" })}
      </Section>

      <Section title="予約">
        {toggle("reservationRequiresApproval", "予約を出品者の承認制にする", "オフにすると、空き枠への予約は即時に確定します。")}
        {num("reservationMinLeadMinutes", "予約の締切", { suffix: "分前まで", min: 0, max: 10080, hint: "開始時刻の何分前まで予約を受け付けるか" })}
        {num("reservationMaxAdvanceDays", "予約できる期間", { suffix: "日先まで", min: 1, max: 180 })}
        {num("reservationFreeCancelHours", "無料キャンセルの期限", { suffix: "時間前まで", min: 0, max: 168 })}
        {num("reservationJoinWindowMinutes", "入室できる時間", { suffix: "分前から", min: 1, max: 60 })}
        {num("noShowGraceMinutes", "無断キャンセルの判定", { suffix: "分経過で", min: 1, max: 60, hint: "開始時刻を過ぎても入室がない場合に不在とみなすまでの時間" })}
        {num("noShowLimit", "無断キャンセルの上限", { suffix: "回", min: 1, max: 20, hint: "この回数に達すると予約が制限されます" })}
        <Controller
          control={control}
          name="reservationDurations"
          render={({ field, fieldState }) => (
            <Field
              id="reservationDurations"
              label="予約できる通話時間"
              hint="分単位をカンマ区切りで入力（例: 15, 30, 60）。最大8件"
              error={
                fieldState.error?.message ??
                (fieldState.error as { root?: { message?: string } } | undefined)?.root?.message ??
                (fieldState.error ? "5〜180分の整数で入力してください" : undefined)
              }
              className="sm:col-span-2"
            >
              <DurationsInput key={generation} id="reservationDurations" value={field.value} onChange={field.onChange} onBlur={field.onBlur} invalid={!!fieldState.error} />
            </Field>
          )}
        />
      </Section>

      <Section title="本人確認">
        <Field id="identityMethod" label="出品者の本人確認の方法" error={err("identityMethod")} hint="変更すると、すべての出品者の本人確認状態が再判定されます" className="sm:col-span-2">
          <NativeSelect id="identityMethod" {...register("identityMethod")}>
            <option value="document">本人確認書類を運営が審査する</option>
            <option value="stripe">Stripe の本人確認のみ</option>
            <option value="both">書類の審査と Stripe の両方</option>
          </NativeSelect>
        </Field>
        {toggle("requireCustomerIdentity", "購入者にも本人確認を求める", "オンの場合、本人確認が済んでいない会員は通話・予約の申し込みができません。")}
        {num("identityImageRetentionDays", "書類画像の保存期間", { suffix: "日", min: 0, max: 180, hint: "審査の完了後、この日数が過ぎると画像を自動的に削除します" })}
      </Section>

      <Section title="運用">
        {toggle("publicCreatorSignup", "出品者を一般募集する", "オフの場合は招待リンクからのみ出品者登録できます。")}
        {toggle("requireCreatorReview", "出品者プロフィールを事前審査する", "オンの場合、運営が承認するまでプロフィールは公開されません。")}
        {toggle("paymentsEnabled", "決済を有効にする", "オフにすると新しい通話・予約の決済を停止します（緊急停止用）。")}
        {toggle("maintenanceMode", "メンテナンスモード", "オンの間、管理者以外にはメンテナンス画面が表示されます。")}
        <Field id="maintenanceMessage" label="メンテナンス中のメッセージ" error={err("maintenanceMessage")} className="sm:col-span-2">
          <Textarea id="maintenanceMessage" maxLength={300} rows={2} aria-invalid={!!err("maintenanceMessage")} {...register("maintenanceMessage")} />
        </Field>
      </Section>

      <Section title="規約" description="規約を改定したらバージョンを更新してください。同意記録に保存されます。">
        {text("termsVersion", "利用規約のバージョン", { maxLength: 20, required: true })}
        {text("privacyVersion", "プライバシーポリシーのバージョン", { maxLength: 20, required: true })}
        <Field id="termsOverride" label="利用規約の本文（上書き）" hint="空欄の場合は標準の利用規約を表示します" error={err("termsOverride")} className="sm:col-span-2">
          <Textarea id="termsOverride" maxLength={50000} rows={8} className="font-mono text-xs" aria-invalid={!!err("termsOverride")} {...register("termsOverride")} />
        </Field>
      </Section>

      <Section title="特定商取引法に基づく表記" description="「特定商取引法に基づく表記」ページに表示されます。本番公開の前に必ず入力してください。">
        {text("legal.operatorName", "販売事業者名", { nullable: true, maxLength: 100 })}
        {text("legal.representative", "運営責任者", { nullable: true, maxLength: 100 })}
        {text("legal.address", "所在地", { nullable: true, maxLength: 200, wide: true })}
        {text("legal.phone", "電話番号", { nullable: true, type: "tel", maxLength: 30 })}
        {text("legal.email", "メールアドレス", { nullable: true, type: "email", maxLength: 120 })}
        {text("legal.businessHours", "営業時間", { nullable: true, maxLength: 100, wide: true })}
        {text("legal.invoiceNumber", "インボイス登録番号", {
          nullable: true,
          maxLength: 14,
          placeholder: "T1234567890123",
          hint: "適格請求書発行事業者の場合のみ。領収書に印字されます",
        })}
        <Field id="legal.additionalFees" label="商品代金以外の必要料金" error={err("legal.additionalFees")} className="sm:col-span-2">
          <Textarea id="legal.additionalFees" maxLength={300} rows={2} {...register("legal.additionalFees", { setValueAs: blankToNull })} />
        </Field>
        <Field id="legal.paymentTiming" label="代金の支払時期" error={err("legal.paymentTiming")} className="sm:col-span-2">
          <Textarea id="legal.paymentTiming" maxLength={300} rows={2} {...register("legal.paymentTiming", { setValueAs: blankToNull })} />
        </Field>
        <Field id="legal.serviceTiming" label="役務の提供時期" error={err("legal.serviceTiming")} className="sm:col-span-2">
          <Textarea id="legal.serviceTiming" maxLength={300} rows={2} {...register("legal.serviceTiming", { setValueAs: blankToNull })} />
        </Field>
      </Section>

      <div className="sticky bottom-[calc(var(--bottom-nav-height)+env(safe-area-inset-bottom)+0.5rem)] z-10 md:bottom-4">
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border/80 bg-white/95 p-3 shadow-lift backdrop-blur">
          <div className="min-w-0 flex-1">
            {message ? (
              <FormError message={message} />
            ) : (
              <p className={cn("text-sm", formState.isDirty ? "font-bold text-foreground" : "text-muted-foreground")}>
                {formState.isDirty ? "未保存の変更があります" : "変更はありません"}
              </p>
            )}
          </div>
          <div className="flex gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={!formState.isDirty || formState.isSubmitting}
              onClick={() => {
                reset();
                setGeneration((g) => g + 1);
                setMessage(undefined);
              }}
            >
              元に戻す
            </Button>
            <Button type="submit" disabled={formState.isSubmitting || !formState.isDirty}>
              {formState.isSubmitting ? <Loader2 className="animate-spin" aria-hidden /> : <Save aria-hidden />}
              変更を保存
            </Button>
          </div>
        </div>
      </div>
    </form>
  );
}
