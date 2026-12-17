"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowLeftRightIcon,
  ArrowRightIcon,
  CalculatorIcon,
  Trash2Icon,
  DownloadIcon,
  DropletsIcon,
  GaugeIcon,
  HardDriveIcon,
  InfoIcon,
  Link2Icon,
  MessageSquareTextIcon,
  PlugIcon,
  ServerIcon,
  ShieldHalfIcon,
  TrendingUpIcon,
  TriangleAlertIcon,
  WifiOffIcon,
} from "lucide-react";
import {
  availableEcSchemes,
  calculate,
  EC_DISTRIBUTED_4DC_PRESETS,
  EC_DISTRIBUTED_PRESETS,
  EC_PRESETS,
  STOPWRITE_THRESHOLD_PCT,
} from "@/lib/calculator";
import { computeExpansion, EMPTY_PLAN } from "@/lib/expansion";
import { PERF_DISCLAIMER } from "@/lib/performance";
import { isPathEnabled } from "@/lib/feature-list";
import { cn } from "@/lib/utils";
import { useBeta, useFeatures, useIsBeta, usePerfMode } from "@/components/feature-flags";
import { BetaBadge } from "@/components/beta-badge";

const TOC = [
  ["getting-started", "Getting started"],
  ["sizer", "Using the sizer"],
  ["results", "Reading the results"],
  ["calculation", "How capacity is calculated"],
  ["policies", "Protection policies"],
  ["ec-schemes", "Erasure coding schemes"],
  ["expansion", "Expanding a cluster"],
  ["deletion", "Deletion rate"],
  ["save-share", "Saving & sharing"],
  ["units", "TB vs TiB"],
  ["app", "App, offline & theme"],
] as const;

const BODY = "text-ink-soft";
const STOP_PCT = Math.round(STOPWRITE_THRESHOLD_PCT * 100);

function fmtTb(tb: number) {
  return tb >= 1000 ? `${(tb / 1000).toFixed(2)} PB` : `${tb.toFixed(1)} TB`;
}

const toNum = (v: string) => Math.max(0, Number(v) || 0);

// ── small building blocks ────────────────────────────────────────────────────

function Section({ id, title, beta, intro, children }: { id: string; title: string; beta?: boolean; intro?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section id={id} className="flex scroll-mt-[72px] flex-col gap-3.5">
      <h2 className="flex items-center gap-2.5 text-2xl font-semibold tracking-[-0.02em]">
        {title}
        {beta && <BetaBadge className="text-[11px]" />}
      </h2>
      {intro && <p className={cn("max-w-[640px] text-[15px] leading-[23px]", BODY)}>{intro}</p>}
      {children}
    </section>
  );
}

function Callout({ tone = "info", children }: { tone?: "info" | "warn"; children: React.ReactNode }) {
  const Icon = tone === "info" ? InfoIcon : TriangleAlertIcon;
  return (
    <div
      className={cn(
        "flex gap-2.5 rounded-xl border px-3.5 py-3 text-[13px] leading-[18px]",
        BODY,
        tone === "info" ? "border-brand/40 bg-brand/8" : "border-amber-500/40 bg-amber-500/8"
      )}
    >
      <Icon className={cn("mt-0.5 size-3.5 shrink-0", tone === "info" ? "text-brand-ink" : "text-amber-600 dark:text-amber-400")} />
      <span>{children}</span>
    </div>
  );
}

function StepCards({ steps, cols, highlight }: { steps: [string, string][]; cols: string; highlight?: number }) {
  return (
    <div className={cn("grid grid-cols-1 gap-2.5 sm:grid-cols-2", cols)}>
      {steps.map(([title, text], i) => (
        <div key={title} className="flex flex-col gap-2 rounded-[14px] border border-border/80 bg-card px-4 py-3.5">
          <div className="flex items-center gap-2">
            <span
              className={cn(
                "inline-flex size-6 shrink-0 items-center justify-center rounded-full text-[11px] font-bold",
                i === highlight ? "bg-brand text-brand-foreground" : "bg-primary text-primary-foreground"
              )}
            >
              {i + 1}
            </span>
            <span className="whitespace-nowrap font-semibold">{title}</span>
          </div>
          <div className="text-[13px] leading-[18px] text-pretty text-muted-foreground">{text}</div>
        </div>
      ))}
    </div>
  );
}

function NumField({
  label,
  value,
  onChange,
  step,
  className,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  step?: number;
  className?: string;
}) {
  return (
    <label className={cn("flex flex-col gap-1", className)}>
      <span className="text-[11px] text-muted-foreground">{label}</span>
      <input
        type="number"
        min={0}
        step={step}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="h-9 w-full rounded-lg border border-border bg-card px-2.5 font-semibold tabular-nums outline-none [appearance:textfield] focus:border-brand focus:ring-[3px] focus:ring-brand/30 [&::-webkit-inner-spin-button]:appearance-none"
      />
    </label>
  );
}

function Segmented<T extends string | number>({ options, value, onChange }: { options: [string, T][]; value: T; onChange: (v: T) => void }) {
  return (
    <div className="flex w-fit gap-1 rounded-[10px] bg-muted p-[3px]">
      {options.map(([label, v]) => (
        <button
          key={label}
          type="button"
          aria-pressed={value === v}
          onClick={() => onChange(v)}
          className={cn(
            "h-[30px] whitespace-nowrap rounded-[7px] px-3 text-[13px] font-semibold transition-colors",
            value === v ? "bg-card text-foreground shadow-[0_1px_2px_rgb(0_0_0/0.08)]" : "text-muted-foreground hover:text-foreground"
          )}
        >
          {label}
        </button>
      ))}
    </div>
  );
}

