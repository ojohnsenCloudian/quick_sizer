"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Select as SelectPrimitive } from "@base-ui/react/select";
import {
  ArrowRightIcon,
  CheckIcon,
  ChevronDownIcon,
  CornerDownLeftIcon,
  CpuIcon,
  GaugeIcon,
  HardDriveIcon,
  LockIcon,
  PlusIcon,
  RotateCcwIcon,
  ServerIcon,
  ShieldCheckIcon,
  SparkleIcon,
  SparklesIcon,
  TargetIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { PresentButton, capacityContext, throughputContext } from "@/components/presentation-view";
import { useFeatures, usePerfMode } from "@/components/feature-flags";
import { LicenseBadge, PerfDisclaimer, ThroughputBadge, TipBox, WarningBox } from "@/components/sizer-ui";
import { formatBytes, type DriveSizeUnit } from "@/lib/calculator";
import { displayUnitFor, sizerHref, toleranceText, SORT_HINTS, SORT_LABELS, type PlanOption } from "@/lib/planner";
import { LIMIT_LABELS, TP_PICK_HINTS, TP_PICK_LABELS } from "@/lib/throughput-planner";
import { estimatePerformance, type PerfTransport } from "@/lib/performance";
import { SPECS } from "@/lib/hardware-specs";
import { Select, SelectContent, SelectItem } from "@/components/ui/select";
import {
  chipChoices,
  smartSize,
  stillValid,
  OVERRIDE_KEYS,
  SMART_EXAMPLES,
  type Chip,
  type ChipField,
  type FixedOption,
  type SmartAnswer,
  type SmartOverrides,
  type SmartResult,
} from "@/lib/smart-sizer";

const CAN_ASK = [
  {
    icon: TargetIcon,
    title: "A capacity",
    text: "The clusters that reach it, with the hardware and node count.",
    examples: ["I need 1 PB usable with EC 4+2 in 1 DC", "2 PB across 2 sites on all-flash"],
  },
  {
    icon: ServerIcon,
    title: "Hardware you have",
    text: "What a node count and drive layout gives under a protection.",
    examples: ["What do 6 nodes with 12 x 16TB drives give me with EC 4+2?", "12 HDD 4U nodes with 20TB drives"],
  },
  {
    icon: PlusIcon,
    title: "An expansion",
    text: "Before and after, or how many nodes to add to reach a target.",
    examples: ["We have 6 nodes with 12x16TB on EC 4+2, add 3 nodes with 20TB drives", "Our 9 nodes have 24 x 20TB with EC 4+2, grow to 5 PB"],
  },
  {
    icon: GaugeIcon,
    title: "A throughput target",
    text: "Clusters estimated to reach the GB/s, HDD or flash, TCP or RDMA.",
    examples: ["20 GB/s read and 10 GB/s write on flash over RDMA", "50 GB/s for reads and writes with at least 2 PB"],
  },
  {
    icon: CpuIcon,
    title: "A node",
    text: "Reference specs for a Cloudian node, ready for the hardware guide.",
    examples: ["Show me the specs of the HDD 4U node", "What does a flash 1U node look like?"],
  },
];

/** Describe a sizing in plain English; answered on the device with the sizer's own engines. */
export function SmartSizer({ initial, initialOverrides }: { initial: string; initialOverrides: SmartOverrides }) {
  const router = useRouter();
  const mode = usePerfMode();
  const [text, setText] = useState(initial);
  const [asked, setAsked] = useState(initial);
  const [overrides, setOverrides] = useState<SmartOverrides>(initialOverrides);
  const result = useMemo(() => smartSize(asked, mode, overrides), [asked, mode, overrides]);

  function link(q: string, o: SmartOverrides) {
    if (!q) return "/smart";
    const params = new URLSearchParams({ q });
    for (const k of OVERRIDE_KEYS) if (o[k] !== undefined) params.set(k, String(o[k]));
    return `/smart?${params}`;
  }

  /** A chip's menu: apply the pick, then drop picks the change made impossible (EC 4+2 after moving to 3 sites). */
  function correct(field: ChipField, value: string) {
    if (!result) return;
    let next: SmartOverrides = { ...overrides, [field]: field === "dc" || field === "ds" ? Number(value) : value };
    for (let pass = 0; pass < 2; pass++) {
      const r = smartSize(asked, mode, next);
      if (!r) break;
      for (const dep of ["prot", "ff", "ds"] as const) {
        if (dep === field || !r.chips.some((c) => c.field === dep)) continue;
        if (stillValid(dep, r)) continue;
        const first = chipChoices(dep, r)[0].value;
        next = { ...next, [dep]: dep === "ds" ? Number(first) : first };
      }
    }
    setOverrides(next);
    router.replace(link(asked, next), { scroll: false });
  }

  function resetCorrections() {
    setOverrides({});
    router.replace(link(asked, {}), { scroll: false });
  }

  function ask(q: string) {
    const clean = q.trim().slice(0, 600);
    setText(clean);
    setAsked(clean);
    setOverrides({});
    router.replace(link(clean, {}), { scroll: false });
    // On a phone the answer starts below the fold; bring it up.
    if (clean && window.matchMedia("(max-width: 767px)").matches) {
      requestAnimationFrame(() => document.getElementById("smart-answer")?.scrollIntoView({ behavior: "smooth", block: "start" }));
    }
  }

  return (
    <div className="flex flex-col gap-6 text-sm">
      <section className="relative overflow-hidden rounded-[18px] bg-hero px-5 py-6 text-white sm:px-[30px] sm:py-[26px]">
        <div aria-hidden className="pointer-events-none absolute -right-[60px] -top-[90px] size-80 rounded-full bg-brand/[0.14] blur-[40px]" />
        <form
          className="relative flex flex-col gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            ask(text);
          }}
        >
          <label htmlFor="smart-q" className="text-[13px] text-white/65">
            Describe what you need
          </label>
          <div className="flex flex-col gap-2.5 sm:flex-row sm:items-stretch">
            <textarea
              id="smart-q"
              value={text}
              maxLength={600}
              rows={2}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  ask(text);
                }
              }}
              placeholder="e.g. I need 1 PB usable with EC 4+2 in 1 DC"
              className="field-sizing-content min-h-[64px] max-h-[220px] flex-1 resize-none rounded-[14px] border border-white/[0.18] bg-white/[0.08] px-4 py-3 text-[19px] font-medium leading-[27px] tracking-[-0.01em] text-white outline-none transition-colors placeholder:text-white/35 focus:border-brand focus:ring-[3px] focus:ring-brand/30 sm:text-[21px] sm:leading-[29px]"
            />
            <button
              type="submit"
              disabled={!text.trim()}
              className="inline-flex h-12 shrink-0 items-center justify-center gap-2 rounded-[12px] bg-brand px-5 text-[15px] font-semibold text-brand-foreground transition-colors hover:bg-brand/90 disabled:opacity-50 sm:h-auto"
            >
              <SparklesIcon className="size-4" />
              Size it
              <CornerDownLeftIcon className="size-3.5 opacity-60 max-sm:hidden" />
            </button>
          </div>
          <div className={cn("flex flex-wrap gap-1.5", result && "max-md:hidden")}>
            {SMART_EXAMPLES.slice(0, 4).map((ex) => (
              <button
                key={ex}
                type="button"
                onClick={() => ask(ex)}
                className="inline-flex min-h-7 items-center rounded-full border border-white/15 bg-white/[0.06] px-3 py-1 text-left text-xs text-white/80 transition-colors hover:bg-white/[0.13] hover:text-white"
              >
                {ex}
              </button>
            ))}
          </div>
          <p className="flex items-start gap-1.5 text-xs leading-4 text-white/55">
            <LockIcon className="mt-px size-3 shrink-0" />
            Worked out on this device with the same rules as the sizer.
          </p>
        </form>
      </section>

      <div id="smart-answer" className="scroll-mt-16">
        {result ? (
          <Answer result={result} onAsk={ask} onCorrect={correct} onReset={Object.keys(overrides).length ? resetCorrections : undefined} />
        ) : (
          <CanAsk onAsk={ask} />
        )}
      </div>
    </div>
  );
}

