import type { Metadata } from "next";
import Link from "next/link";
import { Clauses, DocNote, DocPage, type DocSection } from "@/components/info/doc-layout";
import { getSettings } from "@/server/services/settings";
import { yen } from "@/lib/format";

export const metadata: Metadata = { title: "キャンセル・返金ポリシー", description: "通話料金の課金ルール、予約のキャンセル、返金の対象と手続きについてご説明します。" };

export default async function RefundPolicyPage() {
  const s = await getSettings();
  const price = s.defaultPricePerMinute;
  const maxExample = Math.min(20, s.maxCallMinutes);
  const billedExample = Math.min(11, maxExample);

  const sections: DocSection[] = [
    {
      id: "billing",
      title: "1. 通話料金のしくみ",
      content: (
        <>
          <Clauses>
            <li>
              <strong>課金は双方がつながってから。</strong>
              通話料金は、購入者と出品者の双方が通話に接続し、マイクが有効になっている時間だけを計測して算定します。呼び出し中や、どちらかが接続していない時間は課金されません。
            </li>
            <li>
              <strong>1分単位・開始した分を切り上げ。</strong>
              計測した通話時間の1分未満は切り上げ、開始した1分ごとに出品者の1分あたりの料金を請求します（例：10分25秒の通話は11分ぶん）。
            </li>
            <li>
              <strong>選んだ最大通話時間が上限。</strong>
              通話の申込み時に選んだ最大通話時間（最長{s.maxCallMinutes}分）に達すると、通話は自動的に終了します。請求額がこの上限を超えることはありません。終了の少し前には画面でお知らせします。
            </li>
            <li>
              <strong>未使用分は請求されません。</strong>
              申込み時には「1分あたりの料金 × 最大通話時間」の金額でカードの支払承認（与信）を行いますが、確定して請求するのは実際に通話した分だけです。残りの承認は通話終了後に解放されます。
            </li>
          </Clauses>
          <DocNote>
            例：{yen(price)}/分の出品者に最大{maxExample}分で申し込み、10分25秒通話した場合
            <br />
            支払承認 {yen(price * maxExample)} → 実際の請求 <strong>{yen(price * billedExample)}</strong>（{billedExample}分ぶん）、残り {yen(price * (maxExample - billedExample))} の承認は解放されます。
          </DocNote>
        </>
      ),
    },
    {
      id: "no-charge",
      title: "2. 料金が発生しない場合",
      content: (
        <>
          <p>次の場合、通話料金は請求されず、支払承認はすべて解放されます。</p>
          <ul>
            <li>出品者が{s.ringTimeoutSeconds}秒以内に応答しなかった場合、又は応答を辞退した場合</li>
            <li>応答後、双方の接続が確立する前に通話が終了した場合（接続できなかった場合を含みます）</li>
            <li>呼び出し中に購入者がキャンセルした場合</li>
            <li>支払承認が完了しなかった場合</li>
          </ul>
          <p>なお、支払承認の解放がカードのご利用明細に反映されるまでの期間は、カード会社によって異なります。一時的に「利用保留」等と表示される場合がありますが、確定した金額以外が請求されることはありません。</p>
        </>
      ),
    },
    {
      id: "disconnect",
      title: "3. 通話中に接続が切れた場合",
      content: (
        <Clauses>
          <li>通信状況などにより接続が切れた場合、切断している間は課金が止まります。</li>
          <li>切断から{s.reconnectGraceSeconds}秒以内に再接続されると、同じ通話として続けられます。再接続されなかった場合は、その時点で通話が終了し、それまでの通話時間分のみが請求されます。</li>
        </Clauses>
      ),
    },
    {
      id: "reservation",
      title: "4. 予約のキャンセル",
      content: (
        <>
          <Clauses>
            <li>予約の時点では料金は発生しません。通話料金は、予約時間に通話を開始するときに支払承認を行い、実際の通話分のみを請求します。</li>
            <li>
              <strong>承認待ちの予約</strong>は、いつでも無料でキャンセルできます。
            </li>
            <li>
              <strong>確定した予約</strong>は、予約開始時刻の<strong>{s.reservationFreeCancelHours}時間前まで</strong>であれば、無料でキャンセルできます。
              {s.reservationFreeCancelHours}時間前を過ぎてからのキャンセルも可能で、キャンセル料はかかりませんが、「直前キャンセル」として記録されます。直前キャンセルが続く場合、予約機能のご利用を制限することがあります。
            </li>
            <li>
              予約開始時刻の{s.reservationJoinWindowMinutes}分前から予約の終了時刻まで、通話を開始できます。キャンセルの手続きをせず、予約時間内に購入者が通話を申し込まなかった場合は「無断キャンセル」として記録されます。無断キャンセルが{s.noShowLimit}回に達すると、新しい予約ができなくなります。
            </li>
            <li>出品者が予約をキャンセルした場合、又は予約時間に出品者が応答しなかった場合、購入者に料金は発生せず、無断キャンセルの記録も行われません。</li>
          </Clauses>
          <p>
            予約のキャンセルは<Link href="/mypage/reservations">マイページの「通話予約」</Link>から行えます。
          </p>
        </>
      ),
    },
    {
      id: "eligible",
      title: "5. 返金の対象となる場合",
      content: (
        <>
          <p>通話開始後の通話料金は原則として返金いたしませんが、次の場合は、運営者が内容を確認のうえ、全額又は一部を返金します。</p>
          <ul>
            <li>システムの障害により、実際の通話時間を超えて請求された場合</li>
            <li>同じ通話について二重に請求された場合</li>
            <li>出品者が禁止事項に違反する行為（性的な発言、連絡先交換の勧誘等）を行い、通報により事実が確認された場合</li>
            <li>その他、運営者が返金を相当と判断した場合</li>
          </ul>
        </>
      ),
    },
    {
      id: "not-eligible",
      title: "6. 返金の対象とならない場合",
      content: (
        <ul>
          <li>通話の内容が期待と異なった、相性が合わなかったなど、主観的なご不満による場合</li>
          <li>購入者のご都合により途中で通話を終了した場合（終了までの通話時間分は請求されます）</li>
          <li>購入者の禁止事項違反により、通話が終了・制限された場合</li>
        </ul>
      ),
    },
    {
      id: "how",
      title: "7. 返金の申請方法",
      content: (
        <Clauses>
          <li>
            <Link href="/contact?category=payment">お問い合わせフォーム</Link>
            から、カテゴリ「お支払い・返金」を選んでご連絡ください。原則として、通話日から14日以内にお申し出ください。
          </li>
          <li>
            <Link href="/mypage/payments">マイページの「お支払い・領収書」</Link>
            に表示される領収番号（TR-から始まる番号）と、お困りの内容をお書き添えいただくとスムーズです。
          </li>
          <li>運営者は、通話の接続記録や通報の内容を確認したうえで、返金の可否をご連絡します。</li>
        </Clauses>
      ),
    },
    {
      id: "method",
      title: "8. 返金の方法と時期",
      content: (
        <Clauses>
          <li>返金は、お支払いに利用したクレジットカードへの返金（売上の取消）により行います。現金や他の方法での返金は行っておりません。</li>
          <li>返金がカードのご利用明細に反映される時期は、カード会社の締め日等により異なり、翌月以降になる場合があります。</li>
          <li>返金の処理が完了すると、マイページの「お支払い・領収書」に「返金済み」又は「一部返金」と表示されます。</li>
        </Clauses>
      ),
    },
  ];

  return (
    <DocPage
      title="キャンセル・返金ポリシー"
      currentHref="/refund-policy"
      version={s.termsVersion}
      lead={<p>通話料金がいつ・どのように発生するか、予約をキャンセルしたときの扱い、返金の対象と手続きについてご説明します。</p>}
      sections={sections}
    />
  );
}