function Switch({ on, onToggle, label }: { on: boolean; onToggle: () => void; label: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      onClick={onToggle}
      className={cn("relative h-[22px] w-9 shrink-0 rounded-full transition-colors", on ? "bg-primary dark:bg-brand" : "bg-control-track")}
    >
      <span
        className={cn(
          "absolute top-[3px] size-4 rounded-full bg-white shadow-[0_1px_2px_rgb(0_0_0/0.2)] transition-[left]",
          on ? "left-[17px]" : "left-[3px]"
        )}
      />
    </button>
  );
}

// ── page ─────────────────────────────────────────────────────────────────────

export function HelpGuide() {
  const features = useFeatures();
  const beta = useBeta();
  const [active, setActive] = useState(0);

  // Scroll-spy: the last section whose top has passed under the sticky bar is current.
  useEffect(() => {
    const onScroll = () => {
      const atBottom = window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4;
      let a = 0;
      TOC.forEach(([id], i) => {
        const el = document.getElementById(id);
        if (el && el.getBoundingClientRect().top < 160) a = i;
      });
      setActive(atBottom ? TOC.length - 1 : a);
    };
    const raf = requestAnimationFrame(onScroll);
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("scroll", onScroll);
    };
  }, []);

  return (
    <main className="mx-auto grid w-full max-w-[1120px] flex-1 grid-cols-1 items-start gap-10 px-4 pb-[72px] pt-6 text-sm sm:px-6 lg:grid-cols-[220px_minmax(0,1fr)]">
      {/* Table of contents */}
      <aside className="flex flex-col gap-3.5 lg:sticky lg:top-[72px]">
        <div>
          <h1 className="text-[22px] font-semibold tracking-[-0.02em]">Help</h1>
          <p className="text-[13px] text-muted-foreground">How Cloudian Sizing Tools works and what the numbers mean.</p>
        </div>
        <nav aria-label="Help topics" className="hidden flex-col gap-0.5 border-l border-border lg:flex">
          {TOC.map(([id, label], i) => (
            <a
              key={id}
              href={`#${id}`}
              onClick={() => setActive(i)}
              aria-current={active === i ? "location" : undefined}
              className={cn(
                "-ml-px block border-l-2 px-3 py-1.5 text-[13px] transition-colors hover:text-foreground",
                active === i ? "border-brand font-semibold text-foreground" : "border-transparent font-medium text-muted-foreground"
              )}
            >
              {label}
            </a>
          ))}
        </nav>
        <Link
          href="/new"
          className="hidden h-10 items-center justify-center gap-2 rounded-[10px] bg-primary font-semibold text-primary-foreground transition-colors hover:bg-primary/85 lg:inline-flex"
        >
          Open the sizer
        </Link>
      </aside>

      <div className="flex min-w-0 flex-col gap-14">
        <Section
          id="getting-started"
          title="Getting started"
          intro={
            <>
              Cloudian Sizing Tools calculates the <strong>net writable storage</strong>{" "}of a Cloudian HyperStore cluster, and helps
              you plan expansions and throughput. No login: everything updates as you type, and you save only when you want
              a link to share.
            </>
          }
        >
          <ToolCards />
          <Callout>
            <strong>New to storage sizing?</strong>{" "}Start from the home page: pick what you want to do, or describe it in your
            own words. Every result has a <strong>What this means</strong>{" "}box that explains it in plain sentences, with{" "}
            <strong>Copy as text</strong>{" "}for an email. Underlined terms and small <strong>?</strong>{" "}buttons explain the
            jargon (erasure coding, stop-write, TiB and so on). Examples and &quot;work it out&quot; helpers fill in numbers you
            don&apos;t know yet, and a <strong>Fix it</strong>{" "}button sits under any warning that has a one-click fix.
          </Callout>
          <Callout>
            The headline number is the capacity HyperStore will actually let you write to, after your protection policy and
            the built-in stop-write threshold. If a policy you expect is missing, add nodes: every policy has a minimum node
            count, and multi-site policies need the same number of nodes in every data center.
          </Callout>
        </Section>

        <Section
          id="sizer"
          title="Using the sizer"
          beta={beta.size}
          intro={
            <>
              The{" "}
              <Link href="/new" className="font-semibold underline underline-offset-[3px]">
                Size
              </Link>{" "}
              page has two starting points. <strong>Hardware</strong>{" "}works out the capacity of nodes you describe;{" "}
              <strong>Capacity target</strong>{" "}works backwards from the capacity you need.
            </>
          }
        >
          <StepCards
            cols="lg:grid-cols-4"
            steps={[
              ["Hardware", "Total nodes across all sites, data drives per node and drive size in TB or TiB. Or pick a typical Cloudian node."],
              ["Topology", "One to four data centers. Multi-site policies need the same number of nodes in every site."],
              ["Protection", "Pick a policy, then the copies or a k+m scheme. Only what your node count supports is offered."],
              ["Review", "Check the result, add notes, then save to get a link, a share code and an edit code."],
            ]}
          />
          <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
            <Callout>
              <strong>Manual or step by step.</strong>{" "}The Layout switch shows the four steps one at a time, or every setting
              on one page. The sentence at the top (&quot;I have 9 nodes × 12 drives…&quot;) can be edited directly in both.
            </Callout>
            <Callout>
              <strong>Capacity target.</strong>{" "}Enter the net usable capacity you need, pick an example, or work it out from
              the data you have today and how fast it grows. The planner tries every current Cloudian node, recommends one and
              says why, shows other good options, and keeps the full list (sorted by fewest nodes, least raw capacity or most
              resilient) under <strong>Compare all options</strong>. Narrow it by sites, protection, HDD or flash, chassis and
              drive size. Every option keeps one spare node per site for rebuilds and survives at least two node failures.
            </Callout>
          </div>
        </Section>

        <Section
          id="results"
          title="Reading the results"
          intro="The results panel follows every change. Three figures matter most."
        >
          <ResultsGuide />
        </Section>

        <Section id="calculation" title="How capacity is calculated" intro="Three steps, every time. Change the inputs to see them flow through.">
          <WorkedExample />
        </Section>

        <Section
          id="policies"
          title="Protection policies"
          intro="Six policies across one to four data centers. The sizer only offers the ones your topology and node count can support."
        >
          <Policies />
        </Section>

        <Section
          id="ec-schemes"
          title="Erasure coding schemes"
          intro={
            <>
              A scheme is written <strong>k+m</strong>: the object is split into k data fragments plus m parity fragments,
              one per node. Any k of them rebuild the object, so the cluster survives m failures and stores k/(k+m) of its
              raw space as data. HyperStore requires k ≥ 3 and m ≥ 2.
            </>
          }
        >
          <SchemeGrid />
        </Section>

        <Section
          id="expansion"
          title="Expanding an existing cluster"
          beta={beta.expansion}
          intro={
            <>
              The{" "}
              {features.expansion ? (
                <Link href="/expansion" className="font-semibold underline underline-offset-[3px]">
                  Expand
                </Link>
              ) : (
                <span className="font-semibold">Expand</span>
              )}{" "}
              tool compares a cluster you run today with the same cluster after adding nodes. Describe what you have, add
              what you plan to buy, and read the gain. New nodes may have a different drive count or size than the existing
              ones.
            </>
          }
        >
          <StepCards
            cols="lg:grid-cols-3"
            highlight={1}
            steps={[
              ["Current cluster", "Nodes, drives, drive size, data centers and the policy and scheme running today. Or load a saved sizing by code."],
              ["Nodes to add", "How many, with how many drives of what size. Quick-fill with the same spec as today or a current Cloudian node."],
              ["Read the gain", "Today vs after, before/after charts, and where the writable capacity comes from: existing nodes, new nodes, scheme change."],
            ]}
          />
          <ExpansionDemo />
          <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
            <Callout>
              <strong>Wider schemes after growing.</strong>{" "}More nodes allow a larger k+m with better efficiency. The
              calculator offers the schemes the bigger cluster supports and shows the extra capacity separately, because
              existing objects only benefit after a storage-policy migration re-protects them.
            </Callout>
            <Callout tone="warn">
              <strong>Uneven nodes.</strong>{" "}If new nodes hold much less or much more than existing ones, some nodes reach the
              stop-write line first. The calculator warns when new nodes hold over 20% less than existing ones, and suggests
              a rebalance window when they hold over 50% more.
            </Callout>
          </div>
        </Section>

        <Section
          id="deletion"
          title="Deletion rate"
          beta={beta.deletion}
          intro={
            <>
              The{" "}
              {features.deletion ? (
                <Link href="/deletion" className="font-semibold underline underline-offset-[3px]">
                  Deletion rate
                </Link>
              ) : (
                <span className="font-semibold">Deletion rate</span>
              )}{" "}
              calculator estimates how fast HyperStore&apos;s background delete service removes data. Ask what a cluster can
              delete per day, or how many servers you need to delete an amount of data within a time window.
            </>
          }
        >
          <StepCards
            cols="lg:grid-cols-3"
            steps={[
              ["Describe the data", "The typical object size and the protection: erasure coding k+m or a number of copies."],
              ["Ask your question", "What a number of servers deletes per day on a schedule, or the servers needed for an amount in a window."],
              ["Pick a priority", "How hard deletes run: high outside the backup window, low during it. Results update for every priority."],
            ]}
          />
          <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
            <Callout>
              <strong>Deletes are counted in pieces.</strong>{" "}Deleting an object removes every fragment or copy of it. Objects
              larger than the HyperStore chunk size (10 MB by default) are split into chunks, each protected on its own, so a
              64 MB object on EC 9+3 is 7 × 12 = 84 pieces. A server removes about 250 pieces per second at 100% priority, which
              uses up to about 45% of its hardware.
            </Callout>
            <Callout tone="warn">
              <strong>Estimates, not guaranteed.</strong>{" "}Real delete rates depend on the hardware, drives, object layout and
              the rest of the workload. The chunk size and per-server rate can be changed under Advanced. Confirm with a proof
              of concept, and size the cluster for capacity as well: it needs whichever is larger.
            </Callout>
          </div>
        </Section>

        <Section
          id="save-share"
          title="Saving & sharing"
          intro={
            <>
              Saving creates a permanent link, a 6-digit share code and a private edit code (like K7MQ-4QXZ). They are shown{" "}
              <strong>once</strong>; copy them before closing the dialog.
            </>
          }
        >
          <div className="grid grid-cols-1 gap-2.5 md:grid-cols-3">
            <div className="flex flex-col gap-2 rounded-[14px] border border-border/80 bg-card px-[18px] py-4">
              <div className="flex items-center gap-2 font-semibold">
                <Link2Icon className="size-4 text-muted-foreground" />
                Link
              </div>
              <div className="truncate font-mono text-xs text-muted-foreground">configurator.storio.dev/c/k7m2p9qx4w</div>
              <div className={cn("text-[13px] leading-[18px]", BODY)}>Unique URL for this sizing. Opening it asks for a code.</div>
            </div>
            <div className="flex flex-col gap-2 rounded-[14px] border border-brand/50 bg-card px-[18px] py-4">
              <div className="flex items-center gap-2 font-semibold">
                <span className="size-2 rounded-full bg-brand" />
                Share code
              </div>
              <div className="font-mono text-[22px] tracking-[.18em]">482913</div>
              <div className={cn("text-[13px] leading-[18px]", BODY)}>
                Read-only. Recipients see the configuration and results but cannot change them.
              </div>
            </div>
            <div className="flex flex-col gap-2 rounded-[14px] border border-border/80 bg-muted/50 px-[18px] py-4">
              <div className="flex items-center gap-2 font-semibold">
                <span className="size-2 rounded-full bg-primary" />
                Edit code
              </div>
              <div className="font-mono text-[22px] tracking-[.12em]">K7MQ-4QXZ</div>
              <div className={cn("text-[13px] leading-[18px]", BODY)}>
                Private. Opens the form pre-filled; changes save in place to the same link. Older sizings have a 6-digit edit
                code, which still works.
              </div>
            </div>
          </div>
          <Callout tone="warn">
            <strong>Save your codes.</strong>{" "}Once the dialog is closed they cannot be retrieved. If you lose the edit code,
            create a new sizing.
          </Callout>
          <StepCards
            cols="lg:grid-cols-3"
            steps={[
              ["Open the link", "Enter the share code to view, or the edit code to change it. Changes save to the same link."],
              ["Open by code", "Use “Open a saved sizing” on the home page or “Open saved” at the top of any page."],
              ["Start an expansion", "On the Expand page, “Load as current cluster” takes either code and fills in today's cluster."],
            ]}
          />
          <Callout>
            Codes can be typed in upper or lower case, with or without the dash. To stop guessing, code entry pauses for a
            few minutes after too many wrong codes.
          </Callout>
        </Section>

        <Section
          id="units"
          title="TB vs TiB"
          intro={
            <>
              Drive vendors label capacity in decimal <strong>TB</strong>{" "}(10¹² bytes). Operating systems usually report
              binary <strong>TiB</strong>{" "}(2⁴⁰ bytes). 1 TB ≈ 0.909 TiB, so a &quot;16 TB&quot; drive shows as about 14.55 TiB.
            </>
          }
        >
          <UnitConverter />
          <Callout>
            In the sizer, the unit next to <strong>Drive size</strong>{" "}sets how your input is read. The TB / TiB toggle in the
            results controls how numbers are shown. Enter in TB and view in TiB, or the other way round. The{" "}
            <strong>To license</strong>{" "}figure is always in TiB, the unit HyperStore licenses are sold in.
          </Callout>
        </Section>

        <Section
          id="app"
          title="App, offline & theme"
          intro="Cloudian Sizing Tools can be installed like an app and keeps working without a connection."
        >
          <div className="grid grid-cols-1 gap-2.5 md:grid-cols-3">
            <InfoCard icon={DownloadIcon} title="Install">
              Use <strong>Install app</strong>{" "}at the bottom of any page. On iPhone and iPad, tap Share, then Add to Home
              Screen.
            </InfoCard>
            <InfoCard icon={WifiOffIcon} title="Offline">
              The calculators keep working offline. Saving, sharing and opening saved sizings need a connection.
            </InfoCard>
            <InfoCard icon={InfoIcon} title="Updates and theme">
              When a new version is ready, a notice offers to reload. The theme button at the top switches between light,
              dark and your system setting.
            </InfoCard>
          </div>
        </Section>
      </div>
    </main>
  );
}

