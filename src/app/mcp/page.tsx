import Link from "next/link";
import {
  ArrowLeftIcon,
  PlugIcon,
  TerminalIcon,
  UsersIcon,
  MessageSquareIcon,
  ZapIcon,
  InfoIcon,
  BotIcon,
} from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { buttonVariants } from "@/components/ui/button";

const MCP_URL = "https://configurator.storio.dev/api/mcp";

const TOOLS = [
  {
    name: "calculate_capacity",
    desc: "Run a full sizing calculation. Pass nodes, drives/node, drive size, and a policy — get back raw, post-policy, and net usable capacity.",
    example: '"Calculate 20 nodes × 45 drives × 22 TB with EC 9+3"',
  },
  {
    name: "list_policies",
    desc: "List the protection policies available for a given number of data centers and nodes.",
    example: '"What policies are available for 2 DCs and 12 nodes?"',
  },
  {
    name: "list_ec_schemes",
    desc: "List the supported EC k+m schemes for a policy type and node count, with efficiency and fault tolerance.",
    example: '"What EC schemes can I use with 20 nodes in a single DC?"',
  },
  {
    name: "get_saved_sizing",
    desc: "Retrieve a previously saved configuration by its 6-digit share or edit code.",
    example: '"Open sizing code 123456"',
  },
];

function InfoBox({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex gap-3 rounded-lg border border-brand/30 bg-brand/8 p-4 text-sm">
      <InfoIcon className="mt-0.5 size-4 shrink-0 text-brand" />
      <div className="text-foreground/80">{children}</div>
    </div>
  );
}

function CodeBlock({ children }: { children: string }) {
  return (
    <pre className="overflow-x-auto rounded-lg border bg-muted/40 px-4 py-3 text-xs leading-relaxed font-mono">
      {children}
    </pre>
  );
}

function StepBadge({ n }: { n: number }) {
  return (
    <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-primary text-xs font-bold text-primary-foreground">
      {n}
    </span>
  );
}

