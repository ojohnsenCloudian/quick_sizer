import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { Toaster } from "@/components/ui/sonner";
import { SiteNav } from "@/components/site-nav";
import { TrackView } from "@/components/track-view";
import { FeatureFlagsProvider } from "@/components/feature-flags";
import { getBetaFlags, getFeatureFlags, getPerfMode } from "@/lib/features";
import { THEME_COLORS, THEME_INIT_SCRIPT } from "@/lib/theme-script";
import { InstallAppButton, OfflineNotice, PwaRegister } from "@/components/pwa";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Cloudian Sizing Tools — HyperStore Storage Calculator",
  applicationName: "Cloudian Sizing Tools",
  appleWebApp: { capable: true, title: "Sizing Tools", statusBarStyle: "default" },
  formatDetection: { telephone: false },
  description:
    "Calculate net usable storage for Cloudian HyperStore clusters under Replication or Erasure Coding policies.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: THEME_COLORS.light },
    { media: "(prefers-color-scheme: dark)", color: THEME_COLORS.dark },
  ],
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const [flags, beta, perfMode] = await Promise.all([getFeatureFlags(), getBetaFlags(), getPerfMode()]);
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} h-full scroll-smooth antialiased`}
      data-theme="light"
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body className="min-h-full flex flex-col">
        <FeatureFlagsProvider flags={flags} beta={beta} perfMode={perfMode}>
          <SiteNav />
          <TrackView />
          {children}
        <footer className="mt-auto flex flex-wrap items-center justify-center gap-x-4 gap-y-2 border-t border-border/50 px-4 py-4 text-center text-xs text-muted-foreground">
          <span>&copy; {new Date().getFullYear()} Cloudian, Inc. All rights reserved. Developed by Ole Petter Johnsen.</span>
          <InstallAppButton />
        </footer>
        <Toaster position="bottom-right" />
        <PwaRegister />
        <OfflineNotice />
        </FeatureFlagsProvider>
      </body>
    </html>
  );
}
