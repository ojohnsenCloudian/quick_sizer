import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { Toaster } from "@/components/ui/sonner";
import { SiteNav } from "@/components/site-nav";
import { TrackView } from "@/components/track-view";
import { FeatureFlagsProvider } from "@/components/feature-flags";
import { getFeatureFlags, getPerfMode } from "@/lib/features";
import { THEME_INIT_SCRIPT } from "@/lib/theme-script";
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
  title: "Quick Sizer — HyperStore Storage Calculator",
  description:
    "Calculate net usable storage for Cloudian HyperStore clusters under Replication or Erasure Coding policies.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const [flags, perfMode] = await Promise.all([getFeatureFlags(), getPerfMode()]);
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
        <FeatureFlagsProvider flags={flags} perfMode={perfMode}>
          <SiteNav />
          <TrackView />
          {children}
        <footer className="mt-auto border-t border-border/50 py-4 text-center text-xs text-muted-foreground">
          &copy; {new Date().getFullYear()} Cloudian, Inc. All rights reserved. Developed by Ole Petter Johnsen.
        </footer>
        <Toaster position="bottom-right" />
        </FeatureFlagsProvider>
      </body>
    </html>
  );
}