// ── tools and results ────────────────────────────────────────────────────────

const TOOLS: { href: string; icon: React.ComponentType<{ className?: string }>; title: string; text: string }[] = [
  { href: "/new", icon: CalculatorIcon, title: "Size", text: "Net usable capacity from hardware and a protection policy, or the layouts that reach a capacity target." },
  { href: "/smart", icon: MessageSquareTextIcon, title: "Smart Sizer", text: "Describe a sizing, an expansion, a throughput need or a node in plain English. Click any part of the answer to change it." },
  { href: "/expansion", icon: TrendingUpIcon, title: "Expand", text: "Compare a cluster you run today with the same cluster after adding nodes." },
  { href: "/throughput", icon: GaugeIcon, title: "Throughput", text: "Node layouts estimated to reach the read and write GB/s you need. Not sure? Work it out from a backup or restore window." },
  { href: "/deletion", icon: Trash2Icon, title: "Deletion rate", text: "How much a cluster can delete per day, or how many servers a delete workload needs. Estimates." },
  { href: "/hardwarespec", icon: ServerIcon, title: "Hardware", text: "Reference specs for current Cloudian nodes: drives, sizes and estimated throughput." },
  { href: "/mcp", icon: PlugIcon, title: "MCP", text: "Connect an AI assistant such as Claude or ChatGPT so it can use these calculators for you." },
];

