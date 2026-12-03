import type { Metadata } from "next";
import { McpGuide } from "@/components/mcp-guide";

export const metadata: Metadata = {
  title: "MCP server — Quick Sizer",
  description: "Connect Claude, ChatGPT or Claude Code to Quick Sizer and size HyperStore clusters in plain language.",
};

export default function McpPage() {
  return <McpGuide />;
}
