import type { Metadata } from "next";
import { HelpGuide } from "@/components/help-guide";

export const metadata: Metadata = {
  title: "Help — Cloudian Sizing Tools",
  description:
    "How Cloudian Sizing Tools works: the sizer and capacity targets, reading results and throughput estimates, policies, erasure coding, expansion, sharing, units and the app.",
};

export default function HelpPage() {
  return <HelpGuide />;
}
