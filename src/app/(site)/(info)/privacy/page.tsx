import type { Metadata } from "next";
import Link from "next/link";
import { Clauses, DocNote, DocPage, Items, type DocSection } from "@/components/info/doc-layout";
import { getSettings } from "@/server/services/settings";

export const metadata: Metadata = { title: "プライバシーポリシー", description: "個人情報の取得・利用・管理の方針について定めています。" };

const PROVIDERS = [
  { name: "Supabase, Inc.", purpose: "会員認証、データベース、画像（本人確認書類を含む）の保存", country: "米国（データの保存リージョンは運営者が選択）" },
  { name: "Stripe, Inc. 及びその関連会社", purpose: "クレジットカード決済、出品者の受取口座の確認、報酬の送金", country: "米国ほか" },
  { name: "LiveKit, Inc.", purpose: "ブラウザ音声通話の中継（音声は保存されません）", country: "米国ほか" },
  { name: "Resend, Inc.", purpose: "通知メール・認証メールの配信", country: "米国" },
  { name: "Functional Software, Inc.（Sentry）", purpose: "エラーの検知・監視", country: "米国" },
  { name: "ホスティング事業者", purpose: "ウェブサイトの配信・運用", country: "米国ほか" },
];

export default async function PrivacyPage() {
  const s = await getSettings();
  const operator = s.legal.operatorName ?? "本サービスの運営者";
  const contactEmail = s.legal.email ?? s.contactEmail;

  const sections: DocSection[] = [
    {
      id: "basic",
      title: "1. 基本方針",
      content: (
        <p>
          {operator}（以下「運営者」といいます）は、「{s.serviceName}」（以下「本サービス」といいます）における利用者の個人情報を、個人情報の保護に関する法律（以下「個人情報保護法」といいます）その他の関係法令及びガイドラインを遵守して、適切に取り扱います。本サービスは、通話の相手に電話番号やメールアドレスなどの連絡先が伝わらない設計を基本としています。
        </p>
      ),
    },
    {
      id: "collect",
      title: "2. 取得する情報",
      content: (
        <>
          <p>運営者は、本サービスの提供にあたり、次の情報を取得します。</p>
          <Items
            items={[
              <>
                <strong>登録情報：</strong>メールアドレス、パスワード（認証基盤において不可逆な形式で保存され、運営者は閲覧できません）、ニックネーム、生年月日、プロフィール画像、自己紹介文
              </>,
              <>
                <strong>出品者の情報：</strong>表示名、プロフィール文、掲載画像、受付時間、料金設定、報酬の受取口座に関する情報（決済代行事業者が管理します）、本人確認の結果
              </>,
              <>
                <strong>本人確認に関する情報：</strong>本人確認書類の種類と画像、書類を持った本人の顔写真、氏名、生年月日（出品者及び本人確認を申請した会員のみ。画像は非公開で保管し、審査の完了後
                {s.identityImageRetentionDays > 0 ? `${s.identityImageRetentionDays}日以内に` : "速やかに"}削除します）
              </>,
              <>
                <strong>決済に関する情報：</strong>決済の日時・金額・状態、領収番号。クレジットカード番号は決済代行事業者が直接取得・管理し、運営者のサーバーには保存されません（保存済みカードの表示のため、カードブランドと下4桁等を参照することがあります）
              </>,
              <>
                <strong>通話に関する情報：</strong>通話の申込み・応答・開始・終了の日時、接続・切断の記録、課金対象時間。通話の音声は録音・保存しません
              </>,
              <>
                <strong>利用者が投稿・送信する情報：</strong>レビュー、通報の内容（添付されたスクリーンショットを含みます）、予約時のメッセージ、お問い合わせの内容
              </>,
              <>
                <strong>端末・アクセスに関する情報：</strong>IPアドレス（不正対策のため、復元できない形に変換したうえで保存します）、ブラウザの種類、閲覧ページ、参照元、プッシュ通知の購読情報、Cookie等の識別子
              </>,
            ]}
          />
        </>
      ),
    },
    {
      id: "purpose",
      title: "3. 利用目的",
      content: (
        <>
          <p>運営者は、取得した情報を次の目的の範囲内で利用します。</p>
          <Items
            items={[
              "会員登録、本人認証、アカウントの管理のため",
              "音声通話の接続、通話時間の計測及び通話料金の算定のため",
              "通話料金の決済、領収書の発行、返金の処理のため",
              "出品者の審査、本人確認、年齢確認及び報酬の支払いのため",
              "予約の管理、着信・リマインダー等の通知の送信のため",
              "お問い合わせへの対応、本人確認のための連絡のため",
              "通報への対応、規約違反行為の調査・防止、不正利用の検知など安全な利用環境の維持のため",
              "本サービスの改善、新機能の開発、統計データの作成のため（個人を識別できない形に加工して利用します）",
              "規約の変更、重要なお知らせ等の通知のため",
              "法令に基づく対応のため",
            ]}
          />
        </>
      ),
    },
    {
      id: "call-content",
      title: "4. 通話内容の取扱い",
      content: (
        <Clauses>
          <li>通話の音声は、通話を中継するために音声通信事業者のシステム上でリアルタイムに処理され、暗号化された通信により送受信されます。運営者は通話の音声を録音・保存しておらず、音声の内容を確認することはできません。</li>
          <li>通報を受けた場合、運営者は、通報の内容、通話の日時・接続状況の記録、当事者のプロフィールやレビュー等をもとに調査を行います。</li>
        </Clauses>
      ),
    },
    {
      id: "disclosure",
      title: "5. 他の利用者への表示",
      content: (
        <Clauses>
          <li>通話の相手やほかの利用者に表示されるのは、ニックネーム、プロフィール画像、公開されたレビュー等の情報に限られます。メールアドレス、電話番号、生年月日、決済情報が相手に表示されることはありません。</li>
          <li>出品者の表示名、プロフィール、画像、料金、評価等は、本サービスの利用者以外の方も閲覧できる状態で公開されます。</li>
        </Clauses>
      ),
    },
    {
      id: "third-party",
      title: "6. 第三者提供",
      content: (
        <>
          <p>運営者は、次の場合を除き、あらかじめ本人の同意を得ることなく個人データを第三者に提供しません。</p>
          <Items
            items={[
              "法令に基づく場合",
              "人の生命、身体又は財産の保護のために必要があり、本人の同意を得ることが困難である場合",
              "公衆衛生の向上又は児童の健全な育成の推進のために特に必要があり、本人の同意を得ることが困難である場合",
              "国の機関若しくは地方公共団体又はその委託を受けた者が法令の定める事務を遂行することに協力する必要がある場合",
              "「7. 業務委託及び外部サービスの利用」に定める業務委託に伴って提供する場合",
            ]}
          />
        </>
      ),
    },
    {
      id: "outsourcing",
      title: "7. 業務委託及び外部サービスの利用",
      content: (
        <>
          <p>運営者は、利用目的の達成に必要な範囲で、個人データの取扱いを次の事業者に委託しています。委託先とは、個人データの適切な取扱いに関する契約を締結し、必要かつ適切な監督を行います。</p>
          <div className="mt-4 overflow-x-auto rounded-xl border border-border/80">
            <table className="w-full min-w-[32rem] text-left text-sm">
              <thead className="bg-secondary text-xs text-muted-foreground">
                <tr>
                  <th scope="col" className="px-3 py-2 font-bold">
                    委託先
                  </th>
                  <th scope="col" className="px-3 py-2 font-bold">
                    委託する業務
                  </th>
                  <th scope="col" className="px-3 py-2 font-bold">
                    所在国
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/70 bg-white">
                {PROVIDERS.map((p) => (
                  <tr key={p.name}>
                    <td className="px-3 py-2 font-medium">{p.name}</td>
                    <td className="px-3 py-2">{p.purpose}</td>
                    <td className="px-3 py-2">{p.country}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      ),
    },
    {
      id: "overseas",
      title: "8. 外国にある第三者への提供",
      content: (
        <Clauses>
          <li>「7. 業務委託及び外部サービスの利用」の委託先には、米国その他の外国に所在する事業者が含まれます。運営者は、これらの事業者が個人情報保護法第4章第2節の規定により個人情報取扱事業者が講ずべきこととされている措置に相当する措置を継続的に講ずるために必要な体制を整備していることを、契約等により確認しています。</li>
          <li>米国には、日本の個人情報保護法に相当する包括的な連邦法はありませんが、連邦取引委員会法に基づく規制や、カリフォルニア州消費者プライバシー法（CCPA）など州法による規制が存在します。</li>
          <li>本人は、運営者に対し、外国にある第三者が講ずる措置の概要等についての情報提供を求めることができます。</li>
        </Clauses>
      ),
    },
    {
      id: "security",
      title: "9. 安全管理措置",
      content: (
        <>
          <p>運営者は、個人データの漏えい、滅失又は毀損の防止のため、次の措置を講じています。</p>
          <ul>
            <li>通信の暗号化（HTTPS）、データベースにおける行単位のアクセス制御</li>
            <li>IPアドレスの不可逆変換による保存、パスワードの不可逆な形式での保存</li>
            <li>管理者アカウントへの多要素認証の義務付け、管理操作の監査ログの記録</li>
            <li>アクセス権限の最小化、取扱者の限定及び教育</li>
            <li>委託先の選定基準の設定と監督</li>
          </ul>
        </>
      ),
    },
    {
      id: "retention",
      title: "10. 保存期間",
      content: (
        <Clauses>
          <li>登録情報は、退会の手続が完了するまで保存します。退会後は、ニックネーム、プロフィール画像、生年月日等の情報を削除又は匿名化します。</li>
          <li>決済、報酬、返金に関する記録は、税法その他の法令に基づく保存義務を果たすため、退会後も法令に定める期間（原則として7年間）保存します。</li>
          <li>本人確認書類の画像及び顔写真は、審査の完了後{s.identityImageRetentionDays > 0 ? `${s.identityImageRetentionDays}日以内に` : "速やかに"}削除します。退会された場合は、審査の状況にかかわらず直ちに削除します。審査の結果は、退会の手続が完了するまで保存します。</li>
          <li>通報に添付されたスクリーンショットは、運営スタッフのみが確認し、その通報への対応が完了してから90日後に削除します。</li>
          <li>不正利用防止のための記録（利用停止の履歴等）は、再登録による不正を防止するために必要な期間保存することがあります。</li>
        </Clauses>
      ),
    },
    {
      id: "cookies",
      title: "11. Cookie等の利用",
      content: (
        <Clauses>
          <li>本サービスは、ログイン状態の維持、セキュリティの確保、利用状況の把握のためにCookie及び類似の技術を利用します。</li>
          <li>ブラウザの設定によりCookieを無効にすることができますが、その場合、ログインなど本サービスの一部の機能をご利用いただけません。</li>
          <li>本サービスでは、第三者の広告配信を目的としたCookieは使用していません。</li>
        </Clauses>
      ),
    },
    {
      id: "rights",
      title: "12. 開示・訂正・利用停止等の請求",
      content: (
        <Clauses>
          <li>本人は、運営者に対し、保有個人データの利用目的の通知、開示、内容の訂正・追加・削除、利用の停止・消去、第三者提供の停止及び第三者提供記録の開示を請求することができます。</li>
          <li>
            請求は<Link href="/contact">お問い合わせフォーム</Link>
            から受け付けます。運営者は、本人確認を行ったうえで、法令に従い遅滞なく対応します。
          </li>
          <li>ニックネーム、プロフィール画像、自己紹介文、通知設定は、マイページの設定画面からいつでも変更できます。</li>
        </Clauses>
      ),
    },
    {
      id: "minors",
      title: "13. 18歳未満の方の情報",
      content: <p>本サービスは18歳以上の方のみを対象としています。18歳未満の方の登録が判明した場合、運営者は速やかにアカウントを停止し、取得した情報を削除します。</p>,
    },
    {
      id: "changes",
      title: "14. 本ポリシーの変更",
      content: <p>運営者は、法令の改正やサービス内容の変更に応じて、本ポリシーを変更することがあります。重要な変更を行う場合は、本サービス上での掲示又は電子メールにより事前にお知らせします。</p>,
    },
    {
      id: "contact",
      title: "15. お問い合わせ窓口",
      content: (
        <>
          <p>個人情報の取扱いに関するお問い合わせは、次の窓口までご連絡ください。</p>
          <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 rounded-xl border border-border/80 bg-white p-4 text-sm">
            <dt className="text-muted-foreground">事業者</dt>
            <dd>{s.legal.operatorName ?? "請求があった場合に遅滞なく開示します"}</dd>
            <dt className="text-muted-foreground">住所</dt>
            <dd>{s.legal.address ?? "請求があった場合に遅滞なく開示します"}</dd>
            {s.legal.representative && (
              <>
                <dt className="text-muted-foreground">代表者</dt>
                <dd>{s.legal.representative}</dd>
              </>
            )}
            <dt className="text-muted-foreground">窓口</dt>
            <dd>
              <Link href="/contact">お問い合わせフォーム</Link>
              {contactEmail && <>（{contactEmail}）</>}
            </dd>
          </dl>
        </>
      ),
    },
  ];

  return (
    <DocPage
      title="プライバシーポリシー"
      currentHref="/privacy"
      version={s.privacyVersion}
      lead={<p>{s.serviceName}が取得する情報と、その利用目的・管理方法についてご説明します。通話の音声は録音されず、連絡先が相手に伝わることはありません。</p>}
      sections={sections}
    >
      <DocNote>
        プッシュ通知の購読はマイページの「お知らせ」から、メール通知の種類は同じ画面の通知設定から、いつでも停止できます。
      </DocNote>
    </DocPage>
  );
}
