import type { Metadata } from "next";
import Link from "next/link";
import { DocNote, DocPage, type DocSection } from "@/components/info/doc-layout";
import { getSettings } from "@/server/services/settings";

export const metadata: Metadata = { title: "出品者ガイドライン", description: "出品者として通話を受け付ける際のプロフィール作成、通話のマナー、禁止事項などのガイドラインです。" };

function DoDont({ good, bad }: { good: string[]; bad: string[] }) {
  return (
    <div className="mt-4 grid gap-3 sm:grid-cols-2">
      <div className="rounded-xl border border-success/20 bg-success-soft/60 p-4">
        <p className="text-sm font-bold text-success">おすすめ</p>
        <ul className="mt-2! text-sm leading-7">
          {good.map((t) => (
            <li key={t}>{t}</li>
          ))}
        </ul>
      </div>
      <div className="rounded-xl border border-destructive/20 bg-danger-soft/60 p-4">
        <p className="text-sm font-bold text-destructive">禁止・NG</p>
        <ul className="mt-2! text-sm leading-7">
          {bad.map((t) => (
            <li key={t}>{t}</li>
          ))}
        </ul>
      </div>
    </div>
  );
}

export default async function GuidelinesPage() {
  const s = await getSettings();
  const feePercent = s.feeRateBps / 100;
  const sections: DocSection[] = [
    {
      id: "basics",
      title: "1. 基本の考え方",
      content: (
        <>
          <p>{s.serviceName}は、「話したい人と、話したいときに」気軽に音声で話せる場所です。出品者の皆さまには、購入者が安心して話せる相手であることを何より大切にしていただくようお願いしています。</p>
          <ul>
            <li>本サービスは、雑談・相談・趣味の会話などのためのサービスです。出会い、交際、性的なサービスを目的とした利用はできません。</li>
            <li>出品者は、本人確認と運営の審査を経て公開されます。購入者はその信頼を前提に通話を申し込んでいます。</li>
            <li>
              本ガイドラインは<Link href="/creator-terms">出品者利用規約</Link>の一部です。あわせて<Link href="/prohibited">禁止事項</Link>もご確認ください。
            </li>
          </ul>
        </>
      ),
    },
    {
      id: "profile",
      title: "2. プロフィールの作り方",
      content: (
        <>
          <p>プロフィールは、購入者が「この人と話したい」と思うきっかけになります。どんな話ができるか、どんな雰囲気で話すかを具体的に書きましょう。</p>
          <DoDont
            good={[
              "得意な話題や聞き方のスタイルを具体的に書く",
              "受付しやすい時間帯を記載する",
              "雰囲気が伝わる明るい画像を使う",
              "AIで生成・加工した画像を使う場合は、その旨を明記する",
            ]}
            bad={[
              "電話番号、SNSのID、URL、QRコードなど連絡先の掲載",
              "性的な印象を与える画像・文章",
              "他人の写真や、実在の人物と誤認させる画像",
              "年齢や経歴など、事実と異なる記載",
            ]}
          />
          <p>ご自身のYouTubeやSNSのプロフィールに、{s.serviceName}の出品者ページのURLを掲載して集客することは歓迎しています。一方、{s.serviceName}のプロフィールや通話の中から、外部の連絡先へ誘導することは禁止です。</p>
        </>
      ),
    },
    {
      id: "pricing",
      title: "3. 料金の設定",
      content: (
        <ul>
          <li>
            1分あたりの料金は、{s.minPricePerMinute.toLocaleString("ja-JP")}円〜{s.maxPricePerMinute.toLocaleString("ja-JP")}円の範囲で、{s.priceStep}円単位で自由に設定できます。
          </li>
          <li>料金を変更すると、新しく申し込まれる通話から適用されます。すでに確定している予約には、予約時点の料金が適用されます。</li>
          <li>通話の外で追加の料金やチップ、ギフトを求めることはできません。</li>
        </ul>
      ),
    },
    {
      id: "availability",
      title: "4. 受付と応答",
      content: (
        <ul>
          <li>「受付中」にしている間は、すぐに応答できる状態を保ってください。着信は{s.ringTimeoutSeconds}秒で自動的に終了し、応答がなかった通話は購入者に請求されません。</li>
          <li>席を外すとき、通話できない環境にいるときは、必ず受付を停止してください。応答できない着信が続くと、購入者の満足度が下がるだけでなく、受付を制限させていただく場合があります。</li>
          <li>通話には、静かな場所とイヤホンの利用をおすすめします。周囲の人に会話の内容が聞こえないよう配慮してください。</li>
          <li>予約が入っている時間の直前は、即時の通話を受け付けられないよう自動的に調整されます。</li>
        </ul>
      ),
    },
    {
      id: "manners",
      title: "5. 通話中のマナー",
      content: (
        <DoDont
          good={[
            "最初にあいさつをして、話したいテーマを確認する",
            "相手の話を否定せずに最後まで聞く",
            "終了時間が近づいたら、無理のない形で会話をまとめる",
            "体調や気分がすぐれないときは無理に受け付けない",
          ]}
          bad={[
            "通話を不当に引き延ばす、意図的に沈黙する",
            "相手の個人情報（本名、住所、勤務先など）を聞き出す",
            "実際に会うこと、交際を持ちかける",
            "通話の録音・録画、内容のSNS等への投稿",
          ]}
        />
      ),
    },
    {
      id: "topics",
      title: "6. 話題について",
      content: (
        <>
          <p>日常の雑談、趣味、仕事や人間関係の悩み、恋愛相談、語学の練習など、幅広い話題を歓迎しています。ただし、次の点にご注意ください。</p>
          <ul>
            <li>性的な話題には応じず、相手が持ちかけた場合も話題を変えるか、通話を終了してください。</li>
            <li>医療・法律・税務・投資などについて、資格に基づく専門的な助言として断定的なアドバイスを行うことはお控えください。必要に応じて専門家や公的な相談窓口の利用をすすめてください。</li>
            <li>相手が自傷や他害をほのめかすなど深刻な状況にある場合は、無理に対応しようとせず、公的な相談窓口を案内し、運営へご報告ください。</li>
          </ul>
        </>
      ),
    },
    {
      id: "reservations",
      title: "7. 予約の取り扱い",
      content: (
        <ul>
          <li>{s.reservationRequiresApproval ? "予約の申請には、できるだけ早く承認又はお断りの返答をしてください。開始時刻までに返答がない申請は自動的に期限切れになります。" : "受付可能として設定した枠には、承認なしで予約が確定します。スケジュールは常に最新の状態に保ってください。"}</li>
          <li>確定した予約は、やむを得ない場合を除きキャンセルしないでください。出品者都合のキャンセルや不在が続く場合、予約機能の利用を制限することがあります。</li>
          <li>予約の時間になったら、受付画面を開いて着信をお待ちください。購入者は開始{s.reservationJoinWindowMinutes}分前から通話を開始できます。</li>
        </ul>
      ),
    },
    {
      id: "safety",
      title: "8. ご自身の安全のために",
      content: (
        <ul>
          <li>本名、住所、勤務先、学校名、顔がはっきり分かる写真など、個人を特定できる情報は話さない・掲載しないことをおすすめします。</li>
          <li>不快な言動を受けたときは、すぐに通話画面の「通報・緊急終了」から通話を終了し、相手をブロックしてください。緊急終了した通話についても、運営が内容を確認します。</li>
          <li>脅迫やストーカー行為など身の危険を感じた場合は、ためらわずに警察へご相談ください。運営も法令の範囲で協力します。</li>
        </ul>
      ),
    },
    {
      id: "earnings",
      title: "9. 報酬について",
      content: (
        <ul>
          <li>報酬は、通話料金から運営手数料（{feePercent}%）{s.paymentFeeBearer === "creator" ? `及び決済手数料（${s.paymentFeeRateBps / 100}%）` : ""}を差し引いた金額です。</li>
          <li>報酬は、通話料金の決済確定から{s.payoutHoldDays}日間の保留期間を経て支払可能になり、{s.minPayoutAmount.toLocaleString("ja-JP")}円以上になると、登録した口座へ送金されます。実際の着金日は決済代行事業者の処理や金融機関の営業日によって前後します。</li>
          <li>返金が行われた通話については、返金額に応じて報酬が差し引かれます。</li>
          <li>報酬は事業所得又は雑所得等として課税の対象となる場合があります。確定申告等はご自身で行ってください。</li>
        </ul>
      ),
    },
    {
      id: "violations",
      title: "10. ガイドラインに違反した場合",
      content: (
        <>
          <p>違反が確認された場合、内容に応じて、注意・警告、プロフィールの非公開、受付の停止、アカウントの停止、違反に関わる報酬の支払保留・取消を行うことがあります。</p>
          <p>
            措置に異議がある場合は、<Link href="/contact?category=creator">お問い合わせフォーム</Link>から申し立てることができます。
          </p>
        </>
      ),
    },
  ];

  return (
    <DocPage
      title="出品者ガイドライン"
      currentHref="/guidelines"
      version={s.termsVersion}
      lead={<p>出品者として通話を受け付けるときに知っておいていただきたいことをまとめました。購入者と出品者の双方が、気持ちよく安心して話せる場所をつくるためのルールです。</p>}
      sections={sections}
    >
      <DocNote>
        判断に迷うケースがあれば、お気軽に<Link href="/contact?category=creator">運営までご相談</Link>ください。
      </DocNote>
    </DocPage>
  );
}