function ToolCards() {
  const features = useFeatures();
  const isBeta = useIsBeta();
  return (
    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
      {TOOLS.filter((t) => isPathEnabled(features, t.href)).map(({ href, icon: Icon, title, text }) => (
        <Link
          key={href}
          href={href}
          className="group flex flex-col gap-1.5 rounded-[14px] border border-border/80 bg-card px-4 py-3.5 transition-colors hover:border-primary"
        >
          <span className="flex items-center gap-2 font-semibold">
            <Icon className="size-4 text-muted-foreground" />
            {title}
            {isBeta(href) && <BetaBadge />}
            <ArrowRightIcon className="ml-auto size-3.5 text-muted-foreground transition-transform group-hover:translate-x-0.5" />
          </span>
          <span className="text-[13px] leading-[18px] text-pretty text-muted-foreground">{text}</span>
        </Link>
      ))}
    </div>
  );
}

function InfoCard({ icon: Icon, title, children }: { icon: React.ComponentType<{ className?: string }>; title: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-2 rounded-[14px] border border-border/80 bg-card px-[18px] py-4">
      <div className="flex items-center gap-2 font-semibold">
        <Icon className="size-4 text-muted-foreground" />
        {title}
      </div>
      <div className={cn("text-[13px] leading-[18px] text-pretty", BODY)}>{children}</div>
    </div>
  );
}

