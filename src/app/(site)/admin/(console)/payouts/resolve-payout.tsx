"use client";

import { Button } from "@/components/ui/button";
import { ConfirmAction } from "@/components/admin/dialogs";
import { resolvePayoutAction } from "./actions";

/** For payouts whose outcome is unknown: the operator checks the Stripe dashboard and records the result. */
export function ResolvePayoutButtons({ payoutId, label }: { payoutId: string; label: string }) {
  return (
    <div className="flex flex-wrap gap-1.5 font-sans">
      <ConfirmAction
        trigger={<Button size="sm">送金済み</Button>}
        title="送金済みとして確定しますか？"
        description={`${label}。Stripe の管理画面で、この出金が実行されていることを確認してください。`}
        confirmLabel="送金済みにする"
        success="送金済みとして確定しました"
        action={() => resolvePayoutAction({ payoutId, status: "paid" })}
      />
      <ConfirmAction
        trigger={
          <Button size="sm" variant="outline">
            未送金
          </Button>
        }
        title="未送金として確定しますか？"
        description={`${label}。報酬は「出金可能」に戻り、次回の出金処理で再度送金されます。Stripe の管理画面で、出金が存在しないことを必ず確認してください。`}
        confirmLabel="未送金にする"
        destructive
        success="未送金として確定しました"
        action={() => resolvePayoutAction({ payoutId, status: "failed" })}
      />
    </div>
  );
}
