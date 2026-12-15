import type { Metadata } from "next";
import { HelpGuide } from "@/components/help-guide";

export const metadata: Metadata = {
  title: "Help — Quick Sizer",
  description:
    "How Quick Sizer works: the sizer and capacity targets, reading results and throughput estimates, policies, erasure coding, expansion, sharing, units and the app.",
};

export default function HelpPage() {
  return <HelpGuide />;
}
