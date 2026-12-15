import type { Metadata } from "next";
import { McpGuide } from "@/components/mcp-guide";

export const metadata: Metadata = {
  title: "MCP server — Cloudian Sizing Tools",
  description: "Connect Claude, ChatGPT or Claude Code to Cloudian Sizing Tools and size HyperStore clusters in plain language.",
};

export default function McpPage() {
  return <McpGuide />;
}
