"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ArrowRightIcon, GaugeIcon, ShieldCheckIcon, SparkleIcon } from "lucide-react";

import { cn } from "@/lib/utils";
import { PresentButton, throughputContext } from "@/components/presentation-view";
import { CompareAll, PicksLayout } from "@/components/picks-layout";
import { Term } from "@/components/term";
import { andList, sizingSummary } from "@/lib/plain-summary";
import { FAMILY_HINTS, SITE_HINTS } from "@/lib/glossary";
import { rateForWindow, roundRateUp, type AmountUnit } from "@/lib/helpers";
import { useTrackSizing } from "@/lib/track";
import { LicenseBadge, NumberField, PerfDisclaimer, WarningBox } from "@/components/sizer-ui";
import { usePerfMode } from "@/components/feature-flags";
import { formatGBps, perfBasisNote, fmtUplift, FLASH_REFERENCE, FLASH_RDMA_REFERENCE, RDMA_UPLIFT, TRANSPORT_LABELS, type PerfTransport } from "@/lib/performance";
import { formatBytes, type DcCount } from "@/lib/calculator";
import type { FormFactor } from "@/lib/hardware";
import {
  displayUnitFor,
  familiesFor,
  sizerHref,
  sortOptions,
  toleranceText,
  MAX_NODES,
  SORT_LABELS,
  TARGET_UNITS,
  type PolicyFamily,
  type SortKey,
} from "@/lib/planner";
import {
  throughputOptions,
  tpHighlights,
  TP_PICK_HINTS,
  TP_PICK_LABELS,
  tpChassisChoices,
  tpDriveSizeChoices,
  tpQueryToSearch,
  DEFAULT_TP_QUERY,
  HEADROOM_CHOICES,
  LIMIT_LABELS,
  type Limit,
  type MediaChoice,
  type ThroughputOption,
  type TpPickKey,
  type ThroughputQuery,
} from "@/lib/throughput-planner";

const QUICK: [number, number][] = [
  [5, 2],
  [10, 5],
  [25, 10],
  [50, 25],
  [100, 50],
];

const FAMILY_LABELS: Record<PolicyFamily, string> = { any: "Any", rf: "Replication", ec: "Erasure coding" };
const MEDIA_LABELS: Record<MediaChoice, string> = { any: "Any", hdd: "HDD", flash: "Flash" };
const SORT_KEYS: SortKey[] = ["nodes", "raw", "resilient"];
const TABLE_ROWS = 10;
const TABLE_COLS = "grid-cols-[minmax(0,1.15fr)_56px_minmax(0,0.9fr)_minmax(0,1.1fr)_minmax(0,1.1fr)_minmax(0,1fr)_56px]";
const WHY: Record<TpPickKey, string> = {
  nodes: "needs the fewest servers",
  hdd: "is the smallest HDD cluster that gets there (HDD gives far more space per server)",
  flash: "is the smallest flash cluster that gets there (flash gives far more speed per server)",
  resilient: "survives the most failures without many more servers",
};

const LIMIT_WHY: Record<Limit, string> = {
  read: "the read speed you need",
  write: "the write speed you need",
  capacity: "the usable space you asked for",
  minimum: "the minimum the protection scheme needs",
};

const EXAMPLES: { label: string; hint: string; read: number; write: number; media: MediaChoice }[] = [
  { label: "Nightly backups", hint: "Write 200 TB in an 8-hour window, about 7 GB/s", read: 0, write: 7, media: "hdd" },
  { label: "Fast restores", hint: "Read 100 TB back in 4 hours, about 7 GB/s, while backups write 3 GB/s", read: 7, write: 3, media: "hdd" },
  { label: "Media streaming", hint: "Mostly reads: 20 GB/s read, 2 GB/s write", read: 20, write: 2, media: "any" },
  { label: "AI training", hint: "Heavy reads: 50 GB/s read, 10 GB/s write, on flash", read: 50, write: 10, media: "flash" },
];
const READ_COLOR = "bg-viz-navy";
const WRITE_COLOR = "bg-viz-lime";

const nf = (v: number, d = 0) => v.toLocaleString("en-US", { maximumFractionDigits: d });

