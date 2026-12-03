/**
 * Test accounts test1@gmail.com … test10@gmail.com: fictional people for trying out the service.
 * Portraits are generated flat illustrations (no photos, no real person).
 */

export interface Look {
  bg: [string, string];
  skin: string;
  hair: string;
  eye: string;
  clothes: string;
  accent: string;
  /** Female styles have long / bob / ponytail / wavy back hair; "short" is the male style. */
  style: "long" | "bob" | "ponytail" | "wavy" | "short";
  bangs: "straight" | "side" | "center" | "short";
  accessory: "none" | "clip" | "earrings" | "ribbon" | "glasses";
}

export interface TestCreator {
  slug: string;
  displayName: string;
  catchphrase: string;
  introduction: string;
  topics: string;
  hours: string;
  price: number;
  categories: string[];
  /** [day of week (0 = Sunday), start hour, end hour] in Japan time. */
  schedule: [number, number, number][];
  /** "approved" = public and verified; "pending" = waiting for the operator's review (profile + ID). */
  state: "approved" | "pending";
}

export interface TestAccount {
  n: number;
  email: string;
  nickname: string;
  bio: string | null;
  dateOfBirth: string;
  role: "creator" | "customer" | "admin";
  look: Look;
  creator?: TestCreator;
}

export const TEST_PASSWORD = "password";
export const TEST_NOTE = "【テスト】動作確認用のアカウントです。外部の連絡先の交換はお断りしています。";

const email = (n: number) => `test${n}@gmail.com`;

