import { beforeAll, describe, expect, it } from "vitest";
import sharp from "sharp";
import { getDb, one } from "@/server/db";
import { createReservation } from "@/server/services/reservations";
import {
  eraseIdentity,
  getIdentityDetail,
  getIdentityState,
  listIdentityQueue,
  purgeExpiredIdentityImages,
  readIdentityImage,
  reviewIdentity,
  revokeIdentity,
  submitIdentity,
  type SubmitIdentityInput,
} from "@/server/services/identity";
import { applyAsCreator, getVerificationState, refreshAllVerifications, startOnboarding, demoCompleteOnboarding } from "@/server/services/verification";
import { setPresence } from "@/server/services/presence";
import { requestCall } from "@/server/services/calls";
import { invalidateSettingsCache, updateSettings } from "@/server/services/settings";
import { loadSessionUser, type SessionUser } from "@/server/auth/session";
import { DEMO_ACCOUNTS } from "@/server/demo/seed";
import { demoCreator, otherCustomer, setHumanOnline, userByEmail } from "./helpers";

let front: Blob;
let selfie: Blob;

async function photo(color: string, withGps = false): Promise<Blob> {
  let img = sharp({ create: { width: 800, height: 500, channels: 3, background: color } }).jpeg();
  if (withGps) img = img.withExif({ IFD0: { Copyright: "secret-owner" }, IFD3: { GPSLatitudeRef: "N", GPSLatitude: "35/1 40/1 0/1" } });
  return new Blob([new Uint8Array(await img.toBuffer())], { type: "image/jpeg" });
}

const input = (over: Partial<SubmitIdentityInput> = {}): SubmitIdentityInput => ({
  documentType: "passport",
  legalName: "山田 太郎",
  dateOfBirth: "1990-05-05",
  front,
  back: null,
  selfie,
  ...over,
});

async function reload(u: SessionUser): Promise<SessionUser> {
  return { ...(await loadSessionUser(u.id))!, aal: null, mfaEnrolled: false };
}

let admin: SessionUser;
let moderator: SessionUser;

beforeAll(async () => {
  await getDb();
  front = await photo("#aabbcc", true);
  selfie = await photo("#ccbbaa");
  admin = await userByEmail(DEMO_ACCOUNTS.admin);
  moderator = await userByEmail(DEMO_ACCOUNTS.moderator);
});

describe("本人確認書類の提出", () => {
  it("未成年・不正な日付・画像不足・マイナンバー裏面を受け付けない", async () => {
    const u = await otherCustomer(1);
    await expect(submitIdentity(u, input({ dateOfBirth: "2015-01-01" }))).rejects.toMatchObject({ status: 403 });
    await expect(submitIdentity(u, input({ dateOfBirth: "1990-02-31" }))).rejects.toMatchObject({ status: 422 });
    await expect(submitIdentity(u, input({ documentType: "drivers_license" }))).rejects.toMatchObject({ status: 422 });
    await expect(submitIdentity(u, input({ documentType: "my_number_card", back: front }))).rejects.toMatchObject({ status: 422 });
    const tiny = new Blob([new Uint8Array(await sharp({ create: { width: 50, height: 50, channels: 3, background: "#000" } }).png().toBuffer())], { type: "image/png" });
    await expect(submitIdentity(u, input({ front: tiny }))).rejects.toMatchObject({ status: 422 });
    await expect(submitIdentity(u, input({ front: new Blob(["<svg/>"], { type: "image/svg+xml" }) }))).rejects.toMatchObject({ status: 422 });
    // nothing of the refused submissions is left behind
    const left = await one<{ n: number }>(await getDb(), "select count(*)::int as n from public.demo_private_media");
    expect(left.n).toBe(0);
    expect((await getIdentityState(u.id)).state).toBe("none");
  });

  it("提出すると審査待ちになり、運営に通知され、位置情報などは削除される", async () => {
    const u = await otherCustomer(1);
    const id = await submitIdentity(u, input());
    expect((await getIdentityState(u.id)).state).toBe("submitted");
    await expect(submitIdentity(u, input())).rejects.toMatchObject({ status: 409 });
    for (const staff of [admin, moderator]) {
      const n = await one<{ n: number }>(await getDb(), "select count(*)::int as n from public.notifications where user_id = $1 and type = 'staff_alert' and link = '/admin/identity'", [staff.id]);
      expect(n.n).toBe(1);
    }
    const img = await readIdentityImage(moderator.id, id, "front");
    const meta = await sharp(Buffer.from(img.data)).metadata();
    expect(meta.format).toBe("webp");
    expect(meta.exif).toBeUndefined();
    const log = await one<{ n: number }>(await getDb(), "select count(*)::int as n from public.audit_logs where action = 'identity.view' and target_id = $1 and actor_id = $2", [id, moderator.id]);
    expect(log.n).toBe(1);
    await expect(readIdentityImage(moderator.id, id, "back")).rejects.toMatchObject({ status: 404 });
  });

  it("ブラウザから直接データを読むことはできない（RLS）", async () => {
    const u = await otherCustomer(1);
    const db = await getDb();
    for (const role of ["anon", "authenticated"]) {
      await expect(
        db.tx(async (q) => {
          await q.query(`set local role ${role}`);
          await q.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub: u.id, role })]);
          return q.query("select * from public.identity_verifications");
        }),
      ).rejects.toThrow(/permission denied/);
    }
  });
});