// ── empty state ──────────────────────────────────────────────────────────────

function CanAsk({ onAsk }: { onAsk: (q: string) => void }) {
  const flags = useFeatures();
  const items = CAN_ASK.filter((c) => (c.title === "An expansion" ? flags.expansion : c.title === "A throughput target" ? flags.throughput : true));
  return (
    <section className="flex flex-col gap-3">
      <h2 className="font-semibold">What you can ask</h2>
      <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
        {items.map(({ icon: Icon, title, text, examples }) => (
          <div key={title} className="flex flex-col gap-2.5 rounded-[14px] border border-border/70 bg-card px-[18px] py-4">
            <div className="flex items-center gap-2 font-semibold">
              <Icon className="size-4 text-brand-ink" />
              {title}
            </div>
            <p className="text-[13px] leading-[18px] text-muted-foreground">{text}</p>
            <div className="mt-auto flex flex-col gap-1.5">
              {examples.map((ex) => (
                <button
                  key={ex}
                  type="button"
                  onClick={() => onAsk(ex)}
                  className="rounded-lg bg-muted/70 px-2.5 py-1.5 text-left text-[12.5px] leading-[17px] text-ink-soft transition-colors hover:bg-muted hover:text-foreground"
                >
                  “{ex}”
                </button>
              ))}
            </div>
          </div>
        ))}
      </div>
      <TipBox icon>
        Mention the sites (1 to 4), the protection (EC 4+2, RF3), the drive type (HDD or flash), the chassis (1U, 2U, 4U) and the drive size to narrow
        it down. Anything left out gets a sensible default, marked as <strong className="font-semibold">assumed</strong>. Click any of them in the
        answer to change it.
      </TipBox>
    </section>
  );
}

