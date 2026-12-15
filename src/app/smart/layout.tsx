import type { Metadata } from "next";
import { requireFeature } from "@/lib/features";

export const metadata: Metadata = {
  title: "Smart Sizer — Cloudian Sizing Tools",
  description: "Describe a HyperStore sizing in plain English and get the cluster: capacity, expansion, throughput and hardware.",
};

// Switched on and off in /admin; when off, /smart returns 404.
export default async function Layout({ children }: { children: React.ReactNode }) {
  await requireFeature("smart");
  return children;
}