describe("審査", () => {
  it("否認には理由が必要で、会員は再提出できる", async () => {
    const u = await otherCustomer(1);
    const [row] = (await listIdentityQueue("submitted")).filter((r) => r.user_id === u.id);
    await expect(reviewIdentity(moderator.id, row!.id, { decision: "rejected", reason: " " })).rejects.toMatchObject({ status: 422 });
    await reviewIdentity(moderator.id, row!.id, { decision: "rejected", reason: "文字が読み取れません" });
    expect(await getIdentityState(u.id)).toMatchObject({ state: "rejected", rejectionReason: "文字が読み取れません" });
    await expect(reviewIdentity(moderator.id, row!.id, { decision: "approved" })).rejects.toMatchObject({ status: 409 });
    await submitIdentity(u, input());
    expect((await getIdentityState(u.id)).state).toBe("submitted");
  });

  it("承認すると書類の生年月日が登録され、本人確認済みになる。18歳未満は承認できない", async () => {
    const u = await otherCustomer(1);
    const [row] = (await listIdentityQueue("submitted")).filter((r) => r.user_id === u.id);
    await expect(reviewIdentity(moderator.id, row!.id, { decision: "approved", dateOfBirth: "2015-01-01" })).rejects.toMatchObject({ status: 422 });
    await reviewIdentity(moderator.id, row!.id, { decision: "approved", dateOfBirth: "1990-05-06" });
    expect((await getIdentityState(u.id)).state).toBe("approved");
    expect((await reload(u)).identityVerified).toBe(true);
    const p = await one<{ dob: string }>(await getDb(), "select date_of_birth as dob from public.profiles where id = $1", [u.id]);
    expect(p.dob).toBe("1990-05-06");
    await expect(submitIdentity(u, input())).rejects.toMatchObject({ status: 409 });
  });

  it("自分自身の申請は審査できない", async () => {
    const id = await submitIdentity(moderator, input({ legalName: "運営 花子" }));
    await expect(reviewIdentity(moderator.id, id, { decision: "approved" })).rejects.toMatchObject({ status: 403 });
    await reviewIdentity(admin.id, id, { decision: "approved" });
  });

  it("同じ氏名・生年月日の別アカウントを審査画面で警告する", async () => {
    const u = await otherCustomer(2);
    const id = await submitIdentity(u, input({ legalName: "山田　太郎", dateOfBirth: "1990-05-06" }));
    const detail = await getIdentityDetail(id);
    expect(detail!.duplicates.map((d) => d.user_id)).toEqual([(await otherCustomer(1)).id]);
    expect(detail!.sides).toEqual(["front", "selfie"]);
    expect(Object.keys(detail!)).not.toContain("front_path");
    await reviewIdentity(admin.id, id, { decision: "rejected", reason: "重複登録" });
  });

  it("取り消すと本人確認済みではなくなる", async () => {
    const u = await otherCustomer(1);
    await revokeIdentity(admin.id, u.id, "書類の不正利用の疑い");
    expect((await getIdentityState(u.id)).state).toBe("rejected");
    expect((await reload(u)).identityVerified).toBe(false);
    await expect(revokeIdentity(admin.id, u.id, "再度")).rejects.toMatchObject({ status: 409 });
  });
});

