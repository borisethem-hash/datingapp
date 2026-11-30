import type { MetadataRoute } from "next";

/**
 * Web App Manifest (/manifest.webmanifest) for "Add to Home Screen".
 * Static on purpose (no DB access at build time); the service name matches DEFAULT_SETTINGS.
 */
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "TalkRoom",
    short_name: "TalkRoom",
    description: "電話番号の交換なし・アプリ不要。ブラウザだけで、話したい人と1分から音声通話できるサービスです。",
    lang: "ja",
    dir: "ltr",
    start_url: "/?source=pwa",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#FCFBFF",
    theme_color: "#7357E8",
    categories: ["social", "lifestyle"],
    icons: [{ src: "/icon.svg", sizes: "any", type: "image/svg+xml", purpose: "any" }],
  };
}