function Seg<T extends string>({
  options,
  value,
  onChange,
  label,
  small,
}: {
  options: readonly T[];
  value: T;
  onChange: (v: T) => void;
  label: (v: T) => string;
  small?: boolean;
}) {
  return (
    <div className="flex gap-0.5 rounded-[9px] bg-muted p-[3px]">
      {options.map((o) => (
        <button
          key={o}
          type="button"
          aria-pressed={value === o}
          onClick={() => onChange(o)}
          className={cn(
            "whitespace-nowrap rounded-[7px] font-semibold transition-colors",
            small ? "h-[26px] px-2.5 text-xs" : "h-[30px] flex-1 px-1 text-[12.5px]",
            value === o ? "bg-card text-foreground shadow-[0_1px_2px_rgb(0_0_0/0.08)]" : "text-muted-foreground hover:text-foreground"
          )}
        >
          {label(o)}
        </button>
      ))}
    </div>
  );
}

function chipClass(on: boolean) {
  return cn(
    "h-7 whitespace-nowrap rounded-full border-[1.5px] px-2.5 text-xs font-semibold tabular-nums transition-colors",
    on ? "border-primary bg-primary/[0.06] text-foreground" : "border-border bg-card text-muted-foreground hover:border-primary/40"
  );
}

function hardwareLine(o: ThroughputOption) {
  return `${o.model.label} · ${o.input.drivesPerNode} × ${o.driveSize} TB`;
}

function perSite(o: ThroughputOption) {
  const where = o.result.dcCount > 1 ? `${o.result.nodesPerDc} per site` : "single site";
  const chassis = o.model.nodesPerChassis;
  return chassis > 1 ? `${where} · ${o.input.nodes / chassis} chassis` : where;
}

/** Estimated throughput against the requirement: the fill is the estimate, the dark line the requirement. */
function MeterBar({ value, need, color, thick }: { value: number; need: number; color: string; thick?: boolean }) {
  const scale = Math.max(value, need) || 1;
  return (
    <div className={cn("relative rounded-full bg-muted", thick ? "h-2.5" : "h-2")}>
      <div className={cn("h-full rounded-full", color)} style={{ width: `${(value / scale) * 100}%` }} />
      {need > 0 && (
        <div
          className={cn("absolute w-0.5 rounded-[1px] bg-foreground", thick ? "-top-[3px] h-4" : "-top-0.5 h-3")}
          style={{ left: `calc(${(need / scale) * 100}% - 1px)` }}
        />
      )}
    </div>
  );
}

function spare(value: number, need: number) {
  return need > 0 ? `+${Math.max(0, Math.round((value / need - 1) * 100))}%` : null;
}

function Meter({ label, value, need, color, thick }: { label: string; value: number; need: number; color: string; thick?: boolean }) {
  return (
    <div className="flex flex-col gap-1">
      <div className="flex justify-between text-xs text-muted-foreground">
        <span>{label}</span>
        <span className="font-semibold text-foreground tabular-nums">
          {formatGBps(value)} {need > 0 && <span className="font-medium text-brand-ink">{spare(value, need)}</span>}
        </span>
      </div>
      <MeterBar value={value} need={need} color={color} thick={thick} />
    </div>
  );
}

function LimitChip({ o }: { o: ThroughputOption }) {
  return (
    <span className="inline-flex h-[22px] w-fit items-center whitespace-nowrap rounded-full bg-muted px-[9px] text-[11px] font-semibold text-muted-foreground">
      Set by {LIMIT_LABELS[o.limit].toLowerCase()}
    </span>
  );
}

function openOption(e: React.MouseEvent) {
  if (e.metaKey || e.ctrlKey || e.shiftKey) return;
  window.scrollTo(0, 0);
}