// ── answer ───────────────────────────────────────────────────────────────────

function Answer({
  result,
  onAsk,
  onCorrect,
  onReset,
}: {
  result: SmartResult;
  onAsk: (q: string) => void;
  onCorrect: (field: ChipField, value: string) => void;
  onReset?: () => void;
}) {
  const flags = useFeatures();
  const a = result.answer;
  const off =
    (a.kind === "expand" && !flags.expansion && "Expansion planning") ||
    (a.kind === "throughput" && !flags.throughput && "Throughput sizing") ||
    null;

  return (
    <div className="flex flex-col gap-5 animate-in fade-in slide-in-from-bottom-1 duration-200">
      <Understood result={result} onCorrect={onCorrect} onReset={onReset} />
      {result.notes.length > 0 && (
        <TipBox icon>
          {result.notes.map((n) => (
            <span key={n} className="block">
              {n}
            </span>
          ))}
        </TipBox>
      )}
      {off ? (
        <WarningBox>{off} is switched off on this site.</WarningBox>
      ) : a.kind === "capacity" ? (
        <CapacityAnswer a={a} />
      ) : a.kind === "throughput" ? (
        <ThroughputAnswer a={a} />
      ) : a.kind === "fixed" ? (
        <FixedAnswer a={a} />
      ) : a.kind === "expand" ? (
        <ExpandAnswer a={a} />
      ) : a.kind === "hardware" ? (
        <HardwareAnswer a={a} />
      ) : (
        <Clarify a={a} onAsk={onAsk} />
      )}
    </div>
  );
}

const CHIP_TITLE: Record<Chip["kind"], string> = {
  read: "Read from your request. Click to change it.",
  assumed: "Not in your request, so a default was used. Click to change it.",
  set: "Changed here. Click to change it again.",
};

function ChipFace({ c, menu }: { c: Chip; menu?: boolean }) {
  return (
    <>
      {c.kind === "read" && <CheckIcon className="size-3" strokeWidth={3} />}
      {c.kind !== "read" && (
        <span className="text-[10.5px] font-semibold uppercase tracking-[0.05em]">{c.kind === "set" ? "Changed" : "Assumed"}</span>
      )}
      {c.label}
      {menu && <ChevronDownIcon className="-mr-1 size-3.5 opacity-60" />}
    </>
  );
}

const FIELD_NAME: Record<ChipField, string> = { dc: "Sites", prot: "Protection", media: "Drive type", ff: "Chassis", tr: "Transport", ds: "Drive size" };

const chipCls = (kind: Chip["kind"]) =>
  cn(
    "inline-flex h-7 max-w-full items-center gap-1 rounded-full px-3 text-[13px] whitespace-nowrap",
    kind === "read" && "bg-brand/20 font-semibold text-brand-ink-strong",
    kind === "assumed" && "gap-1.5 border border-dashed border-control text-muted-foreground",
    kind === "set" && "gap-1.5 bg-primary font-semibold text-primary-foreground"
  );

