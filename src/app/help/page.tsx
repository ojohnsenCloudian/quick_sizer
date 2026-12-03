import type { Metadata } from "next";
import { HelpGuide } from "@/components/help-guide";

export const metadata: Metadata = {
  title: "Help — Quick Sizer",
  description: "How Quick Sizer calculates HyperStore capacity: policies, erasure coding schemes, expansion, sharing and units.",
};

export default function HelpPage() {
  return <HelpGuide />;
}