function ResultsGuide() {
  const perfMode = usePerfMode();
  return (
    <>
      <div className="grid grid-cols-1 gap-2.5 md:grid-cols-3">
        <InfoCard icon={DropletsIcon} title="Net usable (writable)">
          What you can actually write: raw capacity after protection and the {STOP_PCT}% stop-write threshold. Shown in TB
          or TiB with the toggle next to it.
        </InfoCard>
        <InfoCard icon={ShieldHalfIcon} title="To license">
          The same net usable capacity in TiB, because HyperStore licenses are sold in TiB. Use this figure when quoting a
          license.
        </InfoCard>
        <InfoCard icon={GaugeIcon} title="Est. throughput">
          Estimated cluster read (R) and write (W) speed over S3 on TCP and on RDMA.{" "}
          {perfMode === "policy"
            ? "Writes are scaled down by the protection policy, which writes extra copies or parity."
            : "Figures are shown as measured, whatever the protection policy."}{" "}
          An asterisk on RDMA means the figure is derived from the RDMA gain measured on flash, because HDD was not tested
          over RDMA.
        </InfoCard>
      </div>
      <Callout tone="warn">
        <strong>Throughput figures are estimates, not guarantees.</strong>{" "}
        {PERF_DISCLAIMER.replace(/^All throughput figures are estimates derived from benchmark results and are not guaranteed\. /, "")}
      </Callout>
    </>
  );
}

// ── how capacity is calculated ───────────────────────────────────────────────

function FlowRow({
  icon: Icon,
  title,
  sub,
  value,
  highlight,
}: {
  icon: React.ComponentType<{ className?: string }>;
  title: string;
  sub: string;
  value: string;
  highlight?: boolean;
}) {
  return (
    <div
      className={cn(
        "flex items-center gap-3 rounded-xl px-3.5 py-3",
        highlight ? "border border-brand/50 bg-brand/15" : "bg-muted/70"
      )}
    >
      <Icon className={cn("size-[18px] shrink-0", highlight ? "text-brand-ink-strong" : "text-muted-foreground")} />
      <div className="min-w-0 flex-1">
        <div className="font-semibold">{title}</div>
        <div className="text-xs text-muted-foreground">{sub}</div>
      </div>
      <div className={cn("whitespace-nowrap tabular-nums", highlight ? "text-lg font-bold" : "font-semibold")}>{value}</div>
    </div>
  );
}

function FlowStep({ factor, children }: { factor: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center gap-3 py-1.5 pl-5">
      <span className="h-[22px] w-0.5 shrink-0 bg-border" />
      <span className="text-xs text-muted-foreground">
        <strong className="text-foreground">× {factor}</strong> {children}
      </span>
    </div>
  );
}

