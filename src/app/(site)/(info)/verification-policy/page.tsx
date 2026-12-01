import type { Metadata } from "next";
import Link from "next/link";
import { Clauses, DocNote, DocPage, type DocSection } from "@/components/info/doc-layout";
import { getSettings } from "@/server/services/settings";

export const metadata: Metadata = { title: "本人確認方針", description: "会員の年齢確認、出品者の本人確認・審査の方針についてご説明します。" };

export default async function VerificationPolicyPage() {
  const s = await getSettings();
  const usesDocument = s.identityMethod !== "stripe";
  const usesStripe = s.identityMethod !== "document";
  const retention = s.identityImageRetentionDays > 0 ? `審査の完了から${s.identityImageRetentionDays}日以内に` : "審査の完了後、速やかに";
  const sections: DocSection[] = [
    {
      id: "purpose",
      title: "1. 本人確認の目的",
      content: (
        <>
          <p>{s.serviceName}では、次の目的のために、会員の年齢確認と出品者の本人確認を行っています。</p>
          <ul>
            <li>18歳未満の方の利用を防止するため</li>
            <li>なりすましや架空の出品者による被害を防ぐため</li>
            <li>出品者への報酬を、正しい本人名義の口座へ確実にお支払いするため</li>
            <li>犯罪による収益の移転や、不正な決済を防止するため</li>
          </ul>
        </>
      ),
    },
    {
      id: "members",
      title: "2. 会員の年齢確認",
      content: (
        <Clauses>
          <li>会員登録の際に、生年月日の入力と、18歳以上であることの確認をお願いしています。生年月日から18歳未満と判定される場合は、登録できません。</li>
          <li>通報の内容や利用状況から年齢に疑いがある場合、運営者は、年齢を確認できる書類（運転免許証、マイナンバーカード（顔写真のある面のみ）、パスポート等）の提出をお願いすることがあります。確認ができない場合は、利用を停止することがあります。</li>
          <li>
            {s.requireCustomerIdentity
              ? "通話・予約のご利用には、マイページの「本人確認」から本人確認書類を提出し、運営者の確認を受けていただく必要があります。"
              : "会員は、マイページの「本人確認」から任意で本人確認書類を提出することができます。確認が完了すると、通話の相手に「本人確認済み」と表示されます。"}
          </li>
          <li>提出いただいた書類の画像は確認の目的にのみ利用し、{retention}削除します。マイナンバー（個人番号）が記載された面は提出しないでください。</li>
        </Clauses>
      ),
    },
    {
      id: "creators",
      title: "3. 出品者の本人確認",
      content: (
        <Clauses>
          {usesDocument && (
            <>
              <li>出品者は、通話の受付を開始する前に、本人確認書類（運転免許証、マイナンバーカード（表面のみ）、パスポート、在留カード、特別永住者証明書のいずれか）の画像と、書類を持った本人の顔写真を提出します。運営スタッフが、氏名・生年月日・顔写真の一致を確認します。</li>
              <li>提出された画像は非公開の領域に保管し、多要素認証でログインした審査担当者のみが閲覧できます。閲覧はすべて記録され、画像は{retention}削除されます。</li>
            </>
          )}
          <li>
            出品者は、報酬を受け取るため、運営者が委託する決済代行事業者（Stripe）の手続きで受取口座などの情報を登録します。
            {usesStripe && "この手続きでは、決済代行事業者による本人確認（氏名、生年月日、住所、本人確認書類の確認）もあわせて行われます。"}
          </li>
          <li>決済代行事業者に登録された本人確認書類や口座の情報は、決済代行事業者が取得・管理し、運営者のサーバーには保存されません。運営者が受け取るのは、手続きの結果（完了・追加情報が必要・否認など）の情報です。</li>
          <li>本人確認が完了し、18歳以上であることが確認された出品者のみが、通話を受け付けることができます。本人確認済みの出品者には、プロフィールに確認済みのマークが表示されます。</li>
          <li>決済代行事業者から追加の情報を求められた場合は、出品者メニューの本人確認画面から手続きを行ってください。手続きが完了するまで、通話の受付や報酬の支払いが停止されることがあります。</li>
        </Clauses>
      ),
    },
    {
      id: "review",
      title: "4. プロフィールの審査",
      content: (
        <Clauses>
          <li>
            {s.requireCreatorReview
              ? "出品者のプロフィールは、運営スタッフが内容を確認し、承認した後に公開されます。"
              : "出品者のプロフィールは、本人確認の完了後に公開されます。公開後も運営スタッフが内容を確認します。"}
            連絡先の掲載、性的な表現、他人の画像の使用などが見つかった場合は、修正をお願いするか、非公開とします。
          </li>
          <li>AIで生成・加工した画像を利用する場合は、プロフィールにその旨を明記していただきます。</li>
          <li>プロフィールの変更後も、通報やパトロールにより内容を確認し、必要に応じて対応します。</li>
        </Clauses>
      ),
    },
    {
      id: "recheck",
      title: "5. 再確認",
      content: <p>登録情報の変更、通報、決済代行事業者からの要請等があった場合、運営者は、改めて本人確認や年齢確認をお願いすることがあります。</p>,
    },
    {
      id: "false",
      title: "6. 虚偽の申告があった場合",
      content: (
        <p>
          生年月日の偽り、他人の書類や画像の使用など、本人確認に関して虚偽の申告があった場合は、アカウントを停止し、未払いの報酬の支払いを保留又は取り消すことがあります。詳しくは<Link href="/prohibited">禁止事項</Link>をご覧ください。
        </p>
      ),
    },
    {
      id: "staff",
      title: "7. 運営スタッフの管理",
      content: <p>本人確認の結果やアカウント情報を扱う運営スタッフは必要最小限に限定し、管理画面へのログインには多要素認証を義務付けています。管理操作はすべて記録され、定期的に確認しています。</p>,
    },
  ];

  return (
    <DocPage
      title="本人確認方針"
      currentHref="/verification-policy"
      version={s.termsVersion}
      lead={<p>安心して話せる場所であるために、{s.serviceName}が行っている年齢確認・本人確認・審査の内容をご説明します。</p>}
      sections={sections}
    >
      <DocNote>
        本人確認情報の取扱いについては<Link href="/privacy">プライバシーポリシー</Link>もあわせてご確認ください。
      </DocNote>
    </DocPage>
  );
}
