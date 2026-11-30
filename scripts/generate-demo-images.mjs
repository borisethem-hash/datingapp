// Generates flat illustrated (non-photographic, clearly fictional) SVG portraits for demo creators.
// Output: public/demo/creators/<slug>-<n>.svg — every image carries a visible "DEMO" mark.
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";

const out = path.join(process.cwd(), "public", "demo", "creators");
mkdirSync(out, { recursive: true });

const creators = [
  ["mii", "#F6D5C7", "#3B2F2F", "#159B8B"],
  ["sakura", "#F9E0E6", "#4A3428", "#D97795"],
  ["haruka", "#DCEBF5", "#2B2B2B", "#3D7EA6"],
  ["yui", "#FFF1CC", "#5A3E2B", "#E8A33D"],
  ["rin", "#E3F1E7", "#1F1F1F", "#4E9F6E"],
  ["aoi", "#E5E4F7", "#2E2A3A", "#6C63B5"],
  ["chiaki", "#F3E7D9", "#3A2C20", "#B07A4A"],
  ["hinata", "#FDE8D7", "#6B4226", "#F08A4B"],
  ["riko", "#DDEFF0", "#222831", "#2C8C99"],
  ["mei", "#F7E1F0", "#3E2B33", "#B65C8E"],
  ["kaede", "#F1EEDB", "#4B3A26", "#8F8A3C"],
  ["yuna", "#E2E9F3", "#262626", "#5470A8"],
];

const skins = ["#F2D3BD", "#EBC6A8", "#E7BFA0", "#F4DCC9"];

function portrait(bg, hair, shirt, variant, skin) {
  const hairShapes = [
    `<path d="M120 170c0-70 40-108 100-108s100 38 100 108c0 18-6 40-14 56-6-60-34-92-86-92s-80 32-86 92c-8-16-14-38-14-56z" fill="${hair}"/>`,
    `<path d="M112 196c-6-86 38-136 108-136s114 50 108 136c-4 40-14 60-22 74l-8-92c-14-30-42-50-78-50s-64 20-78 50l-8 92c-8-14-18-34-22-74z" fill="${hair}"/>`,
    `<path d="M126 150c8-56 46-86 94-86s86 30 94 86c-22-22-52-30-94-30s-72 8-94 30z" fill="${hair}"/>`,
  ];
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 440 560" role="img" aria-label="デモ用イラスト">
  <rect width="440" height="560" fill="${bg}"/>
  <circle cx="360" cy="90" r="46" fill="#ffffff" opacity="0.55"/>
  <circle cx="70" cy="470" r="70" fill="#ffffff" opacity="0.35"/>
  <path d="M60 560c10-110 76-170 160-170s150 60 160 170z" fill="${shirt}"/>
  <rect x="196" y="300" width="48" height="70" rx="20" fill="${skin}"/>
  <ellipse cx="220" cy="210" rx="88" ry="100" fill="${skin}"/>
  ${hairShapes[variant % hairShapes.length]}
  <circle cx="186" cy="218" r="7" fill="#2B2B2B"/>
  <circle cx="254" cy="218" r="7" fill="#2B2B2B"/>
  <path d="M196 262c14 12 34 12 48 0" stroke="#9A5B4A" stroke-width="6" fill="none" stroke-linecap="round"/>
  <ellipse cx="170" cy="248" rx="14" ry="8" fill="#F29C9C" opacity="0.45"/>
  <ellipse cx="270" cy="248" rx="14" ry="8" fill="#F29C9C" opacity="0.45"/>
  <rect x="16" y="16" width="92" height="34" rx="6" fill="#222831" opacity="0.82"/>
  <text x="62" y="39" font-family="Arial, sans-serif" font-size="17" font-weight="700" fill="#ffffff" text-anchor="middle">DEMO</text>
</svg>
`;
}

creators.forEach(([slug, bg, hair, shirt], i) => {
  for (let n = 1; n <= 3; n++) {
    const tint = n === 1 ? bg : n === 2 ? "#F5F7F8" : "#FFFFFF";
    writeFileSync(path.join(out, `${slug}-${n}.svg`), portrait(tint, hair, shirt, i + n, skins[(i + n) % skins.length]));
  }
});

// Neutral avatar for demo customers.
writeFileSync(
  path.join(process.cwd(), "public", "demo", "avatar-user.svg"),
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120"><rect width="120" height="120" fill="#E6EEF0"/><circle cx="60" cy="46" r="22" fill="#9AAFB5"/><path d="M20 112c4-26 20-40 40-40s36 14 40 40z" fill="#9AAFB5"/></svg>\n`,
);
console.log("generated demo images in", out);