export const TEST_ACCOUNTS: TestAccount[] = [
  {
    n: 1,
    email: email(1),
    nickname: "ゆい",
    bio: "カフェ巡りとお菓子作りが好きです。",
    dateOfBirth: "1998-04-12",
    role: "creator",
    look: { bg: ["#FDE2E4", "#FFF1E6"], skin: "#F7DCCB", hair: "#3B2A26", eye: "#5A3A2E", clothes: "#F4A6B7", accent: "#FFD166", style: "long", bangs: "straight", accessory: "clip" },
    creator: {
      slug: "yui",
      displayName: "ゆい",
      catchphrase: "今日あったこと、なんでも聞かせてください",
      introduction:
        "はじめまして、ゆいです。都内で事務の仕事をしています。カフェ巡りとお菓子作りが好きです。楽しかったことも、ちょっとモヤモヤしたことも、気軽に話してください。聞き役が得意なので、話すのが苦手な方も大歓迎です。",
      topics: "日常の雑談、仕事の息抜き、カフェ・スイーツ、お菓子作り",
      hours: "平日 20:00〜24:00 / 土日 14:00〜23:00",
      price: 300,
      categories: ["chat", "listener"],
      schedule: [[1, 20, 24], [2, 20, 24], [3, 20, 24], [4, 20, 24], [5, 20, 24], [6, 14, 23], [0, 14, 23]],
      state: "approved",
    },
  },
  {
    n: 2,
    email: email(2),
    nickname: "さくら",
    bio: "恋愛のお話、たくさん聞いてきました。",
    dateOfBirth: "1995-09-03",
    role: "creator",
    look: { bg: ["#FCE1EC", "#E8E1F7"], skin: "#F9E0D2", hair: "#6B4A3A", eye: "#6B3E2E", clothes: "#B8A1E3", accent: "#F28DB2", style: "wavy", bangs: "side", accessory: "earrings" },
    creator: {
      slug: "sakura",
      displayName: "さくら",
      catchphrase: "恋愛の悩み、否定せずに最後まで聞きます",
      introduction:
        "恋愛や人間関係のご相談を中心にお話を聞いています。片思い、すれ違い、別れたあとの気持ちの整理など、どんなことでも大丈夫です。答えを押し付けず、一緒に気持ちを言葉にしていきましょう。",
      topics: "恋愛相談、片思い、復縁、友人関係",
      hours: "毎日 19:00〜23:00",
      price: 400,
      categories: ["love", "relationships"],
      schedule: [[0, 19, 23], [1, 19, 23], [2, 19, 23], [3, 19, 23], [4, 19, 23], [5, 19, 23], [6, 19, 23]],
      state: "approved",
    },
  },
  {
    n: 3,
    email: email(3),
    nickname: "みお",
    bio: "人材業界で働いています。",
    dateOfBirth: "1991-01-22",
    role: "creator",
    look: { bg: ["#DCEBF5", "#EEF5FB"], skin: "#F3D5C0", hair: "#1F1A1C", eye: "#3A2A25", clothes: "#3D7EA6", accent: "#9CC5E0", style: "bob", bangs: "center", accessory: "glasses" },
    creator: {
      slug: "mio",
      displayName: "みお",
      catchphrase: "仕事やキャリアの迷い、一緒に整理しましょう",
      introduction:
        "人材業界で8年ほど働いてきました。転職するか迷っている、職場の人間関係がつらい、やりたいことが分からない…そんなときの壁打ち相手になります。話しながら頭の中を整理するお手伝いをします。",
      topics: "転職・キャリア相談、職場の人間関係、面接の練習",
      hours: "平日 21:00〜23:30",
      price: 500,
      categories: ["work", "relationships"],
      schedule: [[1, 21, 24], [2, 21, 24], [3, 21, 24], [4, 21, 24]],
      state: "approved",
    },
  },
  {
    n: 4,
    email: email(4),
    nickname: "あかり",
    bio: "アニメとゲームが大好きです！",
    dateOfBirth: "2000-07-30",
    role: "creator",
    look: { bg: ["#FFF1CC", "#FFE3D3"], skin: "#FBE3D3", hair: "#8A5A3C", eye: "#7A4A2E", clothes: "#F2A65A", accent: "#E85D75", style: "ponytail", bangs: "straight", accessory: "ribbon" },
    creator: {
      slug: "akari",
      displayName: "あかり",
      catchphrase: "アニメとゲームの話、たくさんしましょう！",
      introduction:
        "アニメ・ゲーム・ライブ配信が大好きです。推しの話、最近ハマっている作品、おすすめの作品探しなど、なんでも語りましょう。詳しくない方も大歓迎です！",
      topics: "アニメ、ゲーム、推し活、マンガ",
      hours: "土日 13:00〜22:00",
      price: 200,
      categories: ["hobby", "chat"],
      schedule: [[6, 13, 22], [0, 13, 22]],
      state: "approved",
    },
  },
  {
    n: 5,
    email: email(5),
    nickname: "ことね",
    bio: "夜型です。ゆっくりお話ししましょう。",
    dateOfBirth: "1996-12-08",
    role: "creator",
    look: { bg: ["#E3E8F7", "#F1EAF7"], skin: "#F5D9C8", hair: "#2A2230", eye: "#3E2B3A", clothes: "#6C63B5", accent: "#D8C7F0", style: "long", bangs: "center", accessory: "earrings" },
    creator: {
      slug: "kotone",
      displayName: "ことね",
      catchphrase: "眠れない夜の、ゆっくり話し相手に",
      introduction:
        "落ち着いた声でゆっくりお話を聞きます。眠れない夜や、誰かと少し話したいときにどうぞ。沈黙があっても大丈夫です。あなたのペースでお話ししましょう。",
      topics: "寝る前の雑談、話し相手、日常の悩み",
      hours: "毎日 22:00〜24:00",
      price: 250,
      categories: ["listener", "chat"],
      schedule: [[0, 22, 24], [1, 22, 24], [2, 22, 24], [3, 22, 24], [4, 22, 24], [5, 22, 24], [6, 22, 24]],
      state: "approved",
    },
  },
  {
    n: 6,
    email: email(6),
    nickname: "りな",
    bio: "旅行と写真が趣味です。",
    dateOfBirth: "1997-05-19",
    role: "creator",
    look: { bg: ["#E3F1E7", "#F3F9EC"], skin: "#F6DBC9", hair: "#4A3428", eye: "#5A3E2B", clothes: "#4E9F6E", accent: "#F6C453", style: "bob", bangs: "side", accessory: "clip" },
    creator: {
      slug: "rina",
      displayName: "りな",
      catchphrase: "旅行と写真の話をしましょう",
      introduction:
        "旅行と写真が趣味の会社員です。国内外の旅の話や、おすすめの景色、カメラの話などで盛り上がりましょう。旅の計画の相談にも乗ります。",
      topics: "旅行、写真、カメラ、おすすめスポット",
      hours: "平日 20:00〜23:00",
      price: 300,
      categories: ["hobby", "chat"],
      schedule: [[1, 20, 23], [3, 20, 23], [5, 20, 23]],
      state: "pending",
    },
  },
  {
    n: 7,
    email: email(7),
    nickname: "たくや",
    bio: "仕事終わりに雑談できる相手を探しています。",
    dateOfBirth: "1990-03-15",
    role: "customer",
    look: { bg: ["#E2E9F3", "#EEF2F7"], skin: "#EFCFB8", hair: "#1E1B1A", eye: "#2E2522", clothes: "#5470A8", accent: "#5470A8", style: "short", bangs: "short", accessory: "none" },
  },
  {
    n: 8,
    email: email(8),
    nickname: "けんじ",
    bio: "アニメとゲームが好きです。",
    dateOfBirth: "1993-11-02",
    role: "customer",
    look: { bg: ["#E8F3EC", "#F1F7F2"], skin: "#F0D2BC", hair: "#3A2A20", eye: "#3A2A20", clothes: "#2C8C99", accent: "#2C8C99", style: "short", bangs: "short", accessory: "glasses" },
  },
  {
    n: 9,
    email: email(9),
    nickname: "しょうた",
    bio: "転職について相談したくて登録しました。",
    dateOfBirth: "1996-06-21",
    role: "customer",
    look: { bg: ["#F3EBDD", "#F8F3EA"], skin: "#EDCBB2", hair: "#2B2420", eye: "#2B2420", clothes: "#B07A4A", accent: "#B07A4A", style: "short", bangs: "short", accessory: "none" },
  },
  {
    n: 10,
    email: email(10),
    nickname: "運営テスト",
    bio: null,
    dateOfBirth: "1988-08-08",
    role: "admin",
    look: { bg: ["#E5E4F7", "#F1F0FA"], skin: "#F1D3BE", hair: "#26222A", eye: "#26222A", clothes: "#7357E8", accent: "#7357E8", style: "short", bangs: "short", accessory: "none" },
  },
];

