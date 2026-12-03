"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { BotIcon, CheckIcon, CopyIcon, InfoIcon, MessageSquareIcon, TerminalIcon, UsersIcon } from "lucide-react";
import { calculate, EC_PRESETS } from "@/lib/calculator";
import { computeExpansion, EMPTY_PLAN } from "@/lib/expansion";
import { DEFAULT_QUERY, highlights, planOptions } from "@/lib/planner";
import { cn } from "@/lib/utils";

export const MCP_URL = "https://configurator.storio.dev/api/mcp";

const CLAUDE_CODE_JSON = `{
  "mcpServers": {
    "quick-sizer": {
      "type": "http",
      "url": "${MCP_URL}"
    }
  }
}`;

// ── demo answers, computed with the same engine the MCP server uses ─────────

function fmt(bytes: number) {
  const tb = bytes / 1e12;
  return tb >= 1000 ? `${(tb / 1000).toFixed(2)} PB` : `${Math.round(tb)} TB`;
}

const sizing = calculate({ nodes: 20, drivesPerNode: 45, driveSize: 22, driveSizeUnit: "TB", policyType: "EC_1DC", ecK: 9, ecM: 3 });

const expPlan = { ...EMPTY_PLAN, cNodes: 9, cDrives: 12, cSize: 16, policy: "EC_1DC" as const, ecK: 4, ecM: 2, aNodes: 6, aDrives: 12, aSize: 20 };
const exp = computeExpansion(expPlan);
const expWider = exp.suggested
  ? computeExpansion({ ...expPlan, changeScheme: true, nEcK: exp.suggested.k, nEcM: exp.suggested.m })
  : null;
const expAfter = exp.after?.net ?? 0;

const bestSpare20 = [...EC_PRESETS]
  .filter((s) => s.k + s.m <= 19)
  .sort((a, b) => b.k / (b.k + b.m) - a.k / (a.k + a.m))[0];

const planBest = highlights(planOptions({ ...DEFAULT_QUERY, target: 2, unit: "PB" }));
const planText = planBest
  .map(({ option: o, keys }) => {
    const why = keys.includes("nodes") ? "fewest nodes" : keys.includes("raw") ? "least raw capacity" : "most resilient";
    return `${o.input.nodes} × ${o.model.label} (${o.input.drivesPerNode} × ${o.driveSize} TB) on ${o.scheme.replace("Erasure Coding ", "EC ")} gives ${fmt(o.result.netUsableBytes)} (${why})`;
  })
  .join("; ");

type Tag = "Size" | "Explore" | "Expand" | "Saved";

