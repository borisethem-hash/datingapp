import type { Metadata, Viewport } from "next";
import { Noto_Sans_JP, Zen_Maru_Gothic } from "next/font/google";
import "./globals.css";
import { Toaster } from "@/components/ui/sonner";
import { AppConfigProvider } from "@/components/providers/app-config";
import { ServiceWorkerRegistrar } from "@/components/pwa/service-worker-registrar";
import { getClientConfig } from "@/server/client-config";
import { getSettings } from "@/server/services/settings";
import { getEnv } from "@/server/env";

const noto = Noto_Sans_JP({
  variable: "--font-noto-sans-jp",
  weight: ["400", "500", "700"],
  subsets: ["latin"],
  display: "swap",
  preload: false,
});

/** Rounded, friendly Japanese display face for headings and the wordmark. */
const zenMaru = Zen_Maru_Gothic({
  variable: "--font-zen-maru",
  weight: ["500", "700"],
  subsets: ["latin"],
  display: "swap",
  preload: false,
});

/**
 * Every screen depends on the request session and live database state (see next.config.ts), so
 * nothing is prerendered at build time. This also keeps `next build` from needing database access.
 */
export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const settings = await getSettings();
  const env = getEnv();
  const description = `${settings.tagline} 電話番号の交換なし・アプリ不要。スマートフォンのブラウザだけで、話したい人と1分から音声通話できるサービスです。`;
  return {
    metadataBase: new URL(env.appUrl),
    title: { default: `${settings.serviceName} | ${settings.tagline}`, template: `%s | ${settings.serviceName}` },
    description,
    applicationName: settings.serviceName,
    manifest: "/manifest.webmanifest",
    appleWebApp: { capable: true, title: settings.serviceName, statusBarStyle: "default" },
    formatDetection: { telephone: false, email: false, address: false },
    openGraph: { type: "website", locale: "ja_JP", siteName: settings.serviceName, title: settings.serviceName, description },
    twitter: { card: "summary_large_image", title: settings.serviceName, description },
    robots: env.demoMode ? { index: false, follow: false } : undefined,
  };
}

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#EE5A82",
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const [config, settings] = await Promise.all([getClientConfig(), getSettings()]);
  const brandStyle = { "--brand": settings.brandColor, "--highlight": settings.accentColor } as React.CSSProperties;
  return (
    <html lang="ja" className={`${noto.variable} ${zenMaru.variable} h-full`} style={brandStyle}>
      <body className="min-h-full bg-background">
        <AppConfigProvider value={config}>
          {children}
          <Toaster />
          <ServiceWorkerRegistrar />
        </AppConfigProvider>
      </body>
    </html>
  );
}