// ---------------------------------------------------------------------------
// Portraits
// ---------------------------------------------------------------------------

const BACK_HAIR: Record<Look["style"], string> = {
  long: "M160 360 C150 200 220 150 300 150 C380 150 450 200 440 360 C452 470 470 560 486 660 C420 690 180 690 114 660 C130 560 148 470 160 360 Z",
  wavy: "M160 360 C150 200 220 150 300 150 C380 150 450 200 440 360 C470 420 440 470 470 530 C500 590 460 640 480 680 C400 700 200 700 120 680 C140 640 100 590 130 530 C160 470 130 420 160 360 Z",
  bob: "M162 350 C155 205 222 155 300 155 C378 155 445 205 438 350 C442 410 448 450 456 500 C400 522 200 522 144 500 C152 450 158 410 162 350 Z",
  ponytail:
    "M168 340 C160 210 225 160 300 160 C375 160 440 210 432 340 C430 380 425 410 420 430 L180 430 C175 410 170 380 168 340 Z M405 230 C500 220 545 360 505 520 C490 570 455 575 470 505 C492 400 470 300 400 270 Z",
  short: "",
};

const FRONT_HAIR: Record<Look["bangs"], string> = {
  straight:
    "M176 350 C168 222 230 168 300 168 C370 168 432 222 424 350 C418 322 410 300 400 286 C380 296 360 288 350 280 C330 294 312 290 300 282 C288 290 270 294 250 280 C240 288 220 296 200 286 C190 300 182 322 176 350 Z",
  side: "M176 356 C168 222 232 166 302 166 C372 166 432 222 424 356 C418 316 404 284 384 262 C350 300 280 318 214 300 C196 312 184 332 176 356 Z",
  center: "M176 370 C166 226 232 168 300 172 C368 168 434 226 424 370 C416 320 392 270 300 244 C208 270 184 320 176 370 Z",
  short:
    "M180 340 C172 218 234 166 300 166 C366 166 428 218 420 340 C414 304 400 280 380 268 C360 280 330 276 310 266 C290 280 250 282 222 268 C202 282 188 304 180 340 Z",
};

