import type { MetadataRoute } from "next";
import { getFeatureFlags } from "@/lib/features";
import { isPathEnabled } from "@/lib/feature-list";

// Rebuilt per request so the app shortcuts follow the calculator switches in admin.
export const dynamic = "force-dynamic";

const SHORTCUTS = [
  { name: "Size a cluster", short_name: "Size", url: "/new", description: "Net usable capacity for a new HyperStore cluster" },
  { name: "Smart Sizer", short_name: "Smart Sizer", url: "/smart", description: "Describe what you need in plain English" },
  { name: "Plan an expansion", short_name: "Expand", url: "/expansion", description: "Add nodes to a cluster you already run" },
  { name: "Size for throughput", short_name: "Throughput", url: "/throughput", description: "Clusters estimated to meet a GB/s target" },
  { name: "Hardware guide", short_name: "Hardware", url: "/hardwarespec", description: "Reference specs for HDD and all-flash nodes" },
];

export default async function manifest(): Promise<MetadataRoute.Manifest> {
  const flags = await getFeatureFlags();
  return {
    id: "/",
    name: "Cloudian HyperStore Quick Sizer",
    short_name: "Quick Sizer",
    description: "Size, expand and plan Cloudian HyperStore clusters: net usable capacity, protection policies and estimated throughput.",
    start_url: "/",
    scope: "/",
    display: "standalone",
    orientation: "any",
    background_color: "#f9fafb",
    theme_color: "#f9fafb",
    categories: ["business", "productivity", "utilities"],
    lang: "en",
    dir: "ltr",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    shortcuts: SHORTCUTS.filter((s) => isPathEnabled(flags, s.url)).map((s) => ({
      ...s,
      icons: [{ src: "/shortcut-96.png", sizes: "96x96", type: "image/png" }],
    })),
  };
}