const TOOLS: {
  name: string;
  tag: Tag;
  chip: string;
  desc: string;
  demo: { prompt: string; args: string; answer: string; bar?: [number, number] };
}[] = [
  {
    name: "calculate_capacity",
    tag: "Size",
    chip: "Size a cluster",
    desc: "Full sizing: nodes, drives/node, drive size and a policy in; raw, post-policy and net usable capacity out. Uneven multi-DC counts return the nearest valid counts.",
    demo: {
      prompt: "Calculate 20 nodes × 45 drives × 22 TB with EC 9+3",
      args: "nodes=20, drivesPerNode=45, driveSize=22, policyType=EC_1DC, ecK=9, ecM=3",
      answer: `${fmt(sizing.rawBytes)} raw → ${fmt(sizing.policyUsableBytes)} after EC 9+3 (${Math.round(sizing.efficiency * 100)}%) → ${fmt(sizing.netUsableBytes)} net usable at the 90% stop-write threshold.`,
      bar: [sizing.efficiency * 90, sizing.efficiency * 10],
    },
  },
  {
    name: "size_to_target",
    tag: "Size",
    chip: "Size to a target",
    desc: "Give a usable-capacity target and the number of sites; get the best hardware, node count and protection to reach it (fewest nodes, least raw, most resilient), each with a link into the sizer.",
    demo: {
      prompt: "I need 2 PB usable in one data center. What should I buy?",
      args: "targetCapacity=2, targetUnit=PB, dcCount=1",
      answer: `${planText}. All keep a spare node for rebuilds.`,
    },
  },
  {
    name: "list_policies",
    tag: "Explore",
    chip: "List policies",
    desc: "Protection policies available for a number of data centers and nodes, with valid node counts when they don't split evenly.",
    demo: {
      prompt: "What policies are available for 2 DCs and 12 nodes?",
      args: "dcCount=2, nodes=12",
      answer:
        "12 nodes split evenly, 6 per DC. Two options: Replication across both sites (1+1 copies, 50% usable; 2+1 gives 25% because the 2-copy site fills first) and EC Replicated (a full stripe in each DC; 3+2 or 4+2 fit with 6 nodes per site, up to 33% usable).",
    },
  },
  {
    name: "list_ec_schemes",
    tag: "Explore",
    chip: "EC schemes",
    desc: "Supported k+m schemes for a policy and node count, with efficiency, minimum nodes and fault tolerance.",
    demo: {
      prompt: "What EC schemes can I use with 20 nodes in a single DC?",
      args: "policyType=EC_1DC, nodes=20",
      answer: `All ${EC_PRESETS.length} presets fit. Most efficient with a spare node: ${bestSpare20.label} (${Math.round((bestSpare20.k / (bestSpare20.k + bestSpare20.m)) * 100)}% usable, tolerates ${bestSpare20.m} failures). 8+4 and 12+4 trade efficiency for tolerating 4 failures.`,
    },
  },
  {
    name: "calculate_expansion",
    tag: "Expand",
    chip: "Plan an expansion",
    desc: "Describe the current cluster (or load a saved code), the nodes to add and optionally a wider EC scheme. Returns the gain, before/after capacity, planning notes and a link to the plan.",
    demo: {
      prompt: "We run 9 nodes × 12 × 16 TB on EC 4+2. What do we gain by adding 6 nodes with 20 TB drives?",
      args: "currentNodes=9, currentDrivesPerNode=12, currentDriveSize=16, ecK=4, ecM=2, addNodes=6, addDriveSize=20",
      answer:
        `+${fmt(exp.gain)} net usable (${fmt(exp.before?.netUsableBytes ?? 0)} → ${fmt(expAfter)}).` +
        (exp.suggested && expWider
          ? ` With ${exp.totalNodes} nodes you could move to ${exp.suggested.label} for another ${fmt(expWider.schemeGain)}; existing data needs re-protection to realise that.`
          : ""),
      bar: expAfter ? [(exp.existingNet / expAfter) * 100, (exp.addedNet / expAfter) * 100] : undefined,
    },
  },
  {
    name: "get_saved_sizing",
    tag: "Saved",
    chip: "Open saved",
    desc: "Retrieve a saved configuration by its 6-digit share or edit code.",
    demo: {
      prompt: "Open sizing code 482913",
      args: "code=482913",
      answer: "Prod S3 cluster: 12 nodes × 12 × 16 TB, EC 8+4 in one DC. Net usable 1.38 PB. Notes: planned expansion Q3 2027.",
    },
  },
];

// ── clients ──────────────────────────────────────────────────────────────────

const B = ({ children }: { children: React.ReactNode }) => <strong className="font-semibold text-foreground">{children}</strong>;

type Step = { body: React.ReactNode; url?: boolean };

const CLIENTS: {
  key: string;
  name: string;
  sub: string;
  icon: React.ComponentType<{ className?: string }>;
  time: string;
  steps?: Step[];
  code?: boolean;
  note: string;
}[] = [
  {
    key: "claude",
    name: "Claude",
    sub: "claude.ai · Settings → Integrations",
    icon: MessageSquareIcon,
    time: "About a minute",
    steps: [
      { body: <>Open <B>claude.ai</B> and go to <B>Settings → Integrations</B>.</> },
      { body: <>Click <B>Add integration</B> and choose <B>MCP Server</B>.</> },
      { body: <>Paste the server URL and click <B>Connect</B>:</>, url: true },
      { body: <>A sign-in popup appears; click through to authorize.</> },
    ],
    note: "Quick Sizer auto-approves all connections; no account is required.",
  },
  {
    key: "cowork",
    name: "Claude Cowork",
    sub: "Workspace connectors",
    icon: UsersIcon,
    time: "About a minute",
    steps: [
      { body: <>Open your Cowork workspace and go to <B>Settings → Connectors</B>.</> },
      { body: <>Add a new MCP connector with the URL:</>, url: true },
      { body: <>Complete the OAuth sign-in flow.</> },
    ],
    note: "Once connected, the tools are available to every member of the workspace.",
  },
  {
    key: "chatgpt",
    name: "ChatGPT",
    sub: "Desktop app · Connectors",
    icon: BotIcon,
    time: "About a minute",
    steps: [
      { body: <>Open the <B>ChatGPT desktop app</B>, click your profile icon → <B>Settings</B>.</> },
      { body: <>Go to <B>Connectors</B> and click <B>Add custom connector</B>.</> },
      { body: <>Enter the server URL and click <B>Save</B>:</>, url: true },
      { body: <>Complete the OAuth authorization prompt.</> },
    ],
    note: "The Quick Sizer tools are then available in any new ChatGPT conversation.",
  },
  {
    key: "code",
    name: "Claude Code",
    sub: "CLI · settings.json",
    icon: TerminalIcon,
    time: "Copy, paste, restart",
    code: true,
    note: "Use the global settings file to make the tools available in every project.",
  },
];