const SIDE_LOCKS = "M184 320 C170 400 172 470 188 525 C198 470 202 410 206 340 Z M416 320 C430 400 428 470 412 525 C402 470 398 410 394 340 Z";

function accessory(l: Look): string {
  switch (l.accessory) {
    case "clip":
      return `<rect x="368" y="246" width="38" height="11" rx="5.5" fill="${l.accent}" transform="rotate(-28 387 251)"/>`;
    case "earrings":
      return `<circle cx="184" cy="408" r="6.5" fill="${l.accent}"/><circle cx="416" cy="408" r="6.5" fill="${l.accent}"/>`;
    case "ribbon":
      return `<g fill="${l.accent}"><path d="M404 236 L376 220 L380 256 Z"/><path d="M404 236 L432 216 L430 254 Z"/><circle cx="404" cy="236" r="7"/></g>`;
    case "glasses":
      return `<g fill="none" stroke="#5A4A42" stroke-width="3.5"><rect x="220" y="350" width="62" height="46" rx="15"/><rect x="318" y="350" width="62" height="46" rx="15"/><path d="M282 368 Q300 360 318 368"/></g>`;
    default:
      return "";
  }
}

/** Flat illustrated portrait. The full canvas is 600 x 800; pass a viewBox to crop (e.g. the face for avatars). */
export function portraitSvg(l: Look, viewBox = "0 0 600 800", size: [number, number] = [600, 800]): string {
  const male = l.style === "short";
  const lash = male ? 3 : 4.5;
  const brow = male ? 5.5 : 3.5;
  const eyeRy = male ? 15 : 19;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox}" width="${size[0]}" height="${size[1]}">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${l.bg[0]}"/><stop offset="1" stop-color="${l.bg[1]}"/></linearGradient>
    <radialGradient id="cheek"><stop offset="0" stop-color="#F28B9B" stop-opacity="${male ? 0.18 : 0.5}"/><stop offset="1" stop-color="#F28B9B" stop-opacity="0"/></radialGradient>
  </defs>
  <rect x="-100" y="-100" width="800" height="1000" fill="url(#bg)"/>
  <circle cx="505" cy="135" r="92" fill="#fff" opacity="0.4"/>
  <circle cx="85" cy="640" r="125" fill="#fff" opacity="0.28"/>
  ${BACK_HAIR[l.style] ? `<path d="${BACK_HAIR[l.style]}" fill="${l.hair}"/>` : ""}
  <path d="M262 460 L262 600 Q300 628 338 600 L338 460 Z" fill="${l.skin}"/>
  <path d="M262 470 Q300 520 338 470 L338 498 Q300 540 262 498 Z" fill="#000" opacity="0.07"/>
  <path d="M60 800 C70 690 160 622 250 598 Q300 650 350 598 C440 622 530 690 540 800 Z" fill="${l.clothes}"/>
  <path d="M250 598 Q300 650 350 598" fill="none" stroke="#fff" stroke-opacity="0.35" stroke-width="6"/>
  <ellipse cx="182" cy="372" rx="16" ry="26" fill="${l.skin}"/>
  <ellipse cx="418" cy="372" rx="16" ry="26" fill="${l.skin}"/>
  <path d="M180 340 C180 250 235 215 300 215 C365 215 420 250 420 340 C420 420 380 482 300 506 C220 482 180 420 180 340 Z" fill="${l.skin}"/>
  ${!male ? `<path d="${SIDE_LOCKS}" fill="${l.hair}"/>` : ""}
  <path d="${FRONT_HAIR[l.bangs]}" fill="${l.hair}"/>
  <path d="M232 238 Q262 214 300 210" fill="none" stroke="#fff" stroke-opacity="0.2" stroke-width="8" stroke-linecap="round"/>
  <path d="M232 330 Q252 ${male ? 318 : 320} 272 ${male ? 324 : 326}" fill="none" stroke="${l.hair}" stroke-width="${brow}" stroke-linecap="round"/>
  <path d="M328 ${male ? 324 : 326} Q348 ${male ? 318 : 320} 368 330" fill="none" stroke="${l.hair}" stroke-width="${brow}" stroke-linecap="round"/>
  <ellipse cx="252" cy="374" rx="15" ry="${eyeRy}" fill="${l.eye}"/>
  <ellipse cx="348" cy="374" rx="15" ry="${eyeRy}" fill="${l.eye}"/>
  <ellipse cx="252" cy="382" rx="9" ry="9" fill="#fff" opacity="0.18"/>
  <ellipse cx="348" cy="382" rx="9" ry="9" fill="#fff" opacity="0.18"/>
  <circle cx="246" cy="366" r="5" fill="#fff"/><circle cx="342" cy="366" r="5" fill="#fff"/>
  <circle cx="257" cy="383" r="2.2" fill="#fff" opacity="0.85"/><circle cx="353" cy="383" r="2.2" fill="#fff" opacity="0.85"/>
  <path d="M230 ${male ? 362 : 360} Q252 ${male ? 350 : 344} 274 358" fill="none" stroke="#2B1D1A" stroke-width="${lash}" stroke-linecap="round"/>
  <path d="M326 358 Q348 ${male ? 350 : 344} 370 ${male ? 362 : 360}" fill="none" stroke="#2B1D1A" stroke-width="${lash}" stroke-linecap="round"/>
  <ellipse cx="232" cy="420" rx="28" ry="15" fill="url(#cheek)"/>
  <ellipse cx="368" cy="420" rx="28" ry="15" fill="url(#cheek)"/>
  <path d="M300 404 Q295 415 302 419" fill="none" stroke="#D29A82" stroke-width="2.5" stroke-linecap="round"/>
  <path d="M283 444 Q300 ${male ? 456 : 464} 317 444 Q300 452 283 444 Z" fill="#D9727A"/>
  ${accessory(l)}