function Understood({
  result,
  onCorrect,
  onReset,
}: {
  result: SmartResult;
  onCorrect: (field: ChipField, value: string) => void;
  onReset?: () => void;
}) {
  if (!result.chips.length && !result.unused.length) return null;
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="mr-1 text-[11px] font-semibold uppercase tracking-[0.06em] text-muted-foreground">Understood</span>
        {result.chips.map((c) =>
          c.field ? (
            <ChipMenu key={c.label} c={c} field={c.field} result={result} onCorrect={onCorrect} />
          ) : (
            <span key={c.label} className={chipCls(c.kind)}>
              <ChipFace c={c} />
            </span>
          )
        )}
        {onReset && (
          <button
            type="button"
            onClick={onReset}
            className="ml-1 inline-flex h-7 items-center gap-1 rounded-full px-2 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
          >
            <RotateCcwIcon className="size-3" />
            Undo changes
          </button>
        )}
      </div>
      {result.unused.length > 0 && (
        <div className="text-xs text-muted-foreground">
          Didn&apos;t use: {result.unused.map((w) => `“${w}”`).join(", ")}
        </div>
      )}
    </div>
  );
}

/** A chip that opens a short list of alternatives, so a misread is one click to fix. */
function ChipMenu({
  c,
  field,
  result,
  onCorrect,
}: {
  c: Chip;
  field: ChipField;
  result: SmartResult;
  onCorrect: (field: ChipField, value: string) => void;
}) {
  const choices = chipChoices(field, result);
  return (
    <Select
      value={String(result.current[field])}
      onValueChange={(v) => {
        if (v != null && String(v) !== String(result.current[field])) onCorrect(field, String(v));
      }}
    >
      <SelectPrimitive.Trigger
        title={CHIP_TITLE[c.kind]}
        aria-label={`${FIELD_NAME[field]}: ${c.label}${c.kind === "assumed" ? " (assumed)" : c.kind === "set" ? " (changed)" : ""}. Change`}
        className={cn(
          chipCls(c.kind),
          "cursor-pointer outline-none transition-[box-shadow,background-color] focus-visible:ring-[3px] focus-visible:ring-brand/40",
          c.kind === "read" && "hover:bg-brand/30",
          c.kind === "assumed" && "hover:border-solid hover:border-primary/40 hover:text-foreground",
          c.kind === "set" && "hover:bg-primary/85"
        )}
      >
        <ChipFace c={c} menu />
      </SelectPrimitive.Trigger>
      <SelectContent alignItemWithTrigger={false} align="start" className="w-auto min-w-44">
        {choices.map((o) => (
          <SelectItem key={o.value} value={o.value}>
            {o.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

const fmt = (bytes: number, unit: DriveSizeUnit = "TB") => formatBytes(bytes, unit);
const perSite = (nodes: number, dc: number) => (dc > 1 ? `${nodes / dc} per site × ${dc} sites` : "1 site");
const primaryBtn =
  "inline-flex h-10 items-center justify-center gap-2 rounded-[10px] bg-primary px-4 font-semibold text-primary-foreground transition-colors hover:bg-primary/85";
const secondaryBtn =
  "inline-flex h-10 items-center justify-center gap-2 rounded-[10px] border border-border bg-card px-4 font-semibold transition-colors hover:border-primary/40";
const cardCls = "flex min-w-0 flex-col gap-3.5 rounded-2xl border bg-card px-4 py-[18px] shadow-[0_1px_2px_rgb(0_0_0/0.04)] sm:px-5";

function Badge({ children }: { children: React.ReactNode }) {
  return (
    <span className="inline-flex h-[22px] items-center gap-1 whitespace-nowrap rounded-full bg-brand/25 px-[9px] text-[11px] font-bold text-brand-ink-strong">
      <SparkleIcon className="size-[11px]" strokeWidth={2.5} />
      {children}
    </span>
  );
}

function NodeCount({ nodes, dc, line, scheme }: { nodes: number; dc: number; line: string; scheme: string }) {
  return (
    <div>
      <div className="flex items-baseline gap-2">
        <span className="text-[34px] font-semibold leading-9 tracking-[-0.03em] tabular-nums">{nodes}</span>
        <span className="text-sm font-semibold">nodes</span>
      </div>
      <div className="text-xs text-muted-foreground">{perSite(nodes, dc)}</div>
      <div className="mt-1.5 font-semibold">{line}</div>
      <div className="text-[13px] text-muted-foreground">{scheme}</div>
    </div>
  );
}

function Tolerance({ o }: { o: { tolerates: number; siteLoss: boolean } }) {
  return (
    <div className="flex items-center gap-2 rounded-lg bg-muted/60 px-2.5 py-2 text-xs text-ink-soft">
      <ShieldCheckIcon className="size-3.5 shrink-0 text-brand-ink" />
      {toleranceText(o)}
    </div>
  );
}

const hwLine = (o: PlanOption) => `${o.model.label} · ${o.input.drivesPerNode} × ${o.driveSize} TB`;
const gridCols = (n: number) => (n >= 3 ? "lg:grid-cols-3 md:grid-cols-2" : n === 2 ? "md:grid-cols-2" : "max-w-[440px]");

function CapacityAnswer({ a }: { a: Extract<SmartAnswer, { kind: "capacity" }> }) {
  const mode = usePerfMode();
  const unit = displayUnitFor(a.query.unit);
  if (a.empty) return <WarningBox>{a.empty}</WarningBox>;
  const transport: PerfTransport = "tcp";
  return (
    <section className="flex flex-col gap-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="font-semibold">
          {a.total} cluster{a.total === 1 ? "" : "s"} reach {fmt(a.need, unit)}
          {a.fixedNodes ? ` with ${a.fixedNodes} nodes` : ""}
          <span className="font-normal text-muted-foreground"> · {a.best.length === 1 ? "the best fit" : "the best of them"}</span>
        </h2>
        <Link href={a.plannerHref} className="inline-flex items-center gap-1 text-[13px] font-semibold text-brand-ink hover:underline">
          Compare all in the planner <ArrowRightIcon className="size-3.5" />
        </Link>
      </div>
      <div className={cn("grid grid-cols-1 gap-3", gridCols(a.best.length))}>
        {a.best.map(({ option: o, keys }) => (
          <article key={o.key} className={cn(cardCls, "border-[1.5px] border-brand/60")}>
            <div className="flex flex-wrap gap-1.5">
              {keys.map((k) => (
                <Badge key={k}>{SORT_LABELS[k]}</Badge>
              ))}
            </div>
            <NodeCount nodes={o.input.nodes} dc={o.result.dcCount} line={hwLine(o)} scheme={o.scheme} />
            <div className="flex flex-col gap-1.5">
              <div className="flex justify-between text-xs text-muted-foreground">
                <span>Net usable</span>
                <span className="font-semibold text-foreground tabular-nums">
                  {fmt(o.result.netUsableBytes, unit)} <span className="font-medium text-brand-ink">+{Math.max(0, Math.round(o.overshoot * 100))}%</span>
                </span>
              </div>
              <div className="text-[11px] text-muted-foreground">
                raw {fmt(o.result.rawBytes, unit)} · {Math.round(o.result.efficiency * 1000) / 10}% efficient
              </div>
              <div className="mt-1 flex flex-wrap gap-1.5">
                <LicenseBadge bytes={o.result.netUsableBytes} />
                <ThroughputBadge estimate={estimatePerformance(o.input.nodes, o.input.drivesPerNode, o.input, mode, o.model.media, transport)} />
              </div>
            </div>
            <Tolerance o={o} />
            <p className="text-xs leading-4 text-muted-foreground">{SORT_HINTS[keys[0]]}</p>
            <div className="mt-auto flex flex-wrap gap-2">
              <Link href={sizerHref(o)} className={cn(primaryBtn, "flex-1")}>
                Open in sizer <ArrowRightIcon className="size-4" />
              </Link>
              <PresentButton
                what={{
                  kind: "sizing",
                  input: o.input,
                  perf: estimatePerformance(o.input.nodes, o.input.drivesPerNode, o.input, mode, o.model.media, transport),
                  context: capacityContext(a.query),
                }}
                unit={unit}
                className="flex-1"
              />
            </div>
          </article>
        ))}
      </div>
      <PerfDisclaimer />
    </section>
  );
}

function ThroughputAnswer({ a }: { a: Extract<SmartAnswer, { kind: "throughput" }> }) {
  if (a.empty) return <WarningBox>{a.empty}</WarningBox>;
  const need = [a.query.read && `${a.query.read} GB/s read`, a.query.write && `${a.query.write} GB/s write`].filter(Boolean).join(" and ");
  return (
    <section className="flex flex-col gap-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="font-semibold">
          {a.total} cluster{a.total === 1 ? " is" : "s are"} estimated to reach {need}
          <span className="font-normal text-muted-foreground"> · the best of them</span>
        </h2>
        <Link href={a.href} className="inline-flex items-center gap-1 text-[13px] font-semibold text-brand-ink hover:underline">
          Compare all in the throughput planner <ArrowRightIcon className="size-3.5" />
        </Link>
      </div>
      <div className={cn("grid grid-cols-1 gap-3", gridCols(a.best.length))}>
        {a.best.map(({ option: o, keys }) => (
          <article key={o.key} className={cn(cardCls, "border-[1.5px] border-brand/60")}>
            <div className="flex flex-wrap gap-1.5">
              {keys.map((k) => (
                <Badge key={k}>{TP_PICK_LABELS[k]}</Badge>
              ))}
            </div>
            <NodeCount nodes={o.input.nodes} dc={o.result.dcCount} line={hwLine(o)} scheme={o.scheme} />
            <ThroughputBadge estimate={o.perf} />
            <div className="flex flex-col gap-1 text-xs text-muted-foreground">
              <div className="flex justify-between">
                <span>Net usable</span>
                <span className="font-semibold text-foreground tabular-nums">{fmt(o.result.netUsableBytes)}</span>
              </div>
              <div className="flex justify-between">
                <span>Node count set by</span>
                <span className="font-semibold text-foreground">{LIMIT_LABELS[o.limit]}</span>
              </div>
            </div>
            <Tolerance o={o} />
            <p className="text-xs leading-4 text-muted-foreground">{TP_PICK_HINTS[keys[0]]}</p>
            <div className="mt-auto flex flex-wrap gap-2">
              <Link href={sizerHref(o)} className={cn(primaryBtn, "flex-1")}>
                Open in sizer <ArrowRightIcon className="size-4" />
              </Link>
              <PresentButton
                what={{ kind: "sizing", input: o.input, perf: o.perf, context: throughputContext(a.query) }}
                unit={displayUnitFor(a.query.capUnit)}
                className="flex-1"
              />
            </div>
          </article>
        ))}
      </div>
      <PerfDisclaimer />
    </section>
  );
}

function FixedAnswer({ a }: { a: Extract<SmartAnswer, { kind: "fixed" }> }) {
  if (a.empty || !a.options.length) return <WarningBox>{a.empty}</WarningBox>;
  const [main, ...rest] = a.options;
  return (
    <section className="flex flex-col gap-3">
      <FixedCard o={main} target={a.target} badge={a.picked ? undefined : "Most usable"} big />
      {rest.length > 0 && (
        <>
          <h2 className="mt-1 font-semibold">Other protections for the same hardware</h2>
          <div className={cn("grid grid-cols-1 gap-3", gridCols(rest.length))}>
            {rest.map((o) => (
              <FixedCard key={o.scheme + o.input.policyType} o={o} target={a.target} />
            ))}
          </div>
        </>
      )}
      <PerfDisclaimer />
    </section>
  );
}

function FixedCard({ o, target, badge, big }: { o: FixedOption; target?: number; badge?: string; big?: boolean }) {
  const r = o.result;
  const unit = o.input.driveSizeUnit;
  const meets = target ? r.netUsableBytes >= target : undefined;
  return (
    <article className={cn(cardCls, big ? "border-[1.5px] border-brand/60" : "border-border/80")}>
      {badge && (
        <div>
          <Badge>{badge}</Badge>
        </div>
      )}
      <div className={cn("grid grid-cols-1 gap-4", big && "md:grid-cols-[minmax(0,1fr)_auto] md:items-end")}>
        <div className="flex flex-col gap-1">
          <div className="text-xs text-muted-foreground">Net usable, writable</div>
          <div className={cn("font-semibold tracking-[-0.03em] tabular-nums", big ? "text-[44px] leading-[48px]" : "text-[30px] leading-9")}>
            {fmt(r.netUsableBytes, unit)}
          </div>
          <div className="text-[13px] text-muted-foreground">
            {o.input.nodes} nodes × {o.input.drivesPerNode} × {o.input.driveSize} {unit}
            {o.model ? ` · ${o.model.label}` : ""} · <span className="font-semibold text-foreground">{o.scheme}</span>
          </div>
          <div className="text-xs text-muted-foreground">
            of {fmt(r.rawBytes, unit)} raw · {Math.round(r.efficiency * 1000) / 10}% efficient · 90% stop-write · {perSite(o.input.nodes, r.dcCount)}
          </div>
        </div>
        <div className="flex flex-col gap-1.5">
          <LicenseBadge bytes={r.netUsableBytes} />
          <ThroughputBadge estimate={o.perf} />
        </div>
      </div>
      {meets !== undefined && (
        <div
          className={cn(
            "flex items-center gap-2 rounded-lg px-2.5 py-2 text-xs",
            meets ? "bg-brand/15 text-brand-ink-strong" : "bg-amber-500/10 text-amber-700 dark:text-amber-300"
          )}
        >
          <TargetIcon className="size-3.5 shrink-0" />
          {meets ? `Meets your ${fmt(target!, unit)} target` : `${fmt(target! - r.netUsableBytes, unit)} short of your ${fmt(target!, unit)} target`}
        </div>
      )}
      {r.warnings.map((w) => (
        <WarningBox key={w}>{w}</WarningBox>
      ))}
      <Tolerance o={o} />
      <div className="mt-auto flex flex-wrap gap-2">
        <Link href={o.href} className={cn(big ? primaryBtn : secondaryBtn, "w-fit")}>
          Open in sizer <ArrowRightIcon className="size-4" />
        </Link>
        <PresentButton what={{ kind: "sizing", input: o.input, perf: o.perf }} unit={unit} />
      </div>
    </article>
  );
}

function ExpandAnswer({ a }: { a: Extract<SmartAnswer, { kind: "expand" }> }) {
  const { plan, x } = a;
  const unit = plan.unit;
  if (a.already && x.before) {
    return (
      <TipBox icon>
        Today&apos;s {plan.cNodes} nodes already give {fmt(x.before.netUsableBytes, unit)} usable, above the {fmt(a.target!, unit)} you asked for. No nodes need
        adding.
      </TipBox>
    );
  }
  if (a.reached === false) return <WarningBox>Adding up to 2,000 nodes of this kind doesn&apos;t reach {fmt(a.target!, unit)}. Try bigger nodes or another protection.</WarningBox>;
  if (!x.before || !x.after) {
    return <WarningBox>{x.notes[0]?.text ?? "This expansion can't be worked out as described. Open it in Expand to adjust it."}</WarningBox>;
  }
  const pct = x.before.netUsableBytes > 0 ? Math.round((x.gain / x.before.netUsableBytes) * 100) : 0;
  return (
    <section className="flex flex-col gap-3">
      {a.target && (
        <div className="flex items-center gap-2 rounded-lg bg-brand/15 px-3 py-2 text-[13px] text-brand-ink-strong">
          <TargetIcon className="size-4 shrink-0" />
          Adding <strong className="font-semibold">{plan.aNodes} nodes</strong> reaches {fmt(x.after.net, unit)}, the fewest that meet {fmt(a.target, unit)}.
        </div>
      )}
      <article className={cn(cardCls, "border-[1.5px] border-brand/60")}>
        <div className="grid gap-4 md:grid-cols-[1fr_auto_1fr] md:items-center">
          <div className="flex flex-col gap-1">
            <div className="text-xs text-muted-foreground">Today · {plan.cNodes} nodes</div>
            <div className="text-[30px] font-semibold leading-9 tracking-[-0.03em] tabular-nums">{fmt(x.before.netUsableBytes, unit)}</div>
            <div className="text-xs text-muted-foreground">
              {plan.cDrives} × {plan.cSize} {unit} per node · {x.isEc ? `EC ${plan.ecK}+${plan.ecM}` : plan.policy === "RF_1DC" ? `RF${plan.rfCopies}` : `RF ${plan.rfDc1}+${plan.rfDc2}`}
            </div>
            <ThroughputBadge estimate={a.perf.before} label="Est. today" className="mt-1" />
          </div>
          <ArrowRightIcon className="size-5 text-muted-foreground max-md:rotate-90 max-md:justify-self-center" />
          <div className="flex flex-col gap-1">
            <div className="text-xs text-muted-foreground">
              After adding {plan.aNodes} × {plan.aDrives} × {plan.aSize} {unit} · {x.totalNodes} nodes
            </div>
            <div className="text-[30px] font-semibold leading-9 tracking-[-0.03em] tabular-nums">{fmt(x.after.net, unit)}</div>
            <div className="text-xs font-semibold text-brand-ink">
              +{fmt(x.gain, unit)} (+{pct}%){x.useNew ? ` · now EC ${x.nK}+${x.nM}` : ""}
            </div>
            <ThroughputBadge estimate={a.perf.after} label="Est. after" className="mt-1" />
          </div>
        </div>
        <div className="flex flex-wrap gap-1.5">
          <LicenseBadge bytes={x.after.net} label="To license after" extra={`+${((x.gain) / 1024 ** 4).toLocaleString("en-US", { maximumFractionDigits: 2 })} TiB`} />
        </div>
        {x.notes.map((n) => (n.tone === "warn" ? <WarningBox key={n.text}>{n.text}</WarningBox> : <TipBox key={n.text}>{n.text}</TipBox>))}
        <div className="flex flex-wrap gap-2">
          <Link href={a.href} className={cn(primaryBtn, "w-fit")}>
            Open in Expand <ArrowRightIcon className="size-4" />
          </Link>
          <PresentButton what={{ kind: "expansion", plan }} unit={unit} />
        </div>
      </article>
      <PerfDisclaimer />
    </section>
  );
}

function HardwareAnswer({ a }: { a: Extract<SmartAnswer, { kind: "hardware" }> }) {
  const flags = useFeatures();
  const mode = usePerfMode();
  return (
    <section className={cn("grid grid-cols-1 gap-3", gridCols(a.models.length))}>
      {a.models.map((m) => {
        const spec = SPECS[m.id];
        const drives = a.drives && m.driveCounts.includes(a.drives) ? a.drives : Math.max(...m.driveCounts);
        const size = a.size && m.sizeOptions.includes(a.size) ? a.size : undefined;
        const perf = a.nodes ? estimatePerformance(a.nodes, drives, null, mode, m.media) : null;
        const q = new URLSearchParams({ hw: m.id, drives: String(drives) });
        if (size) q.set("size", String(size));
        if (a.nodes) q.set("nodes", String(a.nodes));
        return (
          <article key={m.id} className={cn(cardCls, "border-border/80")}>
            <div className="flex items-center gap-2.5">
              <span className="inline-flex size-9 items-center justify-center rounded-xl bg-hero text-brand">
                <HardDriveIcon className="size-4" />
              </span>
              <div>
                <div className="font-semibold">{m.label} node</div>
                <div className="text-xs text-muted-foreground">
                  {m.driveCounts.join(" or ")} drives · {m.sizeOptions.join(" / ")} TB{m.nodesPerChassis > 1 ? ` · ${m.nodesPerChassis} nodes per chassis` : ""}
                </div>
              </div>
            </div>
            {spec && (
              <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1.5 text-[13px]">
                {(
                  [
                    ["CPU", spec.cpu],
                    ["Memory", spec.memory],
                    ["Data drives", spec.dataDrives],
                    ["Metadata", spec.metadataDrives],
                    ["Network", `${spec.baseNic} · ${spec.maxBandwidth}`],
                  ] as const
                ).map(([k, v]) => (
                  <div key={k} className="contents">
                    <dt className="text-muted-foreground">{k}</dt>
                    <dd>{v}</dd>
                  </div>
                ))}
              </dl>
            )}
            {a.nodes && (
              <div className="flex flex-col gap-1.5">
                <div className="text-xs text-muted-foreground">
                  {a.nodes} nodes × {drives} × {size ?? Math.max(...m.sizeOptions)} TB ={" "}
                  <span className="font-semibold text-foreground">{fmt(a.nodes * drives * (size ?? Math.max(...m.sizeOptions)) * 1e12)} raw</span>
                </div>
                <ThroughputBadge estimate={perf} />
              </div>
            )}
            {flags.hardware && (
              <Link href={`/hardwarespec?${q}`} className={cn(secondaryBtn, "mt-auto w-fit")}>
                Open in the hardware guide <ArrowRightIcon className="size-4" />
              </Link>
            )}
          </article>
        );
      })}
    </section>
  );
}

function Clarify({ a, onAsk }: { a: Extract<SmartAnswer, { kind: "clarify" }>; onAsk: (q: string) => void }) {
  return (
    <section className="flex flex-col gap-3 rounded-2xl border border-dashed border-control bg-card px-5 py-[18px]">
      <p className="text-[15px] font-medium">{a.message}</p>
      <div className="flex flex-col gap-1.5">
        <span className="text-xs text-muted-foreground">For example</span>
        {a.examples.map((ex) => (
          <button
            key={ex}
            type="button"
            onClick={() => onAsk(ex)}
            className="w-fit rounded-lg bg-muted/70 px-2.5 py-1.5 text-left text-[13px] text-ink-soft transition-colors hover:bg-muted hover:text-foreground"
          >
            “{ex}”
          </button>
        ))}
      </div>
    </section>
  );
}
