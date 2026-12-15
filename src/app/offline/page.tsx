import type { Metadata } from "next";
import Link from "next/link";
import { CalculatorIcon, CloudOffIcon, ServerIcon } from "lucide-react";
import { RetryButton } from "@/components/pwa";

export const metadata: Metadata = {
  title: "Offline — Cloudian Sizing Tools",
  robots: { index: false, follow: false },
};

// Cached by the service worker on install; shown for pages that were never loaded while offline.

const WORKS = [
  { icon: CalculatorIcon, text: "Size, Expand, Throughput and the Hardware guide, once they have been opened on this device" },
  { icon: ServerIcon, text: "Every result is worked out on your device, so the numbers are the same offline" },
];

export default function OfflinePage() {
  return (
    <main className="mx-auto flex w-full max-w-[1180px] flex-1 items-center justify-center px-4 py-16 sm:px-6">
      <div className="flex w-full max-w-md flex-col gap-5 rounded-2xl border border-border/80 bg-card p-6 shadow-[0_1px_2px_rgb(0_0_0/0.04)]">
        <div className="flex items-center gap-3">
          <span className="inline-flex size-10 items-center justify-center rounded-xl bg-hero text-brand">
            <CloudOffIcon className="size-[18px]" />
          </span>
          <div>
            <h1 className="text-lg font-semibold tracking-[-0.01em]">You&apos;re offline</h1>
            <p className="text-[13px] text-muted-foreground">This page hasn&apos;t been saved on this device yet.</p>
          </div>
        </div>
        <ul className="flex flex-col gap-2.5 text-[13px] leading-[18px]">
          {WORKS.map(({ icon: Icon, text }) => (
            <li key={text} className="flex gap-2.5">
              <Icon className="mt-px size-4 shrink-0 text-brand-ink" />
              {text}
            </li>
          ))}
        </ul>
        <p className="text-[13px] leading-[18px] text-muted-foreground">
          Saving, sharing, opening saved sizings and the MCP tools need a connection.
        </p>
        <div className="flex flex-wrap gap-2">
          <RetryButton />
          <Link
            href="/new"
            className="inline-flex h-10 items-center justify-center rounded-[10px] border border-border bg-card px-4 text-sm font-semibold transition-colors hover:border-primary/40"
          >
            Open the sizer
          </Link>
        </div>
      </div>
    </main>
  );
}