function WorkedExample() {
  const [nodes, setNodes] = useState("9");
  const [drives, setDrives] = useState("12");
  const [size, setSize] = useState("16");
  const [pick, setPick] = useState<[number, number]>([4, 2]);
  const n = Math.floor(toNum(nodes));
  const d = Math.floor(toNum(drives));
  const s = toNum(size);
  const schemes = availableEcSchemes("EC_1DC", n);
  const cur = schemes.find((x) => x.k === pick[0] && x.m === pick[1]) ?? schemes[schemes.length - 1];
  const r = cur && d > 0 && s > 0
    ? calculate({ nodes: n, drivesPerNode: d, driveSize: s, driveSizeUnit: "TB", policyType: "EC_1DC", ecK: cur.k, ecM: cur.m })
    : null;
  const eff = r?.efficiency ?? 0;
  const rawTb = n * d * s;

  return (
    <div className="grid grid-cols-1 items-center gap-7 rounded-2xl border border-border/80 bg-card px-[22px] py-5 md:grid-cols-[minmax(0,1fr)_300px]">
      <div className="flex flex-col">
        <FlowRow icon={HardDriveIcon} title="Raw capacity" sub="nodes × drives/node × drive size" value={fmtTb(rawTb)} />
        <FlowStep factor={`${(eff * 100).toFixed(1)}%`}>
          RF/EC efficiency, the share of raw space that holds your data rather than copies or parity
        </FlowStep>
        <FlowRow icon={ShieldHalfIcon} title="After RF/EC" sub="raw × policy efficiency" value={r ? fmtTb(r.policyUsableBytes / 1e12) : "—"} />
        <FlowStep factor={`${STOP_PCT}%`}>
          stop-write threshold; HyperStore stops accepting writes at {STOP_PCT}% disk fill to protect performance and repairs
        </FlowStep>
        <FlowRow
          icon={DropletsIcon}
          title="Net usable (writable)"
          sub="the number in the results panel"
          value={r ? fmtTb(r.netUsableBytes / 1e12) : "—"}
          highlight
        />
      </div>
      <div className="flex flex-col gap-3 rounded-xl border border-border bg-background px-4 py-3.5">
        <div className="text-xs font-semibold uppercase tracking-[.06em] text-muted-foreground">Worked example</div>
        <div className="grid grid-cols-3 gap-2">
          <NumField label="Nodes" value={nodes} onChange={setNodes} />
          <NumField label="Drives" value={drives} onChange={setDrives} />
          <NumField label="TB each" value={size} onChange={setSize} step={0.01} />
        </div>
        <div className="flex flex-col gap-1">
          <span className="text-[11px] text-muted-foreground">Scheme (single site EC)</span>
          {schemes.length ? (
            <div className="flex flex-wrap gap-1">
              {schemes.map((x) => {
                const sel = cur?.label === x.label;
                return (
                  <button
                    key={x.label}
                    type="button"
                    aria-pressed={sel}
                    onClick={() => setPick([x.k, x.m])}
                    className={cn(
                      "h-[26px] rounded-[7px] border-[1.5px] px-[9px] font-mono text-xs font-semibold transition-colors",
                      sel ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card hover:border-primary"
                    )}
                  >
                    {x.label}
                  </button>
                );
              })}
            </div>
          ) : (
            <span className="text-xs text-amber-700 dark:text-amber-300">Erasure coding needs at least 5 nodes (3+2).</span>
          )}
        </div>
        <div className="flex h-2.5 overflow-hidden rounded-full bg-muted">
          <div className="bg-viz-lime transition-[width] duration-300" style={{ width: `${eff * 90}%` }} />
          <div className="bg-viz-lime-soft transition-[width] duration-300" style={{ width: `${eff * 10}%` }} />
          <div className="bg-viz-grey transition-[width] duration-300" style={{ width: `${r ? (1 - eff) * 100 : 0}%` }} />
        </div>
        <div className="flex flex-wrap gap-2.5 text-[11px] text-muted-foreground">
          {[
            ["var(--viz-lime)", "usable"],
            ["var(--viz-lime-soft)", "stop-write"],
            ["var(--viz-grey)", "parity"],
          ].map(([c, l]) => (
            <span key={l} className="flex items-center gap-1">
              <span className="size-[7px] rounded-[2px]" style={{ background: c }} />
              {l}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}

// ── policies ─────────────────────────────────────────────────────────────────

const POLICIES: {
  dc: 1 | 2 | 3 | 4;
  name: string;
  dcLabel: string;
  min: string;
  text: string;
  eff: string;
  tol: string;
  best: string;
  bar: number;
  warn?: string;
}[] = [
  {
    dc: 1,
    name: "Replication",
    dcLabel: "1 DC",
    min: "Min 3 nodes",
    text: "HyperStore stores N full copies of every object on N different nodes within one data center.",
    eff: "1/N · 33% at RF3",
    tol: "N−1 node failures",
    best: "Simplicity, low-latency reads",
    bar: 33,
  },
  {
    dc: 2,
    name: "Replication",
    dcLabel: "2 DCs",
    min: "Min 4 nodes · 2 per DC",
    text: "Copies are split across two sites; you choose how many go in DC1 and DC2. Survives the loss of either site as long as copies remain in the other. Both sites have the same nodes, so the site holding more copies fills first: with 2+1, part of the 1-copy site stays unused.",
    eff: "1/(2·max(c₁,c₂)) · 25% at 2+1",
    tol: "Full DC loss",
    best: "Simple DR, two-site setups",
    bar: 25,
  },
  {
    dc: 1,
    name: "Erasure Coding",
    dcLabel: "1 DC",
    min: "Min 5 nodes (3+2)",
    text: "Each object is split into k data + m parity fragments on k+m nodes. Any k fragments rebuild it. Far more efficient than replication for large datasets.",
    eff: "k/(k+m) · 67% at 4+2",
    tol: "Any m node failures",
    best: "Large capacity, single site",
    bar: 67,
  },
  {
    dc: 2,
    name: "EC Replicated",
    dcLabel: "2 DCs",
    min: "Min 10 nodes · 5 per DC",
    text: "A complete k+m stripe is kept independently in each data center. Full site redundancy, at double the overhead of single-site EC.",
    eff: "k/(2(k+m)) · 33% at 4+2",
    tol: "Full DC loss + m node failures",
    best: "Mission-critical, two-site EC",
    bar: 33,
  },
  {
    dc: 3,
    name: "EC Distributed",
    dcLabel: "3 DCs",
    min: "Min 6 nodes · 2 per DC",
    text: "The k+m fragments are spread evenly across three sites with no duplication. Losing a whole DC loses about a third of the fragments, which stays within m, so data remains readable.",
    eff: "k/(k+m) · 56% at 5+4",
    tol: "Full DC loss",
    best: "Geo-distributed, efficient DR",
    bar: 56,
    warn: `Of the presets, only ${EC_DISTRIBUTED_PRESETS.map((s) => s.label).join(" and ")} qualify: k+m divides by 3 and one DC's share of fragments stays below m. 5+4 needs 9 nodes, 7+5 needs 12.`,
  },
  {
    dc: 4,
    name: "EC Distributed",
    dcLabel: "4 DCs",
    min: "Min 8 nodes · 2 per DC",
    text: "The same idea over four sites: k+m fragments spread evenly with no duplication. A DC outage costs only a quarter of the fragments, so wider, more efficient schemes still survive it.",
    eff: "k/(k+m) · 67% at 8+4",
    tol: "Full DC loss",
    best: "Four-site estates, efficient DR",
    bar: 67,
    warn: `Of the presets, only ${EC_DISTRIBUTED_4DC_PRESETS.map((s) => s.label).join(" and ")} qualify: k+m divides by 4 and one DC's share of fragments stays below m. Both need 12 nodes (3 per DC).`,
  },
];

function Policies() {
  const [filter, setFilter] = useState<0 | 1 | 2 | 3 | 4>(0);
  return (
    <>
      <Segmented
        options={[
          ["All", 0],
          ["1 DC", 1],
          ["2 DCs", 2],
          ["3 DCs", 3],
          ["4 DCs", 4],
        ]}
        value={filter}
        onChange={setFilter}
      />
      <div className="flex flex-col gap-2.5">
        {POLICIES.filter((p) => !filter || p.dc === filter).map((p) => (
          <div
            key={`${p.name}-${p.dc}`}
            className="grid grid-cols-1 gap-5 rounded-[14px] border border-border/80 bg-card px-[18px] py-4 md:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]"
          >
            <div className="flex flex-col gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[15px] font-semibold">{p.name}</span>
                <span className="inline-flex h-5 items-center whitespace-nowrap rounded-full bg-muted px-2 text-[11px] font-semibold">{p.dcLabel}</span>
                <span className="inline-flex h-5 items-center whitespace-nowrap rounded-full border border-border px-2 text-[11px] font-semibold text-muted-foreground">
                  {p.min}
                </span>
              </div>
              <div className={cn("text-[13px] leading-[19px] text-pretty", BODY)}>{p.text}</div>
              {p.warn && (
                <div className={cn("flex gap-2 rounded-[9px] border border-amber-500/40 bg-amber-500/8 px-2.5 py-2 text-xs leading-4", BODY)}>
                  <TriangleAlertIcon className="mt-px size-[13px] shrink-0 text-amber-600 dark:text-amber-400" />
                  <span>{p.warn}</span>
                </div>
              )}
            </div>
            <div className="grid grid-cols-2 content-start gap-x-3.5 gap-y-2 rounded-[10px] bg-muted/60 px-3.5 py-3 text-xs text-muted-foreground">
              <div>
                <div>Efficiency</div>
                <div className="mt-px font-mono text-[12.5px] font-semibold text-foreground">{p.eff}</div>
              </div>
              <div>
                <div>Tolerates</div>
                <div className="mt-px font-semibold text-foreground">{p.tol}</div>
              </div>
              <div className="col-span-2">
                <div>Best for</div>
                <div className="mt-px font-semibold text-foreground">{p.best}</div>
              </div>
              <div className="col-span-2 flex h-1.5 overflow-hidden rounded-full bg-border">
                <div className="bg-viz-lime" style={{ width: `${p.bar}%` }} />
              </div>
            </div>
          </div>
        ))}
      </div>
    </>
  );
}

// ── EC schemes ───────────────────────────────────────────────────────────────

function SchemeGrid() {
  const [nodes, setNodes] = useState("");
  const n = Math.floor(toNum(nodes));
  const dist3 = new Set(EC_DISTRIBUTED_PRESETS.map((s) => s.label));
  const dist4 = new Set(EC_DISTRIBUTED_4DC_PRESETS.map((s) => s.label));

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <label className="flex items-center gap-2.5 text-[13px]">
          <span className="text-muted-foreground">Show schemes that fit</span>
          <input
            type="number"
            min={0}
            placeholder="any"
            value={nodes}
            onChange={(e) => setNodes(e.target.value)}
            className="h-[34px] w-[72px] rounded-lg border border-border bg-card px-2.5 text-center font-semibold tabular-nums outline-none [appearance:textfield] focus:border-brand focus:ring-[3px] focus:ring-brand/30 [&::-webkit-inner-spin-button]:appearance-none"
          />
          <span className="text-muted-foreground">nodes in one site</span>
        </label>
        <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <span className="size-2.5 rounded-[3px] border border-brand bg-brand/35" />
          valid for EC Distributed across 3 or 4 DCs
        </span>
      </div>
      <div className="grid grid-cols-[repeat(auto-fill,minmax(150px,1fr))] gap-2">
        {EC_PRESETS.map((s) => {
          const sites = [dist3.has(s.label) && 3, dist4.has(s.label) && 4].filter(Boolean);
          const dist = sites.length > 0;
          const fits = !n || s.k + s.m <= n;
          const eff = Math.round((s.k / (s.k + s.m)) * 100);
          return (
            <div
              key={s.label}
              className={cn(
                "flex flex-col gap-2 rounded-xl border px-3.5 py-3 transition-opacity duration-200",
                dist ? "border-brand bg-brand/12" : "border-border bg-card",
                fits ? "opacity-100" : "opacity-30"
              )}
            >
              <div className="flex items-baseline justify-between">
                <span className="font-mono text-lg font-semibold">{s.label}</span>
                <span className="font-semibold tabular-nums">{eff}%</span>
              </div>
              <div className="flex h-[5px] overflow-hidden rounded-full bg-border">
                <div className="bg-viz-lime" style={{ width: `${eff}%` }} />
              </div>
              <div className="text-[11px] leading-[15px] text-muted-foreground">
                {s.k + s.m} nodes min · survives {s.m} failures{dist ? ` · ${sites.join("/")}-DC ok` : ""}
              </div>
            </div>
          );
        })}
      </div>
    </>
  );
}

// ── expansion mini-demo ──────────────────────────────────────────────────────

const DEMO_CURRENT = { cNodes: 9, cDrives: 12, cSize: 16, ecK: 4, ecM: 2 };

function ExpansionDemo() {
  const features = useFeatures();
  const [addNodes, setAddNodes] = useState("6");
  const [addSize, setAddSize] = useState("20");
  const [wider, setWider] = useState(true);

  const plan = {
    ...EMPTY_PLAN,
    ...DEMO_CURRENT,
    policy: "EC_1DC" as const,
    aNodes: Math.floor(toNum(addNodes)),
    aDrives: DEMO_CURRENT.cDrives,
    aSize: toNum(addSize),
  };
  const base = computeExpansion(plan);
  const sug = base.suggested;
  const x = wider && sug ? computeExpansion({ ...plan, changeScheme: true, nEcK: sug.k, nEcM: sug.m }) : base;
  const after = x.after?.net ?? 0;
  const pct = (v: number) => (after > 0 ? (v / after) * 100 : 0);
  const tb = (b: number) => fmtTb(b / 1e12);
  const showScheme = x.useNew && x.schemeGain > 0.5e12;

  return (
    <div className="grid grid-cols-1 items-start gap-7 rounded-2xl border border-border/80 bg-card px-[22px] py-5 md:grid-cols-[minmax(0,1fr)_300px]">
      <div className="flex flex-col gap-3.5">
        <div className="font-semibold">How the gain is calculated</div>
        <div className={cn("text-[13px] leading-[19px] text-pretty", BODY)}>
          Raw capacity of existing and new nodes is summed, then the protection policy&apos;s efficiency and the {STOP_PCT}%
          stop-write threshold are applied to the total, the same three steps as a new sizing. HyperStore places data in
          proportion to node capacity, so mixed node sizes work, but very uneven nodes fill at different rates.
        </div>
        <div className="flex flex-col gap-2 text-[13px]">
          <LegendRow color="var(--viz-navy)" label="Existing nodes" value={after ? tb(x.existingNet) : "—"} />
          <LegendRow color="var(--viz-lime)" label="New nodes" value={after ? `+${tb(x.addedNet)}` : "—"} />
          {showScheme && <LegendRow color="var(--viz-lime-soft)" label={`Moving everything to ${sug?.label}`} value={`+${tb(x.schemeGain)}`} />}
          <div className="flex items-center gap-2 border-t border-border pt-2">
            <span className="w-[9px]" />
            <span className="whitespace-nowrap font-semibold">Net usable after</span>
            <span className="ml-auto whitespace-nowrap font-bold tabular-nums">{after ? tb(after) : "—"}</span>
          </div>
        </div>
        <div className="flex h-3 overflow-hidden rounded-full bg-muted">
          <div className="bg-viz-navy transition-[width] duration-300" style={{ width: `${pct(x.existingNet)}%` }} />
          <div className="bg-viz-lime transition-[width] duration-300" style={{ width: `${pct(x.addedNet)}%` }} />
          <div className="bg-viz-lime-soft transition-[width] duration-300" style={{ width: `${showScheme ? pct(x.schemeGain) : 0}%` }} />
        </div>
      </div>
      <div className="flex flex-col gap-3 rounded-xl border border-border bg-background px-4 py-3.5">
        <div className="text-xs font-semibold uppercase tracking-[.06em] text-muted-foreground">Try it · single site EC</div>
        <div className="text-xs text-muted-foreground">
          Today:{" "}
          <strong className="text-foreground">
            {DEMO_CURRENT.cNodes} × {DEMO_CURRENT.cDrives} × {DEMO_CURRENT.cSize} TB · EC {DEMO_CURRENT.ecK}+{DEMO_CURRENT.ecM}
          </strong>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <NumField label="Nodes to add" value={addNodes} onChange={setAddNodes} />
          <NumField label="TB per new drive" value={addSize} onChange={setAddSize} step={0.01} />
        </div>
        <div className="flex items-center justify-between gap-2.5 text-[13px]">
          <span className="leading-[17px]">
            Move to wider scheme
            <br />
            <span className="text-xs text-muted-foreground">{sug ? sug.label : "none fits yet"}</span>
          </span>
          <Switch on={wider && !!sug} onToggle={() => setWider((w) => !w)} label="Move to a wider EC scheme" />
        </div>
        {features.expansion && (
          <Link
            href="/expansion"
            className="inline-flex h-9 items-center justify-center gap-1.5 rounded-[9px] bg-primary text-[13px] font-semibold text-primary-foreground transition-colors hover:bg-primary/85"
          >
            Open the expansion calculator
            <ArrowRightIcon className="size-3.5" />
          </Link>
        )}
      </div>
    </div>
  );
}

function LegendRow({ color, label, value }: { color: string; label: string; value: string }) {
  return (
    <div className="flex items-center gap-2">
      <span className="size-[9px] shrink-0 rounded-[2px]" style={{ background: color }} />
      <span className="whitespace-nowrap text-muted-foreground">{label}</span>
      <span className="ml-auto whitespace-nowrap font-semibold tabular-nums">{value}</span>
    </div>
  );
}

// ── TB / TiB converter ───────────────────────────────────────────────────────

const TIB_PER_TB = 1e12 / 1024 ** 4;
const round2 = (v: number) => String(Math.round(v * 100) / 100);

function UnitConverter() {
  const [tb, setTb] = useState("16");
  const [tib, setTib] = useState(round2(16 * TIB_PER_TB));

  const field = (label: string, unit: string, bytes: string, value: string, onChange: (v: string) => void) => (
    <label className="flex flex-col gap-1.5">
      <span className="text-xs font-semibold uppercase tracking-[.06em] text-muted-foreground">{label}</span>
      <div className="flex items-center gap-2">
        <input
          type="number"
          min={0}
          step={0.01}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="h-12 w-full min-w-0 rounded-[10px] border border-border bg-card px-3.5 text-[22px] font-semibold tabular-nums outline-none [appearance:textfield] focus:border-brand focus:ring-[3px] focus:ring-brand/30 [&::-webkit-inner-spin-button]:appearance-none"
        />
        <span className="text-[13px] text-muted-foreground">{unit}</span>
      </div>
      <span className="font-mono text-xs text-muted-foreground">{bytes}</span>
    </label>
  );

  return (
    <div className="grid grid-cols-1 items-center gap-[18px] rounded-2xl border border-border/80 bg-card px-[22px] py-[18px] sm:grid-cols-[1fr_auto_1fr]">
      {field("Terabytes (TB)", "TB", "1,000,000,000,000 bytes", tb, (v) => {
        setTb(v);
        setTib(v === "" ? "" : round2(toNum(v) * TIB_PER_TB));
      })}
      <ArrowLeftRightIcon className="mx-auto size-[22px] text-muted-foreground" />
      {field("Tebibytes (TiB)", "TiB", "1,099,511,627,776 bytes", tib, (v) => {
        setTib(v);
        setTb(v === "" ? "" : round2(toNum(v) / TIB_PER_TB));
      })}
    </div>
  );
}