</svg>`;
}

/** Square crop around the face, for avatars. */
export function avatarSvg(l: Look): string {
  return portraitSvg(l, "105 150 390 390", [400, 400]);
}

/** Placeholder "identity document" for the applicant awaiting review. Clearly a sample, not a real document. */
export function sampleDocumentSvg(l: Look): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 860 540" width="860" height="540">
  <rect width="860" height="540" rx="28" fill="#EEF2F7"/>
  <rect x="24" y="24" width="812" height="492" rx="20" fill="#fff" stroke="#C9D3E0" stroke-width="3"/>
  <rect x="24" y="24" width="812" height="70" rx="20" fill="#3D5A80"/>
  <text x="56" y="70" font-family="Arial, sans-serif" font-size="30" font-weight="700" fill="#fff">SAMPLE DOCUMENT - TEST ONLY</text>
  <g transform="translate(60 130) scale(0.42)">${portraitSvg(l).replace(/^<svg[^>]*>/, "").replace(/<\/svg>$/, "")}</g>
  <g font-family="Arial, sans-serif" fill="#3B4252">
    <text x="340" y="170" font-size="22" fill="#7B8794">NAME</text>
    <text x="340" y="206" font-size="32" font-weight="700">TEST RINA</text>
    <text x="340" y="262" font-size="22" fill="#7B8794">DATE OF BIRTH</text>
    <text x="340" y="298" font-size="32" font-weight="700">1997-05-19</text>
    <text x="340" y="354" font-size="22" fill="#7B8794">NUMBER</text>
    <text x="340" y="390" font-size="32" font-weight="700">TEST-000000</text>
  </g>
  <text x="430" y="480" text-anchor="middle" font-family="Arial, sans-serif" font-size="58" font-weight="700" fill="#E63946" opacity="0.35" transform="rotate(-12 430 480)">SAMPLE</text>
</svg>`;
}