describe("出品者の受付開始までの流れ", () => {
  it("書類の承認と受取口座の登録が別々に反映され、取り消すと受付できなくなる", async () => {
    await updateSettings(admin.id, { publicCreatorSignup: true });
    const u = await otherCustomer(3);
    const creatorId = await applyAsCreator(u, { displayName: "新人さん", slug: "newbie-1", dateOfBirth: "1992-01-01", agreeCreatorTerms: true }, {});
    const me = { ...(await reload(u)), creatorId } as SessionUser & { creatorId: string };
    expect(await getVerificationState(creatorId)).toMatchObject({ status: "unverified", age_verified: false });

    const id = await submitIdentity(me, input({ legalName: "新人 一子", dateOfBirth: "1992-01-01" }));
    expect(await getVerificationState(creatorId)).toMatchObject({ status: "pending" });
    await reviewIdentity(admin.id, id, { decision: "approved" });
    expect(await getVerificationState(creatorId)).toMatchObject({ status: "verified", age_verified: true, charges_enabled: null });

    await startOnboarding(me);
    expect(await getVerificationState(creatorId)).toMatchObject({ status: "verified" });
    await demoCompleteOnboarding(creatorId);
    expect(await getVerificationState(creatorId)).toMatchObject({ status: "verified", charges_enabled: true });

    const db = await getDb();
    await expect(setPresence(creatorId, "online")).rejects.toMatchObject({ status: 403 }); // profile not approved yet
    await db.query("update public.creator_profiles set status = 'approved' where id = $1", [creatorId]);
    expect(await setPresence(creatorId, "online")).toBe("online");

    await revokeIdentity(admin.id, u.id, "確認のため");
    expect(await getVerificationState(creatorId)).toMatchObject({ status: "requires_action", age_verified: false });
    const st = await one<{ status: string }>(db, "select status from public.creator_status where creator_id = $1", [creatorId]);
    expect(st.status).toBe("offline");
    await expect(setPresence(creatorId, "online")).rejects.toMatchObject({ status: 403 });
  });

  it("確認方法を変更すると全出品者が再判定される", async () => {
    const db = await getDb();
    const mii = await demoCreator();
    await db.query("update public.connected_accounts set charges_enabled = false, payouts_enabled = false where creator_id = $1", [mii.creatorId]);
    await updateSettings(admin.id, { identityMethod: "both" });
    expect(await getVerificationState(mii.creatorId)).toMatchObject({ status: "pending" });
    await updateSettings(admin.id, { identityMethod: "document" });
    expect(await getVerificationState(mii.creatorId)).toMatchObject({ status: "verified" });
    await db.query("update public.connected_accounts set charges_enabled = true, payouts_enabled = true where creator_id = $1", [mii.creatorId]);
    expect(await refreshAllVerifications()).toBeGreaterThan(10);
  });

  it("すでに本人確認済みの会員が出品者になると、再提出なしで確認済みになる", async () => {
    const u = await otherCustomer(4);
    const id = await submitIdentity(u, input({ legalName: "先行 確認", dateOfBirth: "1988-08-08" }));
    await reviewIdentity(admin.id, id, { decision: "approved" });
    const creatorId = await applyAsCreator(u, { displayName: "先行さん", slug: "senkou-1", dateOfBirth: "2000-01-01", agreeCreatorTerms: true }, {});
    expect(await getVerificationState(creatorId)).toMatchObject({ status: "verified", age_verified: true });
    // a self-declared birthday never overwrites the verified one
    const p = await one<{ dob: string }>(await getDb(), "select date_of_birth as dob from public.profiles where id = $1", [u.id]);
    expect(p.dob).toBe("1988-08-08");
  });
});

describe("購入者の本人確認（任意設定）", () => {
  it("設定をオンにすると、未確認の会員は通話・予約を申し込めない", async () => {
    const mii = await demoCreator();
    const u = await otherCustomer(5);
    await setHumanOnline(mii.creatorId);
    await updateSettings(admin.id, { requireCustomerIdentity: true });
    await expect(requestCall(u, { creatorId: mii.creatorId, maxMinutes: 10 })).rejects.toMatchObject({ status: 403, message: expect.stringContaining("本人確認") });
    await expect(createReservation(u, { creatorId: mii.creatorId, startAt: new Date(Date.now() + 86400000).toISOString(), durationMinutes: 30 })).rejects.toMatchObject({ status: 403 });
    const id = await submitIdentity(u, input({ legalName: "購入 花子", dateOfBirth: "1985-03-03" }));
    await reviewIdentity(admin.id, id, { decision: "approved" });
    const r = await requestCall(u, { creatorId: mii.creatorId, maxMinutes: 10 });
    expect(r.status).toBe("requested");
    await updateSettings(admin.id, { requireCustomerIdentity: false });
    invalidateSettingsCache();
  });
});

describe("画像の保存期間", () => {
  it("保存期間を過ぎた画像は削除され、審査結果は残る", async () => {
    const db = await getDb();
    expect(await purgeExpiredIdentityImages()).toBe(0);
    await db.query("update public.identity_verifications set reviewed_at = now() - interval '8 days' where reviewed_at is not null");
    expect(await purgeExpiredIdentityImages()).toBeGreaterThan(0);
    const left = await one<{ n: number }>(db, "select count(*)::int as n from public.identity_verifications where images_purged_at is null and status <> 'submitted'");
    expect(left.n).toBe(0);
    const media = await one<{ n: number }>(db, "select count(*)::int as n from public.demo_private_media");
    expect(media.n).toBe(0);
    expect((await getIdentityState((await otherCustomer(5)).id)).state).toBe("approved");
  });

  it("退会すると審査中でも画像と個人情報が直ちに削除される", async () => {
    const u = await otherCustomer(6);
    const id = await submitIdentity(u, input({ legalName: "退会 予定" }));
    await eraseIdentity(u.id);
    const row = await one<{ status: string; legal_name: string | null; date_of_birth: string | null; front_path: string | null }>(
      await getDb(),
      "select status, legal_name, date_of_birth, front_path from public.identity_verifications where id = $1",
      [id],
    );
    expect(row).toEqual({ status: "withdrawn", legal_name: null, date_of_birth: null, front_path: null });
    const media = await one<{ n: number }>(await getDb(), "select count(*)::int as n from public.demo_private_media");
    expect(media.n).toBe(0);
  });
});