// ── helpers ──────────────────────────────────────────────────────────────────

/** Copy text and flip a "copied" flag for a moment. */
function useCopy() {
  const [copied, setCopied] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const copy = (text: string, key: string) => {
    navigator.clipboard?.writeText(text).catch(() => {});
    setCopied(key);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setCopied(null), 1600);
  };
  return { copied, copy };
}

function SectionHead({ title, aside }: { title: string; aside: string }) {
  return (
    <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
      <h2 className="whitespace-nowrap text-[22px] font-semibold tracking-[-0.02em]">{title}</h2>
      <span className="text-[13px] text-muted-foreground">{aside}</span>
    </div>
  );
}

// ── page ─────────────────────────────────────────────────────────────────────

export function McpGuide() {
  const [tool, setTool] = useState(0);
  const [client, setClient] = useState(CLIENTS[0].key);
  const { copied, copy } = useCopy();
  const demoRef = useRef<HTMLDivElement>(null);
  const t = TOOLS[tool];
  const cl = CLIENTS.find((c) => c.key === client) ?? CLIENTS[0];

  return (
    <main className="mx-auto flex w-full max-w-[1120px] flex-1 flex-col gap-12 px-4 pb-[72px] pt-6 text-sm sm:px-6">
      {/* Hero */}
      <section className="grid grid-cols-1 items-center gap-12 lg:grid-cols-[minmax(0,1fr)_440px]">
        <div>
          <h2 className="text-[28px] font-semibold leading-[1.15] tracking-[-0.025em] text-balance">
            Size clusters from inside your AI assistant.
          </h2>
          <p className="mt-3 max-w-[520px] text-base text-pretty text-muted-foreground">
            Quick Sizer exposes a Model Context Protocol server. Connect it once to Claude, ChatGPT or Claude Code and ask
            for capacity in plain language. Same engine, same numbers as the browser tool.
          </p>
          <div className="mt-[22px] flex max-w-[520px] flex-col gap-2">
            <div className="text-xs font-semibold uppercase tracking-[.06em] text-muted-foreground">
              Server URL · one for every client
            </div>
            <div className="flex items-center gap-1.5 rounded-xl border border-border bg-card py-1.5 pl-3.5 pr-1.5 shadow-[0_1px_2px_rgb(0_0_0/0.04)]">
              <span className="min-w-0 flex-1 truncate font-mono text-sm">{MCP_URL}</span>
              <button
                type="button"
                onClick={() => copy(MCP_URL, "hero")}
                className={cn(
                  "inline-flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg px-3 text-[13px] font-semibold transition-colors",
                  copied === "hero" ? "bg-brand text-foreground" : "bg-primary text-primary-foreground hover:bg-primary/85"
                )}
              >
                {copied === "hero" ? <CheckIcon className="size-3.5" strokeWidth={2.5} /> : <CopyIcon className="size-3.5" strokeWidth={2.5} />}
                {copied === "hero" ? "Copied" : "Copy URL"}
              </button>
            </div>
            <div className="text-xs text-muted-foreground">No account needed. The sign-in popup auto-approves every connection.</div>
          </div>
        </div>

        {/* Chat demo */}
        <div
          ref={demoRef}
          className="flex scroll-mt-20 flex-col gap-3 rounded-[18px] bg-foreground p-[18px] text-white shadow-[0_24px_48px_-20px_rgb(31_42_68/0.5)]"
        >
          <div className="flex items-center gap-2 text-xs text-white/55">
            <span className="size-2 rounded-full bg-brand" />
            quick-sizer connected
            <span className="ml-auto font-mono">{t.name}</span>
          </div>
          <div className="max-w-[85%] self-end rounded-[14px_14px_4px_14px] bg-white/12 px-3.5 py-2.5">{t.demo.prompt}</div>
          <div
            key={tool}
            className="flex max-w-[92%] flex-col gap-2.5 self-start rounded-[14px_14px_14px_4px] border border-white/8 bg-white/6 px-3.5 py-3 animate-in fade-in-0 slide-in-from-bottom-1 duration-300"
          >
            <div className="flex items-start gap-2 font-mono text-[11px] leading-4 text-white/55">
              <CheckIcon className="mt-0.5 size-3 shrink-0 text-brand" strokeWidth={2.5} />
              <span className="min-w-0 break-words">
                {t.name}({t.demo.args})
              </span>
            </div>
            <div className="text-white/90">{t.demo.answer}</div>
            {t.demo.bar && (
              <div className="flex h-2 overflow-hidden rounded-full bg-white/10">
                <div className="bg-brand" style={{ width: `${t.demo.bar[0]}%` }} />
                <div className="bg-brand/40" style={{ width: `${t.demo.bar[1]}%` }} />
              </div>
            )}
          </div>
          <div className="mt-1 flex flex-wrap gap-1.5">
            {TOOLS.map((x, i) => (
              <button
                key={x.name}
                type="button"
                onClick={() => setTool(i)}
                aria-pressed={tool === i}
                className={cn(
                  "h-[26px] whitespace-nowrap rounded-full border px-2.5 text-xs font-medium transition-colors",
                  tool === i ? "border-brand bg-brand/20 text-white" : "border-white/15 text-white/70 hover:text-white"
                )}
              >
                {x.chip}
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* Connect */}
      <section className="flex flex-col gap-4">
        <SectionHead title="Connect" aside="Pick your client; the URL is the same everywhere." />
        <div className="grid grid-cols-1 items-start gap-4 md:grid-cols-[260px_minmax(0,1fr)]">
          <div className="grid grid-cols-2 gap-1 md:flex md:flex-col" role="tablist" aria-label="MCP client">
            {CLIENTS.map((c) => {
              const sel = c.key === client;
              const Icon = c.icon;
              return (
                <button
                  key={c.key}
                  type="button"
                  role="tab"
                  aria-selected={sel}
                  onClick={() => setClient(c.key)}
                  className={cn(
                    "flex items-center gap-3 rounded-xl border-[1.5px] px-3.5 py-3 text-left transition-colors",
                    sel ? "border-primary bg-primary/5" : "border-border bg-card hover:border-[oklch(0.8_0.01_255)]"
                  )}
                >
                  <span
                    className={cn(
                      "inline-flex size-[34px] shrink-0 items-center justify-center rounded-[9px]",
                      sel ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground"
                    )}
                  >
                    <Icon className="size-[17px]" />
                  </span>
                  <span className="flex min-w-0 flex-col gap-px">
                    <span className="truncate font-semibold">{c.name}</span>
                    <span className="truncate text-xs text-muted-foreground">{c.sub}</span>
                  </span>
                </button>
              );
            })}
          </div>

          <div
            key={cl.key}
            role="tabpanel"
            className="flex flex-col gap-[18px] rounded-2xl border border-border/80 bg-card px-6 py-[22px] shadow-[0_1px_2px_rgb(0_0_0/0.04)] animate-in fade-in-0 slide-in-from-bottom-1"
          >
            <div className="flex items-center justify-between gap-3">
              <h3 className="text-base font-semibold">Connect {cl.name}</h3>
              <span className="whitespace-nowrap text-xs text-muted-foreground">{cl.time}</span>
            </div>
            {cl.steps && (
              <ol className="flex flex-col gap-3.5">
                {cl.steps.map((st, i) => (
                  <li key={i} className="flex items-start gap-3.5">
                    <span className="inline-flex size-[26px] shrink-0 items-center justify-center rounded-full bg-primary text-xs font-bold text-primary-foreground">
                      {i + 1}
                    </span>
                    <div className="flex min-w-0 flex-1 flex-col gap-2 pt-[3px] text-[oklch(0.35_0.03_255)]">
                      <span>{st.body}</span>
                      {st.url && (
                        <div className="flex items-center gap-1.5 rounded-[10px] border border-border bg-background py-1 pl-3 pr-1">
                          <span className="min-w-0 flex-1 truncate font-mono text-[13px]">{MCP_URL}</span>
                          <button
                            type="button"
                            onClick={() => copy(MCP_URL, `step-${cl.key}`)}
                            className="h-7 rounded-[7px] bg-primary px-2.5 text-xs font-semibold text-primary-foreground transition-colors hover:bg-primary/85"
                          >
                            {copied === `step-${cl.key}` ? "Copied" : "Copy"}
                          </button>
                        </div>
                      )}
                    </div>
                  </li>
                ))}
              </ol>
            )}
            {cl.code && (
              <>
                <p className="text-[oklch(0.35_0.03_255)]">
                  Add the server to your project&apos;s <strong>.claude/settings.json</strong>, or to your global Claude Code
                  settings for every project:
                </p>
                <div className="relative">
                  <pre className="overflow-x-auto rounded-xl bg-foreground px-[18px] py-4 font-mono text-[12.5px] leading-[1.6] text-[#e8ebf2]">
                    {CLAUDE_CODE_JSON}
                  </pre>
                  <button
                    type="button"
                    onClick={() => copy(CLAUDE_CODE_JSON, "json")}
                    className="absolute right-2.5 top-2.5 h-7 rounded-[7px] border border-white/15 bg-white/8 px-2.5 text-xs font-semibold text-white transition-colors hover:bg-white/15"
                  >
                    {copied === "json" ? "Copied" : "Copy"}
                  </button>
                </div>
                <p className="text-[oklch(0.35_0.03_255)]">
                  Restart Claude Code after saving. The Quick Sizer tools appear alongside your other MCP tools.
                </p>
              </>
            )}
            <div className="flex gap-2.5 rounded-[10px] border border-brand/40 bg-brand/10 px-3 py-2.5 text-[13px] leading-[18px] text-[oklch(0.35_0.03_255)]">
              <InfoIcon className="mt-0.5 size-3.5 shrink-0 text-[oklch(0.45_0.12_124)]" />
              <span className="flex-1">{cl.note}</span>
            </div>
          </div>
        </div>
      </section>

      {/* Tools */}
      <section className="flex flex-col gap-4">
        <SectionHead title="Tools the assistant can call" aside="Click a tool to see it in the chat above" />
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {TOOLS.map((x, i) => (
            <button
              key={x.name}
              type="button"
              onClick={() => {
                setTool(i);
                demoRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
              }}
              className={cn(
                "flex flex-col gap-2.5 rounded-[14px] border-[1.5px] px-[18px] py-4 text-left transition-colors",
                tool === i ? "border-primary bg-primary/[0.04]" : "border-border bg-card hover:border-[oklch(0.8_0.01_255)]"
              )}
            >
              <div className="flex items-center justify-between gap-2.5">
                <code className="rounded-md bg-muted px-2 py-[3px] font-mono text-[13px] font-semibold">{x.name}</code>
                <span
                  className={cn(
                    "whitespace-nowrap text-[11px] font-semibold uppercase tracking-[.05em]",
                    x.tag === "Size" || x.tag === "Expand" ? "text-[oklch(0.45_0.12_124)]" : "text-muted-foreground"
                  )}
                >
                  {x.tag}
                </span>
              </div>
              <div className="text-[13px] leading-[18px] text-pretty text-[oklch(0.35_0.03_255)]">{x.desc}</div>
              <div className="text-[13px] italic text-muted-foreground">“{x.demo.prompt}”</div>
            </button>
          ))}
          <Link
            href="/new"
            className="flex flex-col justify-center gap-1.5 rounded-[14px] border-[1.5px] border-dashed border-[oklch(0.8_0.01_255)] px-[18px] py-4 transition-colors hover:border-primary"
          >
            <span className="font-semibold">Prefer clicking?</span>
            <span className="text-[13px] text-muted-foreground">
              Everything these tools do is also in the browser sizer, with charts. Open the sizer →
            </span>
          </Link>
        </div>
      </section>
    </main>
  );
}