export default function McpPage() {
  return (
    <main className="mx-auto w-full max-w-4xl flex-1 px-4 py-6 sm:px-6 sm:py-10">
      {/* Header */}
      <div className="mb-8 flex flex-wrap items-center justify-between gap-4">
        <div>
          <Link
            href="/"
            className="mb-3 flex items-center gap-1.5 text-sm text-muted-foreground transition-colors hover:text-foreground"
          >
            <ArrowLeftIcon className="size-3.5" />
            Back
          </Link>
          <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
            MCP Server
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Connect the Quick Sizer to Claude Chat, Claude Cowork, ChatGPT, and Claude Code.
          </p>
        </div>
        <Link href="/new" className={buttonVariants()}>Open Sizer</Link>
      </div>

      <div className="space-y-10">

        {/* What is it */}
        <section>
          <h2 className="mb-3 text-xl font-bold tracking-tight">What is the MCP server?</h2>
          <p className="text-sm text-muted-foreground leading-relaxed">
            Quick Sizer exposes a{" "}
            <strong className="text-foreground">Model Context Protocol (MCP) server</strong>{" "}
            that lets Claude or ChatGPT calculate Cloudian HyperStore storage capacity on your behalf — directly
            inside a conversation. Once connected, you can ask things like{" "}
            <em>"size a 20-node cluster with EC 9+3"</em> and get an instant answer without
            opening the browser tool.
          </p>
          <div className="mt-4">
            <InfoBox>
              The server URL is <strong>{MCP_URL}</strong>. Use this URL in all three
              connection methods below.
            </InfoBox>
          </div>
        </section>

        {/* Claude Chat */}
        <section>
          <div className="mb-4 flex items-center gap-2">
            <MessageSquareIcon className="size-5 text-brand" />
            <h2 className="text-xl font-bold tracking-tight">Claude Chat (claude.ai)</h2>
          </div>
          <Card>
            <CardContent className="pt-5 space-y-4">
              <ol className="space-y-4 text-sm">
                <li className="flex items-start gap-3">
                  <StepBadge n={1} />
                  <span className="text-muted-foreground pt-0.5">
                    Open <strong className="text-foreground">claude.ai</strong> and go to{" "}
                    <strong className="text-foreground">Settings → Integrations</strong>.
                  </span>
                </li>
                <li className="flex items-start gap-3">
                  <StepBadge n={2} />
                  <span className="text-muted-foreground pt-0.5">
                    Click <strong className="text-foreground">Add integration</strong> and choose{" "}
                    <strong className="text-foreground">MCP Server</strong>.
                  </span>
                </li>
                <li className="flex items-start gap-3">
                  <StepBadge n={3} />
                  <div className="flex-1 pt-0.5">
                    <span className="text-muted-foreground">
                      Paste the server URL and click <strong className="text-foreground">Connect</strong>:
                    </span>
                    <CodeBlock>{MCP_URL}</CodeBlock>
                  </div>
                </li>
                <li className="flex items-start gap-3">
                  <StepBadge n={4} />
                  <span className="text-muted-foreground pt-0.5">
                    A sign-in popup will appear — click through to authorize. Quick Sizer
                    auto-approves all connections; no account is required.
                  </span>
                </li>
              </ol>
            </CardContent>
          </Card>
        </section>

        {/* Claude Cowork */}
        <section>
          <div className="mb-4 flex items-center gap-2">
            <UsersIcon className="size-5 text-brand" />
            <h2 className="text-xl font-bold tracking-tight">Claude Cowork</h2>
          </div>
          <Card>
            <CardContent className="pt-5 space-y-4">
              <ol className="space-y-4 text-sm">
                <li className="flex items-start gap-3">
                  <StepBadge n={1} />
                  <span className="text-muted-foreground pt-0.5">
                    Open your Cowork workspace and go to{" "}
                    <strong className="text-foreground">Settings → Connectors</strong>.
                  </span>
                </li>
                <li className="flex items-start gap-3">
                  <StepBadge n={2} />
                  <div className="flex-1 pt-0.5">
                    <span className="text-muted-foreground">
                      Add a new MCP connector with the URL:
                    </span>
                    <CodeBlock>{MCP_URL}</CodeBlock>
                  </div>
                </li>
                <li className="flex items-start gap-3">
                  <StepBadge n={3} />
                  <span className="text-muted-foreground pt-0.5">
                    Complete the OAuth sign-in flow. The connector is then available to
                    all members of your workspace.
                  </span>
                </li>
              </ol>
            </CardContent>
          </Card>
        </section>

        {/* ChatGPT */}
        <section>
          <div className="mb-4 flex items-center gap-2">
            <BotIcon className="size-5 text-brand" />
            <h2 className="text-xl font-bold tracking-tight">ChatGPT (desktop app)</h2>
          </div>
          <Card>
            <CardContent className="pt-5 space-y-4">
              <ol className="space-y-4 text-sm">
                <li className="flex items-start gap-3">
                  <StepBadge n={1} />
                  <span className="text-muted-foreground pt-0.5">
                    Open the <strong className="text-foreground">ChatGPT desktop app</strong> and click
                    your profile icon → <strong className="text-foreground">Settings</strong>.
                  </span>
                </li>
                <li className="flex items-start gap-3">
                  <StepBadge n={2} />
                  <span className="text-muted-foreground pt-0.5">
                    Go to <strong className="text-foreground">Connectors</strong> and click{" "}
                    <strong className="text-foreground">Add custom connector</strong>.
                  </span>
                </li>
                <li className="flex items-start gap-3">
                  <StepBadge n={3} />
                  <div className="flex-1 pt-0.5">
                    <span className="text-muted-foreground">
                      Enter the server URL and click <strong className="text-foreground">Save</strong>:
                    </span>
                    <CodeBlock>{MCP_URL}</CodeBlock>
                  </div>
                </li>
                <li className="flex items-start gap-3">
                  <StepBadge n={4} />
                  <span className="text-muted-foreground pt-0.5">
                    Complete the OAuth authorization prompt. The Quick Sizer tools will then be
                    available in any new ChatGPT conversation.
                  </span>
                </li>
              </ol>
            </CardContent>
          </Card>
        </section>

        {/* Claude Code */}
        <section>
          <div className="mb-4 flex items-center gap-2">
            <TerminalIcon className="size-5 text-brand" />
            <h2 className="text-xl font-bold tracking-tight">Claude Code (CLI)</h2>
          </div>
          <Card>
            <CardContent className="pt-5 space-y-4 text-sm">
              <p className="text-muted-foreground">
                Add the server to your project&apos;s{" "}
                <strong className="text-foreground">.claude/settings.json</strong> (or your global
                Claude Code settings for access in all projects):
              </p>
              <CodeBlock>{`{
  "mcpServers": {
    "quick-sizer": {
      "type": "http",
      "url": "${MCP_URL}"
    }
  }
}`}</CodeBlock>
              <p className="text-muted-foreground">
                Restart Claude Code after saving. The four Quick Sizer tools will appear
                alongside your other MCP tools.
              </p>
            </CardContent>
          </Card>
        </section>

        {/* Available tools */}
        <section>
          <div className="mb-4 flex items-center gap-2">
            <ZapIcon className="size-5 text-brand" />
            <h2 className="text-xl font-bold tracking-tight">Available Tools</h2>
          </div>
          <div className="overflow-hidden rounded-xl border">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b bg-muted/40 text-xs text-muted-foreground">
                  <th className="px-4 py-2.5 text-left font-medium">Tool</th>
                  <th className="px-4 py-2.5 text-left font-medium">Description</th>
                  <th className="px-4 py-2.5 text-left font-medium hidden md:table-cell">Example prompt</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {TOOLS.map((t) => (
                  <tr key={t.name} className="hover:bg-muted/20">
                    <td className="px-4 py-3 align-top">
                      <code className="rounded bg-muted px-1.5 py-0.5 text-xs font-mono">
                        {t.name}
                      </code>
                    </td>
                    <td className="px-4 py-3 align-top text-muted-foreground">{t.desc}</td>
                    <td className="px-4 py-3 align-top text-muted-foreground hidden md:table-cell italic">
                      {t.example}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* Bottom CTA */}
        <div className="flex items-center justify-center gap-3 pb-4">
          <Link href="/new" className={buttonVariants({ size: "lg" })}>
            Open Sizer
          </Link>
          <Link href="/help" className={buttonVariants({ variant: "outline", size: "lg" })}>
            Help &amp; Docs
          </Link>
        </div>

      </div>
    </main>
  );
}
