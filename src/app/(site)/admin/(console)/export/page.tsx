import type { Metadata } from "next";
import { Download, FileSpreadsheet } from "lucide-react";
import { PageTitle } from "@/components/common/page";
import { Button } from "@/components/ui/button";
import { requirePageStaff } from "@/server/auth/session";

export const metadata: Metadata = { title: "データ出力" };

const DATASETS = [
  { kind: "transactions", title: "取引（決済）", description: "決済ID・領収番号・出品者・課金分数・確定額・返金額・運営手数料など。会計処理に使用します。" },
  { kind: "earnings", title: "出品者報酬", description: "報酬ごとの売上・運営手数料・決済手数料負担・出品者報酬・保留期限・支払日時。" },
  { kind: "payouts", title: "出金", description: "出品者への出金額・状態・着金予定日・Payout ID。" },
  { kind: "users", title: "ユーザー", description: "ユーザーID・ニックネーム・状態・権限・登録日時（メールアドレスは含みません）。" },
] as const;

export default async function AdminExportPage() {
  await requirePageStaff("/admin/export", { adminOnly: true });
  return (
    <>
      <PageTitle
        title="データ出力"
        description="CSV（UTF-8・BOM付き、Excelでそのまま開けます）でダウンロードします。日時はUTCです。出力操作は監査ログに記録されます。"
      />
      <div className="grid gap-3 sm:grid-cols-2">
        {DATASETS.map((d) => (
          <div key={d.kind} className="flex flex-col rounded-2xl border border-border/80 bg-white p-5 shadow-card">
            <div className="flex items-center gap-3">
              <span className="grid size-10 place-items-center rounded-xl bg-brand-soft text-primary">
                <FileSpreadsheet className="size-5" aria-hidden />
              </span>
              <h2 className="font-heading font-bold">{d.title}</h2>
            </div>
            <p className="mt-2 flex-1 text-sm text-muted-foreground">{d.description}</p>
            <Button asChild variant="outline" className="mt-4 self-start">
              <a href={`/api/admin/export?kind=${d.kind}`} download>
                <Download aria-hidden />
                CSVをダウンロード
              </a>
            </Button>
          </div>
        ))}
      </div>
      <p className="mt-4 text-xs text-muted-foreground">個人情報を含むファイルの取り扱いには十分注意し、不要になったら削除してください。</p>
    </>
  );
}