export function ThroughputPlanner({ initial }: { initial: ThroughputQuery }) {
  const perfMode = usePerfMode();
  const [q, setQ] = useState<ThroughputQuery>(initial);
  const [sort, setSort] = useState<SortKey>("nodes");
  const [showAll, setShowAll] = useState(false);

  const options = useMemo(() => throughputOptions(q, perfMode), [q, perfMode]);
  const best = useMemo(() => tpHighlights(options, q.media), [options, q.media]);
  const sorted = useMemo(() => sortOptions(options, sort), [options, sort]);
  useTrackSizing("plan", options.length > 0 ? `tp:${tpQueryToSearch(q)}` : null, {
    kind: "throughput",
    read: q.read,
    write: q.write,
    dc: q.dc,
    options: options.length,
  });

  // Bars and "+x%" compare against what was asked for; headroom only raises the node count.
  const needRead = q.read;
  const needWrite = q.write;
  const hasNeed = q.read > 0 || q.write > 0;
  const capUnit = displayUnitFor(q.capUnit);
  const fmt = (b: number) => formatBytes(b, capUnit);
  const bestKeys = new Set(best.map((h) => h.option.key));
  const nodeCounts = options.map((o) => o.input.nodes);
  const mediaCount = new Set(options.map((o) => o.model.media)).size;
  const chassis = ["any", ...tpChassisChoices(q.media)] as (FormFactor | "any")[];
  const sizes = tpDriveSizeChoices(q.media, q.formFactor);
  const families = familiesFor(q.dc);
  const anyFlash = options.some((o) => o.model.media === "flash");

  useEffect(() => {
    const search = tpQueryToSearch(q);
    window.history.replaceState(null, "", search ? `/throughput?${search}` : "/throughput");
  }, [q]);

  function update(patch: Partial<ThroughputQuery>) {
    setQ((prev) => {
      const next = { ...prev, ...patch };
      if (next.formFactor !== "any" && !tpChassisChoices(next.media).includes(next.formFactor)) next.formFactor = "any";
      if (next.driveSize && !tpDriveSizeChoices(next.media, next.formFactor).includes(next.driveSize)) next.driveSize = 0;
      if (!familiesFor(next.dc).includes(next.family)) next.family = familiesFor(next.dc)[0];
      return next;
    });
    setShowAll(false);
  }

  const picks = best.length === 1 ? "One pick" : best.length === 2 ? "Two picks" : "Three picks";
  const emptyText = !hasNeed
    ? "Enter the read and write throughput you need, or pick a quick target, and we'll try every appliance, drive layout and protection scheme."
    : `No configuration is estimated to meet this within ${MAX_NODES.toLocaleString()} nodes with these constraints. Try fewer restrictions, or flash for high throughput.`;
  const rows = showAll ? sorted : sorted.slice(0, TABLE_ROWS);
  const needText = andList([q.read > 0 ? `${nf(q.read, 1)} GB/s read` : "", q.write > 0 ? `${nf(q.write, 1)} GB/s write` : ""].filter(Boolean));

  const whyText = (o: ThroughputOption, keys: TpPickKey[]) =>
    `Of the ${options.length} clusters estimated to reach ${needText}, this one ${andList(keys.map((k) => WHY[k]))}. ` +
    `Its server count is set by ${LIMIT_WHY[o.limit]}. It is estimated at ${formatGBps(o.perf.read)} read and ${formatGBps(o.perf.write)} write ` +
    `over ${TRANSPORT_LABELS[o.perf.transport]}, with ${fmt(o.result.netUsableBytes)} of usable space. Estimates, not guarantees.`;

  const pickCard = (o: ThroughputOption, keys: TpPickKey[]) => (
      <article
        key={o.key}
        className="flex min-w-0 flex-col gap-3.5 rounded-2xl border-[1.5px] border-brand/60 bg-card px-4 py-[18px] sm:px-5 shadow-[0_1px_2px_rgb(0_0_0/0.04)] animate-in fade-in slide-in-from-bottom-1 duration-200"
      >
        <div className="flex flex-wrap gap-1.5">
          {keys.map((k) => (
            <span
              key={k}
              className="inline-flex h-[22px] items-center gap-1 whitespace-nowrap rounded-full bg-brand/25 px-[9px] text-[11px] font-bold text-brand-ink-strong"
            >
              <SparkleIcon className="size-[11px]" strokeWidth={2.5} />
              {TP_PICK_LABELS[k]}
            </span>
          ))}
          <LimitChip o={o} />
        </div>
        <div>
          <div className="flex items-baseline gap-2">
            <span className="text-[34px] font-semibold leading-9 tracking-[-0.03em] tabular-nums">{o.input.nodes}</span>
            <span className="text-sm font-semibold">nodes</span>
          </div>
          <div className="text-xs text-muted-foreground">{perSite(o)}</div>
          <div className="mt-1.5 font-semibold">{hardwareLine(o)}</div>
          <div className="text-[13px] text-muted-foreground">{o.scheme}</div>
        </div>
        <div className="flex flex-col gap-2.5" title={perfBasisNote(o.perf)}>
          <Meter label="Est. read" value={o.perf.read} need={needRead} color={READ_COLOR} thick />
          <Meter label="Est. write" value={o.perf.write} need={needWrite} color={WRITE_COLOR} thick />
          {o.perf.alt && (
            <div className="flex justify-between gap-2 text-xs text-muted-foreground tabular-nums">
              <span>
                Est. over {TRANSPORT_LABELS[o.perf.alt.transport].replace("S3 over ", "")}
                {o.perf.alt.derived && "*"}
              </span>
              <span>
                R <span className="font-semibold text-foreground">{formatGBps(o.perf.alt.read)}</span> · W{" "}
                <span className="font-semibold text-foreground">{formatGBps(o.perf.alt.write)}</span>
              </span>
            </div>
          )}
        </div>
        <div className="flex flex-col gap-1.5">
          <div className="flex justify-between text-xs text-muted-foreground">
            <span>Net usable</span>
            <span className="font-semibold text-foreground tabular-nums">{fmt(o.result.netUsableBytes)}</span>
          </div>
          <LicenseBadge bytes={o.result.netUsableBytes} />
        </div>
        <div className="flex items-center gap-2 rounded-lg bg-muted/60 px-2.5 py-2 text-xs text-ink-soft">
          <ShieldCheckIcon className="size-3.5 shrink-0 text-brand-ink" />
          {toleranceText(o)}
        </div>
        <p className="text-xs leading-4 text-muted-foreground">{TP_PICK_HINTS[keys[0]]}</p>
        <div className="mt-auto flex flex-wrap gap-2">
          <Link
            href={sizerHref(o)}
            scroll={false}
            onClick={openOption}
            className="inline-flex h-10 flex-1 items-center justify-center gap-2 whitespace-nowrap rounded-[10px] bg-primary px-4 font-semibold text-primary-foreground transition-colors hover:bg-primary/85"
          >
            Use this <ArrowRightIcon className="size-4" />
          </Link>
          <PresentButton
            what={{ kind: "sizing", input: o.input, perf: o.perf, context: throughputContext(q) }}
            unit={capUnit}
            className="flex-1"
          />
        </div>
      </article>
  );
  const heroField =
    "h-[64px] w-[120px] rounded-[14px] border-white/[0.18] bg-white/[0.08] px-4 text-[36px] font-semibold tracking-[-0.03em] text-white shadow-none placeholder:text-white/30 focus:border-brand focus:ring-brand/30 sm:w-[150px]";

  return (
    <div className="flex flex-col gap-6">
      {/* hero */}
      <section className="relative grid items-center gap-6 overflow-hidden rounded-[18px] bg-hero px-5 py-[26px] text-white sm:px-[30px] lg:grid-cols-[minmax(0,1fr)_auto] lg:gap-8">
        <div aria-hidden className="pointer-events-none absolute -right-[60px] -top-[90px] size-80 rounded-full bg-brand/[0.14] blur-[40px]" />
        <div className="relative flex min-w-0 flex-col gap-3.5">
          <div className="text-[13px] text-white/65">I need</div>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2.5">
            <NumberField min={0} step="any" placeholder="10" value={q.read} onChange={(read) => update({ read: Math.max(0, read) })} className={heroField} aria-label="Read throughput, GB/s" />
            <span className="whitespace-nowrap text-[20px] font-semibold tracking-[-0.02em]">
              GB/s <Term k="throughput" tone="dark">read</Term>
            </span>
            <span className="text-white/40">and</span>
            <NumberField min={0} step="any" placeholder="5" value={q.write} onChange={(write) => update({ write: Math.max(0, write) })} className={heroField} aria-label="Write throughput, GB/s" />
            <span className="whitespace-nowrap text-[20px] font-semibold tracking-[-0.02em]">GB/s write</span>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-[13px]">
            <span className="text-white/55">and at least</span>
            <NumberField
              min={0}
              step="any"
              placeholder="optional"
              value={q.capacity}
              onChange={(capacity) => update({ capacity: Math.max(0, capacity) })}
              aria-label="Minimum usable capacity"
              className="h-9 w-[104px] rounded-[9px] border-white/[0.18] bg-white/[0.08] px-3 text-base font-semibold text-white shadow-none placeholder:text-sm placeholder:font-normal placeholder:text-white/35 focus:border-brand focus:ring-brand/30"
            />
            <div className="flex gap-0.5 rounded-[9px] border border-white/[0.12] bg-white/[0.08] p-0.5">
              {TARGET_UNITS.map((u) => (
                <button
                  key={u}
                  type="button"
                  aria-pressed={q.capUnit === u}
                  onClick={() => update({ capUnit: u })}
                  className={cn(
                    "h-7 rounded-[7px] px-2.5 text-xs font-semibold transition-colors",
                    q.capUnit === u ? "bg-brand text-brand-foreground" : "text-white/75 hover:text-white"
                  )}
                >
                  {u}
                </button>
              ))}
            </div>
            <span className="text-white/55">usable</span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs text-white/55">Quick targets</span>
            {QUICK.map(([r, w]) => {
              const on = q.read === r && q.write === w;
              return (
                <button
                  key={`${r}-${w}`}
                  type="button"
                  onClick={() => update({ read: r, write: w })}
                  className={cn(
                    "h-7 whitespace-nowrap rounded-full border px-3 text-xs font-semibold transition-colors",
                    on ? "border-brand bg-brand/20 text-white" : "border-white/20 text-white/75 hover:border-brand hover:text-white"
                  )}
                >
                  {r} / {w} GB/s
                </button>
              );
            })}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs text-white/55">Examples</span>
            {EXAMPLES.map((e) => (
              <button
                key={e.label}
                type="button"
                title={e.hint}
                onClick={() => update({ read: e.read, write: e.write, media: e.media, formFactor: "any", driveSize: 0 })}
                className="h-7 whitespace-nowrap rounded-full border border-white/20 px-3 text-xs font-semibold text-white/75 transition-colors hover:border-brand hover:text-white"
              >
                {e.label}
              </button>
            ))}
          </div>
          <WindowHelper onUse={(dir, rate) => update(dir === "write" ? { write: rate } : { read: rate })} />
        </div>
        <div className="relative flex min-w-0 flex-col gap-1.5 lg:min-w-[240px] lg:items-end lg:text-right">
          {options.length > 0 ? (
            <>
              <div className="text-xs text-white/65">Ways to get there</div>
              <div className="text-[44px] font-semibold leading-[48px] tracking-[-0.035em] tabular-nums">{options.length}</div>
              <div className="max-w-[260px] text-pretty text-[13px] text-white/65">
                From {Math.min(...nodeCounts)} to {Math.max(...nodeCounts)} nodes
                {mediaCount > 1 ? ", HDD and flash" : ""}. Our recommendation is below, then {picks === "One pick" ? "the full list" : "other good options"}.
              </div>
            </>
          ) : (
            <div className="max-w-[280px] text-pretty text-[13px] text-white/75">{emptyText}</div>
          )}
        </div>
      </section>

      <div className="grid items-start gap-6 lg:grid-cols-[260px_minmax(0,1fr)]">
        {/* constraints */}
        <aside className="flex flex-col gap-[18px] rounded-2xl border border-border/80 bg-card px-[18px] pb-5 pt-[18px] lg:sticky lg:top-[84px]">
          <div className="flex items-baseline justify-between">
            <span className="font-semibold">Constraints</span>
            <button
              type="button"
              onClick={() =>
                update({ headroom: 0, dc: DEFAULT_TP_QUERY.dc, media: "any", formFactor: "any", driveSize: 0, family: "any", transport: "tcp" })
              }
              className="text-xs font-medium text-muted-foreground underline underline-offset-2 hover:text-foreground"
            >
              Reset
            </button>
          </div>
          <div className="flex flex-col gap-2">
            <div className="flex items-center gap-1.5 text-[13px] font-medium">
              Protocol <Term k="transport" />
            </div>
            <Seg options={["tcp", "rdma"] as PerfTransport[]} value={q.transport} onChange={(transport) => update({ transport })} label={(t) => TRANSPORT_LABELS[t]} />
            {q.transport === "rdma" && (
              <span className="text-xs leading-4 text-muted-foreground">
                Flash over RDMA is tested; HDD over RDMA is derived from the flash uplift ({fmtUplift(RDMA_UPLIFT.read)} read, {fmtUplift(RDMA_UPLIFT.write)} write).
              </span>
            )}
          </div>
          <div className="flex flex-col gap-2">
            <div className="flex items-center gap-1.5 text-[13px] font-medium">
              Headroom <span className="font-normal text-muted-foreground">· on top of the need</span>
              <Term k="headroom" />
            </div>
            <div className="grid grid-cols-4 gap-1">
              {HEADROOM_CHOICES.map((h) => (
                <button key={h} type="button" aria-pressed={q.headroom === h} onClick={() => update({ headroom: h })} className={cn(chipClass(q.headroom === h), "h-8 rounded-[9px] px-1")}>
                  {h === 0 ? "None" : `+${h * 100}%`}
                </button>
              ))}
            </div>
          </div>
          <div className="flex flex-col gap-2">
            <div className="flex items-center gap-1.5 text-[13px] font-medium">
              Sites <span className="font-normal text-muted-foreground">· data centers</span>
              <Term k="sites" />
            </div>
            <div className="grid grid-cols-4 gap-1">
              {([1, 2, 3, 4] as DcCount[]).map((v) => (
                <button
                  key={v}
                  type="button"
                  aria-pressed={q.dc === v}
                  aria-label={`${v} data center${v === 1 ? "" : "s"}`}
                  onClick={() => update({ dc: v })}
                  className={cn(chipClass(q.dc === v), "h-9 rounded-[9px] text-sm")}
                >
                  {v}
                </button>
              ))}
            </div>
            <p className="text-xs leading-4 text-muted-foreground">{SITE_HINTS[q.dc]}</p>
          </div>
          <div className="flex flex-col gap-2">
            <div className="flex items-center gap-1.5 text-[13px] font-medium">
              Protection <Term k={q.family === "rf" ? "rf" : "ec"} />
            </div>
            {families.length > 1 ? (
              <>
                <Seg options={families} value={q.family} onChange={(family) => update({ family })} label={(f) => FAMILY_LABELS[f]} />
                <p className="text-xs leading-4 text-muted-foreground">{FAMILY_HINTS[q.family]}</p>
              </>
            ) : (
              <div className="rounded-lg bg-muted px-2.5 py-2 text-xs text-muted-foreground">Erasure coding spread across all {q.dc} sites.</div>
            )}
          </div>
          <div className="flex flex-col gap-2">
            <div className="text-[13px] font-medium">Drives</div>
            <Seg options={["any", "hdd", "flash"] as MediaChoice[]} value={q.media} onChange={(media) => update({ media })} label={(m) => MEDIA_LABELS[m]} />
            <div className="flex flex-wrap gap-1">
              {chassis.map((c) => (
                <button key={c} type="button" aria-pressed={q.formFactor === c} onClick={() => update({ formFactor: c })} className={chipClass(q.formFactor === c)}>
                  {c === "any" ? "Any chassis" : c.toUpperCase()}
                </button>
              ))}
            </div>
          </div>
          <div className="flex flex-col gap-2">
            <div className="text-[13px] font-medium">
              Drive size <span className="font-normal text-muted-foreground">· TB</span>
            </div>
            <div className="flex flex-wrap gap-1">
              {[0, ...sizes].map((v) => (
                <button key={v} type="button" aria-pressed={q.driveSize === v} onClick={() => update({ driveSize: v })} className={chipClass(q.driveSize === v)}>
                  {v === 0 ? "Any" : v}
                </button>
              ))}
            </div>
          </div>
          <div className="flex flex-col gap-1.5 border-t border-border pt-3 text-xs leading-4 text-muted-foreground">
            <span className="inline-flex w-fit items-center gap-1.5 rounded-full bg-muted px-2 py-0.5 font-medium">
              <GaugeIcon className="size-3" />
              {perfMode === "policy" ? "Writes scaled by policy" : "Figures as measured"}
            </span>
            <span>
              Every option keeps one <Term k="spare">spare node</Term> per site for rebuilds and survives at least two node failures.
            </span>
          </div>
        </aside>

        {/* results */}
        <div className="flex min-w-0 flex-col gap-6">
          {!hasNeed ? (
            <div className="rounded-2xl border border-dashed border-control px-6 py-10 text-center text-muted-foreground">
              Enter the throughput you need, or pick a quick target, to see which clusters are estimated to meet it.
            </div>
          ) : options.length === 0 ? (
            <WarningBox>{emptyText}</WarningBox>
          ) : (
            <>
              <PerfDisclaimer />
              <PicksLayout
                picks={best}
                card={pickCard}
                why={whyText(best[0].option, best[0].keys)}
                summary={sizingSummary(best[0].option.input, best[0].option.result, capUnit, best[0].option.perf)}
              />

              <section className="flex flex-col gap-3">
                <CompareAll count={options.length}>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="font-semibold">
                    All {options.length} options <span className="font-normal text-muted-foreground">· fill = estimate, line = need</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="hidden text-xs text-muted-foreground sm:inline">Sort by</span>
                    <Seg options={SORT_KEYS} value={sort} onChange={setSort} label={(k) => SORT_LABELS[k]} small />
                  </div>
                </div>
                <div className="overflow-x-auto rounded-2xl border border-border/80 bg-card">
                  <div className="min-w-[820px]">
                    <div className={cn("grid gap-3.5 border-b border-border px-4 py-2.5 text-[11px] font-semibold uppercase tracking-[0.05em] text-muted-foreground", TABLE_COLS)}>
                      <span>Hardware</span>
                      <span className="text-right">Nodes</span>
                      <span>Protection</span>
                      <span>Est. read</span>
                      <span>Est. write</span>
                      <span>Usable · set by</span>
                      <span />
                    </div>
                    {rows.map((o) => {
                      const isBest = bestKeys.has(o.key);
                      return (
                        <div
                          key={o.key}
                          className={cn(
                            "grid items-center gap-3.5 border-b border-muted px-4 py-2.5 transition-colors last:border-0 hover:bg-muted/60",
                            TABLE_COLS,
                            isBest && "bg-brand/[0.06]"
                          )}
                        >
                          <div className="flex min-w-0 items-center gap-2">
                            {isBest && <span className="size-1.5 shrink-0 rounded-full bg-brand" />}
                            <span className="text-[13px] font-semibold leading-[17px]">{hardwareLine(o)}</span>
                          </div>
                          <div className="whitespace-nowrap text-right tabular-nums">
                            <span className="font-semibold">{o.input.nodes}</span>
                            {o.result.dcCount > 1 && <span className="text-[11px] text-muted-foreground"> ({o.result.nodesPerDc}/site)</span>}
                          </div>
                          <div className="text-[13px] leading-[17px]">{o.scheme}</div>
                          {(
                            [
                              [o.perf.read, needRead, READ_COLOR],
                              [o.perf.write, needWrite, WRITE_COLOR],
                            ] as const
                          ).map(([v, need, color], i) => (
                            <div key={i} className="flex flex-col gap-1" title={perfBasisNote(o.perf)}>
                              <MeterBar value={v} need={need} color={color} />
                              <div className="whitespace-nowrap text-[11px] tabular-nums text-muted-foreground">
                                <span className="font-semibold text-foreground">{formatGBps(v)}</span>{" "}
                                {need > 0 && <span className="text-brand-ink">{spare(v, need)}</span>}
                              </div>
                              {o.perf.alt && (
                                <div className="whitespace-nowrap text-[11px] tabular-nums text-muted-foreground">
                                  {o.perf.alt.transport === "rdma" ? "RDMA" : "TCP"} {formatGBps(i === 0 ? o.perf.alt.read : o.perf.alt.write)}
                                </div>
                              )}
                            </div>
                          ))}
                          <div className="flex flex-col gap-1 text-[11px] text-muted-foreground">
                            <span className="whitespace-nowrap font-semibold text-foreground tabular-nums">{fmt(o.result.netUsableBytes)}</span>
                            <span>{LIMIT_LABELS[o.limit]}</span>
                          </div>
                          <Link
                            href={sizerHref(o)}
                            scroll={false}
                            onClick={openOption}
                            className="inline-flex h-[30px] items-center justify-center rounded-lg border border-border bg-card text-xs font-semibold transition-colors hover:border-primary"
                          >
                            Use
                          </Link>
                        </div>
                      );
                    })}
                  </div>
                </div>
                {sorted.length > TABLE_ROWS && (
                  <button
                    type="button"
                    onClick={() => setShowAll((v) => !v)}
                    className="self-start whitespace-nowrap text-[13px] font-semibold text-primary underline underline-offset-[3px]"
                  >
                    {showAll ? "Show fewer" : `Show all ${sorted.length} options`}
                  </button>
                )}
                </CompareAll>
                <p className="text-xs leading-4 text-muted-foreground">
                  Throughput is an estimate of client S3 throughput from tested nodes, not a guarantee, shown for the chosen protocol with the other one beneath:
                  HDD from 1U 12-drive and 4U 45-drive tests over S3 over TCP (*HDD over RDMA is derived from the flash uplift);
                  flash at{" "}
                  {q.transport === "rdma"
                    ? `${nf(FLASH_RDMA_REFERENCE.readPerNode, 1)} GB/s read and ${nf(FLASH_RDMA_REFERENCE.writePerNode, 1)} GB/s write per node over S3 over RDMA.`
                    : `${nf(FLASH_REFERENCE.readPerNode, 1)} GB/s read and ${nf(FLASH_REFERENCE.writePerNode, 1)} GB/s write per node over S3 over TCP.`}
                  {anyFlash &&
                    (q.transport === "rdma"
                      ? " RDMA flash figures need about 140 Gbit/s of RDMA networking per node."
                      : " Flash figures assume about 60 Gbit/s of network per node; on the base 2× 10 GbE a node tops out near 2.5 GB/s.")}{" "}
                  {q.headroom > 0 && `Requirements include +${q.headroom * 100}% headroom. `}
                  Pick one to open it in the sizer, where you can adjust it and save a share link.
                </p>
              </section>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

/** "Work it out from a time window": an amount of data moved in some hours, as a GB/s target. */
function WindowHelper({ onUse }: { onUse: (dir: "read" | "write", rate: number) => void }) {
  const [open, setOpen] = useState(false);
  const [amount, setAmount] = useState(200);
  const [unit, setUnit] = useState<AmountUnit>("TB");
  const [hours, setHours] = useState(8);
  const [dir, setDir] = useState<"read" | "write">("write");
  const rate = roundRateUp(rateForWindow(amount, unit, hours));
  const field =
    "h-9 w-[76px] rounded-lg border-white/[0.18] bg-white/[0.08] px-2.5 text-center text-base font-semibold text-white shadow-none focus:border-brand focus:ring-brand/30";
  const pill = (on: boolean) => cn("h-8 rounded-md px-2.5 text-xs font-bold", on ? "bg-brand text-brand-foreground" : "text-white/75 hover:text-white");
  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} className="w-fit text-left text-xs font-medium text-white/75 underline underline-offset-2 hover:text-white">
        Not sure what speed you need? Work it out from a backup or restore window
      </button>
    );
  }
  return (
    <div className="flex flex-col gap-2.5 rounded-xl border border-white/15 bg-white/[0.06] px-3.5 py-3 animate-in fade-in slide-in-from-bottom-1 duration-200">
      <div className="flex flex-wrap items-center gap-2 text-sm text-white/80">
        <div className="flex gap-0.5 rounded-lg bg-white/10 p-0.5" role="group" aria-label="Direction">
          <button type="button" aria-pressed={dir === "write"} onClick={() => setDir("write")} className={pill(dir === "write")}>
            Write (backup, ingest)
          </button>
          <button type="button" aria-pressed={dir === "read"} onClick={() => setDir("read")} className={pill(dir === "read")}>
            Read (restore, analytics)
          </button>
        </div>
        <NumberField min={0} step="any" value={amount} onChange={setAmount} aria-label="Amount of data" className={field} />
        <div className="flex gap-0.5 rounded-lg bg-white/10 p-0.5">
          {(["TB", "PB"] as AmountUnit[]).map((u) => (
            <button key={u} type="button" aria-pressed={unit === u} onClick={() => setUnit(u)} className={pill(unit === u)}>
              {u}
            </button>
          ))}
        </div>
        <span>in</span>
        <NumberField min={0} step="any" value={hours} onChange={setHours} aria-label="Hours" className={field} />
        <span>hours</span>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <span className="text-sm text-white/80">
          That needs about <strong className="font-semibold text-white">{rate.toLocaleString("en-US")} GB/s</strong> of {dir === "write" ? "writes" : "reads"}
        </span>
        <button
          type="button"
          disabled={!(rate > 0)}
          onClick={() => onUse(dir, rate)}
          className="inline-flex h-8 items-center rounded-lg bg-brand px-3 text-xs font-bold text-brand-foreground transition-colors hover:bg-brand/85 disabled:opacity-50"
        >
          Use as {dir} target
        </button>
        <button type="button" onClick={() => setOpen(false)} className="text-xs font-medium text-white/60 underline underline-offset-2 hover:text-white">
          Close
        </button>
      </div>
    </div>
  );
}
