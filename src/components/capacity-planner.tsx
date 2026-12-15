"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRightIcon, ShieldCheckIcon, SparkleIcon } from "lucide-react";

import { cn } from "@/lib/utils";
import { PresentButton, capacityContext } from "@/components/presentation-view";
import { CompareAll, PicksLayout } from "@/components/picks-layout";
import { Term } from "@/components/term";
import { andList, sizingSummary } from "@/lib/plain-summary";
import { FAMILY_HINTS, SITE_HINTS } from "@/lib/glossary";
import { grownCapacity, tidyUp } from "@/lib/helpers";
import { useTrackSizing } from "@/lib/track";
import { LicenseBadge, NumberField, PerfDisclaimer, ThroughputBadge, WarningBox } from "@/components/sizer-ui";
import { usePerfMode } from "@/components/feature-flags";
import { estimatePerformance, formatGBps, perfBasisNote } from "@/lib/performance";
import { formatBytes, formatLicenseTiB, type DcCount } from "@/lib/calculator";
import { HARDWARE_MODELS, type DriveMedia, type FormFactor } from "@/lib/hardware";
import {
  displayUnitFor,
  driveSizeChoices,
  familiesFor,
  highlights,
  planOptions,
  queryToSearch,
  sizerHref,
  sortOptions,
  targetBytes,
  toleranceText,
  MAX_NODES,
  SORT_HINTS,
  SORT_LABELS,
  TARGET_UNITS,
  DEFAULT_QUERY,
  type PlanOption,
  type PlannerQuery,
  type PolicyFamily,
  type SortKey,
  type TargetUnit,
} from "@/lib/planner";

const PLAN_KEY = "qs-plan";

// ── start switch ─────────────────────────────────────────────────────────────

/** "Start from: Hardware | Capacity target" on the Size page. Returns to the last planner search. */
export function StartSwitch({ value }: { value: "hardware" | "target" }) {
  const router = useRouter();
  const go = (to: "hardware" | "target") => {
    if (to === value) return;
    const saved = to === "target" ? sessionStorage.getItem(PLAN_KEY) : null;
    router.push(to === "hardware" ? "/new" : saved ?? "/new?start=target");
  };
  const options: ["hardware" | "target", string][] = [
    ["hardware", "Hardware"],
    ["target", "Capacity target"],
  ];
  return (
    <div className="flex items-center gap-2.5">
      <span className="whitespace-nowrap text-[13px] font-medium text-muted-foreground">Start from</span>
      <div className="inline-flex w-fit gap-0.5 rounded-[9px] bg-muted p-[3px]" role="tablist" aria-label="Start from">
        {options.map(([v, label]) => (
          <button
            key={v}
            type="button"
            role="tab"
            aria-selected={value === v}
            onClick={() => go(v)}
            className={cn(
              "h-7 whitespace-nowrap rounded-[7px] px-3 text-[13px] font-semibold transition-colors",
              value === v ? "bg-card text-foreground shadow-[0_1px_2px_rgb(0_0_0/0.08)]" : "text-muted-foreground hover:text-foreground"
            )}
          >
            {label}
          </button>
        ))}
      </div>
    </div>
  );
}

// ── planner ──────────────────────────────────────────────────────────────────

const QUICK_TARGETS: [number, TargetUnit][] = [
  [500, "TB"],
  [1, "PB"],
  [2, "PB"],
  [5, "PB"],
  [10, "PB"],
];

const FAMILY_LABELS: Record<PolicyFamily, string> = { any: "Any", rf: "Replication", ec: "Erasure coding" };
const MEDIA_LABELS: Record<DriveMedia, string> = { hdd: "HDD", flash: "Flash" };
const SORT_KEYS: SortKey[] = ["nodes", "raw", "resilient"];
const TABLE_ROWS = 10;
const TABLE_COLS = "grid-cols-[minmax(0,1.1fr)_56px_minmax(0,1fr)_minmax(0,1.5fr)_minmax(0,0.9fr)_56px]";
const WHY: Record<SortKey, string> = {
  nodes: "needs the fewest servers, which keeps rack space, power and network ports down",
  raw: "buys the least raw disk to reach your target",
  resilient: "survives the most failures without buying much more disk",
};

const EXAMPLES: { label: string; hint: string; target: number; unit: TargetUnit; dc: DcCount; media: DriveMedia }[] = [
  { label: "Backup repository", hint: "500 TB on one site, HDD", target: 500, unit: "TB", dc: 1, media: "hdd" },
  { label: "Video archive", hint: "2 PB on one site, HDD", target: 2, unit: "PB", dc: 1, media: "hdd" },
  { label: "Survive a site loss", hint: "1 PB across two sites, HDD", target: 1, unit: "PB", dc: 2, media: "hdd" },
  { label: "AI data lake", hint: "1 PB on one site, flash", target: 1, unit: "PB", dc: 1, media: "flash" },
];

/** "Not sure how much you need?": today's data plus yearly growth, turned into a target. */
function GrowthHelper({ onUse }: { onUse: (target: number, unit: TargetUnit) => void }) {
  const [open, setOpen] = useState(false);
  const [today, setToday] = useState(300);
  const [unit, setUnit] = useState<TargetUnit>("TB");
  const [growth, setGrowth] = useState(30);
  const [years, setYears] = useState(3);
  const target = tidyUp(grownCapacity(today, growth, years));
  const field =
    "h-9 w-[76px] rounded-lg border-white/[0.18] bg-white/[0.08] px-2.5 text-center text-base font-semibold text-white shadow-none focus:border-brand focus:ring-brand/30";
  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="w-fit text-left text-xs font-medium text-white/75 underline underline-offset-2 hover:text-white"
      >
        Not sure how much you need? Work it out from the data you have today
      </button>
    );
  }
  return (
    <div className="flex flex-col gap-2.5 rounded-xl border border-white/15 bg-white/[0.06] px-3.5 py-3 animate-in fade-in slide-in-from-bottom-1 duration-200">
      <div className="flex flex-wrap items-center gap-2 text-sm text-white/80">
        <span>I have</span>
        <NumberField min={0} step="any" value={today} onChange={setToday} aria-label="Data today" className={field} />
        <div className="flex gap-0.5 rounded-lg bg-white/10 p-0.5">
          {TARGET_UNITS.map((u) => (
            <button
              key={u}
              type="button"
              aria-pressed={unit === u}
              onClick={() => setUnit(u)}
              className={cn("h-8 rounded-md px-2 text-xs font-bold", unit === u ? "bg-brand text-brand-foreground" : "text-white/75 hover:text-white")}
            >
              {u}
            </button>
          ))}
        </div>
        <span>today, growing</span>
        <NumberField min={0} step="any" value={growth} onChange={setGrowth} aria-label="Growth per year, percent" className={field} />
        <span>% a year, for</span>
        <NumberField min={0} step="1" value={years} onChange={setYears} aria-label="Years to plan for" className={field} />
        <span>years</span>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <span className="text-sm text-white/80">
          You will need about{" "}
          <strong className="font-semibold text-white">
            {target.toLocaleString("en-US")} {unit}
          </strong>
          {growth > 0 && years > 0 ? "" : " (no growth)"}
        </span>
        <button
          type="button"
          disabled={!(target > 0)}
          onClick={() => onUse(target, unit)}
          className="inline-flex h-8 items-center rounded-lg bg-brand px-3 text-xs font-bold text-brand-foreground transition-colors hover:bg-brand/85 disabled:opacity-50"
        >
          Size for {target.toLocaleString("en-US")} {unit}
        </button>
        <button type="button" onClick={() => setOpen(false)} className="text-xs font-medium text-white/60 underline underline-offset-2 hover:text-white">
          Close
        </button>
      </div>
    </div>
  );
}

/** Light segmented control used in the Constraints rail and the sort switch. */
function Seg<T extends string>({
  options,
  value,
  onChange,
  label,
  small,
}: {
  options: T[];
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

function hardwareLine(o: PlanOption) {
  return `${o.model.label} · ${o.input.drivesPerNode} × ${o.driveSize} TB`;
}

function perSite(o: PlanOption) {
  const where = o.result.dcCount > 1 ? `${o.result.nodesPerDc} per site` : "single site";
  const chassis = o.model.nodesPerChassis;
  return chassis > 1 ? `${where} · ${o.input.nodes / chassis} chassis` : where;
}

/** Grey raw, lime usable, dark line at the target; widths relative to the largest raw in the list. */
function TargetBar({ o, maxRaw, need, thick }: { o: PlanOption; maxRaw: number; need: number; thick?: boolean }) {
  const pct = (b: number) => `${Math.min(100, (b / maxRaw) * 100)}%`;
  return (
    <div className={cn("relative rounded-full bg-muted", thick ? "h-2.5" : "h-2")}>
      <div className="h-full rounded-full bg-viz-grey" style={{ width: pct(o.result.rawBytes) }} />
      <div className="absolute inset-y-0 left-0 rounded-full bg-viz-lime" style={{ width: pct(o.result.netUsableBytes) }} />
      <div
        className={cn("absolute w-0.5 rounded-[1px] bg-foreground", thick ? "-top-[3px] h-4" : "-top-0.5 h-3")}
        style={{ left: pct(need) }}
      />
    </div>
  );
}

function openOption(e: React.MouseEvent) {
  if (e.metaKey || e.ctrlKey || e.shiftKey) return;
  window.scrollTo(0, 0);
}

export function CapacityPlanner({ initial }: { initial: PlannerQuery }) {
  const [q, setQ] = useState<PlannerQuery>(initial);
  const [sort, setSort] = useState<SortKey>("nodes");
  const [showAll, setShowAll] = useState(false);

  const options = useMemo(() => planOptions(q), [q]);
  const perfMode = usePerfMode();
  // Throughput figures exist for HDD nodes only.
  const perfOf = (o: (typeof options)[number]) =>
    estimatePerformance(o.input.nodes, o.input.drivesPerNode, o.input, perfMode, o.model.media);
  const best = useMemo(() => highlights(options), [options]);
  const sorted = useMemo(() => sortOptions(options, sort), [options, sort]);
  useTrackSizing("plan", options.length > 0 ? queryToSearch(q) : null, { target: q.target, unit: q.unit, dc: q.dc, options: options.length });
  const unit = displayUnitFor(q.unit);
  const fmt = (b: number) => formatBytes(b, unit);
  const need = targetBytes(q.target, q.unit);
  const maxRaw = options.length ? Math.max(...options.map((o) => o.result.rawBytes)) : 1;
  const bestKeys = new Set(best.map((h) => h.option.key));
  const nodeCounts = options.map((o) => o.input.nodes);
  const modelCount = new Set(options.map((o) => o.model.id)).size;

  const chassis = ["any", ...HARDWARE_MODELS.filter((m) => m.media === q.media).map((m) => m.formFactor)] as (FormFactor | "any")[];
  const sizes = driveSizeChoices(q.media, q.formFactor);
  const families = familiesFor(q.dc);
  const multiChassis = HARDWARE_MODELS.some(
    (m) => m.media === q.media && m.nodesPerChassis > 1 && (q.formFactor === "any" || q.formFactor === m.formFactor)
  );

  // Keep the search in the URL (shareable, and Back from the sizer returns here) and remember it
  // for the "Capacity target" switch.
  useEffect(() => {
    const url = `/new?${queryToSearch(q)}`;
    window.history.replaceState(null, "", url);
    sessionStorage.setItem(PLAN_KEY, url);
  }, [q]);

  function update(patch: Partial<PlannerQuery>) {
    setQ((prev) => {
      const next = { ...prev, ...patch };
      // Drop filters that no longer exist for the new media, chassis or site count.
      if (!HARDWARE_MODELS.some((m) => m.media === next.media && (next.formFactor === "any" || m.formFactor === next.formFactor))) {
        next.formFactor = "any";
      }
      if (next.driveSize && !driveSizeChoices(next.media, next.formFactor).includes(next.driveSize)) next.driveSize = 0;
      if (!familiesFor(next.dc).includes(next.family)) next.family = familiesFor(next.dc)[0];
      return next;
    });
    setShowAll(false);
  }

  const picks = best.length === 1 ? "One pick" : best.length === 2 ? "Two picks" : "Three picks";
  const emptyText =
    need <= 0
      ? "Type a number, or pick a quick target, and we'll try every appliance, drive size and protection scheme."
      : `No configuration reaches ${q.target} ${q.unit} within ${MAX_NODES.toLocaleString()} nodes with these constraints. Try larger drives, a denser chassis or fewer restrictions.`;
  const rows = showAll ? sorted : sorted.slice(0, TABLE_ROWS);

  const whyText = (o: PlanOption, keys: SortKey[]) =>
    `Of the ${options.length} ways to reach ${q.target} ${q.unit}, this one ${andList(keys.map((k) => WHY[k]))}. ` +
    `It gives ${fmt(o.result.netUsableBytes)} of usable space, ${Math.max(0, Math.round(o.overshoot * 100))}% above your target, ` +
    `and keeps a spare server at each site for repairs.`;

  const pickCard = (o: PlanOption, keys: SortKey[]) => (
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
              {SORT_LABELS[k]}
            </span>
          ))}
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
        {/* node map: one box per site */}
        <div className="flex gap-1.5" aria-hidden>
          {Array.from({ length: o.result.dcCount }, (_, site) => (
            <div key={site} className="flex min-h-[22px] flex-1 flex-wrap content-start gap-[3px] rounded-lg bg-muted p-1.5">
              {Array.from({ length: Math.min(o.result.nodesPerDc, 48) }, (_, n) => (
                <span key={n} className="size-[7px] rounded-[2px] bg-primary" />
              ))}
            </div>
          ))}
        </div>
        <div className="flex flex-col gap-1.5">
          <div className="flex justify-between text-xs text-muted-foreground">
            <span>Net usable</span>
            <span className="font-semibold text-foreground tabular-nums">
              {fmt(o.result.netUsableBytes)}{" "}
              <span className="font-medium text-brand-ink">+{Math.round(o.overshoot * 100)}%</span>
            </span>
          </div>
          <TargetBar o={o} maxRaw={maxRaw} need={need} thick />
          <div className="flex justify-between gap-2 text-[11px] text-muted-foreground">
            <span>
              raw {fmt(o.result.rawBytes)} · {Math.round(o.result.efficiency * 1000) / 10}% efficient
            </span>
            <span className="whitespace-nowrap">│ target</span>
          </div>
          <div className="mt-1 flex flex-wrap gap-1.5">
            <LicenseBadge bytes={o.result.netUsableBytes} />
            <ThroughputBadge estimate={perfOf(o)} />
          </div>
        </div>
        <div className="flex items-center gap-2 rounded-lg bg-muted/60 px-2.5 py-2 text-xs text-ink-soft">
          <ShieldCheckIcon className="size-3.5 shrink-0 text-brand-ink" />
          {toleranceText(o)}
        </div>
        <p className="text-xs leading-4 text-muted-foreground">{SORT_HINTS[keys[0]]}</p>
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
            what={{ kind: "sizing", input: o.input, perf: perfOf(o), context: capacityContext(q) }}
            unit={unit}
            className="flex-1"
          />
        </div>
      </article>
  );

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-4">
        <StartSwitch value="target" />

        {/* Target hero */}
        <section className="relative grid items-center gap-6 overflow-hidden rounded-[18px] bg-hero px-5 py-[26px] text-white sm:px-[30px] lg:grid-cols-[minmax(0,1fr)_auto] lg:gap-8">
          <div aria-hidden className="pointer-events-none absolute -right-[60px] -top-[90px] size-80 rounded-full bg-brand/[0.14] blur-[40px]" />
          <div className="relative flex min-w-0 flex-col gap-3.5">
            <div className="text-[13px] text-white/65">I need</div>
            <div className="flex flex-wrap items-center gap-3">
              <NumberField
                min={0}
                step="any"
                placeholder="2"
                value={q.target}
                onChange={(target) => update({ target: Math.max(0, target) })}
                className="h-[72px] w-[150px] rounded-[14px] border-white/[0.18] bg-white/[0.08] px-5 text-[44px] font-semibold tracking-[-0.03em] text-white shadow-none placeholder:text-white/30 focus:border-brand focus:ring-brand/30 sm:w-[200px]"
              />
              <div className="flex gap-0.5 rounded-xl border border-white/[0.12] bg-white/[0.08] p-1">
                {TARGET_UNITS.map((u) => (
                  <button
                    key={u}
                    type="button"
                    aria-pressed={q.unit === u}
                    onClick={() => update({ unit: u })}
                    className={cn(
                      "h-10 rounded-[9px] px-3 text-[15px] font-semibold transition-colors sm:px-3.5",
                      q.unit === u ? "bg-brand text-brand-foreground" : "text-white/75 hover:text-white"
                    )}
                  >
                    {u}
                  </button>
                ))}
              </div>
              <span className="whitespace-nowrap text-[22px] font-semibold tracking-[-0.02em]">
                of <Term k="usable" tone="dark">usable capacity</Term>
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs text-white/55">Quick targets</span>
              {QUICK_TARGETS.map(([t, u]) => {
                const on = q.target === t && q.unit === u;
                return (
                  <button
                    key={`${t}${u}`}
                    type="button"
                    onClick={() => update({ target: t, unit: u })}
                    className={cn(
                      "h-7 whitespace-nowrap rounded-full border px-3 text-xs font-semibold transition-colors",
                      on ? "border-brand bg-brand/20 text-white" : "border-white/20 text-white/75 hover:border-brand hover:text-white"
                    )}
                  >
                    {t} {u}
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
                  onClick={() => update({ target: e.target, unit: e.unit, dc: e.dc, media: e.media, family: "any", formFactor: "any", driveSize: 0 })}
                  className="h-7 whitespace-nowrap rounded-full border border-white/20 px-3 text-xs font-semibold text-white/75 transition-colors hover:border-brand hover:text-white"
                >
                  {e.label}
                </button>
              ))}
            </div>
            <GrowthHelper onUse={(target, unit) => update({ target, unit })} />
          </div>
          <div className="relative flex min-w-0 flex-col gap-1.5 lg:min-w-[240px] lg:items-end lg:text-right">
            {options.length > 0 ? (
              <>
                <div className="text-xs text-white/65">Ways to get there</div>
                <div className="text-[44px] font-semibold leading-[48px] tracking-[-0.035em] tabular-nums">{options.length}</div>
                <div className="max-w-[260px] text-pretty text-[13px] text-white/65">
                  From {Math.min(...nodeCounts)} to {Math.max(...nodeCounts)} nodes across {modelCount} hardware{" "}
                  {modelCount === 1 ? "model" : "models"}. Our recommendation is below, then {picks === "One pick" ? "the full list" : "other good options"}.
                </div>
              </>
            ) : (
              <div className="max-w-[280px] text-pretty text-[13px] text-white/75">{emptyText}</div>
            )}
          </div>
        </section>
      </div>

      <div className="grid items-start gap-6 lg:grid-cols-[260px_minmax(0,1fr)]">
        {/* Constraints */}
        <aside className="flex flex-col gap-[18px] rounded-2xl border border-border/80 bg-card px-[18px] pb-5 pt-[18px] lg:sticky lg:top-[84px]">
          <div className="flex items-baseline justify-between">
            <span className="font-semibold">Constraints</span>
            <button
              type="button"
              onClick={() =>
                update({ dc: DEFAULT_QUERY.dc, media: DEFAULT_QUERY.media, formFactor: "any", driveSize: 0, family: "any" })
              }
              className="text-xs font-medium text-muted-foreground underline underline-offset-2 hover:text-foreground"
            >
              Reset
            </button>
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
              <div className="rounded-lg bg-muted px-2.5 py-2 text-xs text-muted-foreground">
                Erasure coding spread across all {q.dc} sites.
              </div>
            )}
          </div>
          <div className="flex flex-col gap-2">
            <div className="text-[13px] font-medium">Drives</div>
            <Seg
              options={["hdd", "flash"] as DriveMedia[]}
              value={q.media}
              onChange={(media) => update({ media })}
              label={(m) => MEDIA_LABELS[m]}
            />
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
          <p className="border-t border-border pt-3 text-xs leading-4 text-muted-foreground">
            Every option keeps one <Term k="spare">spare node</Term> per site for rebuilds and survives at least two node failures.
          </p>
        </aside>

        {/* Results */}
        <div className="flex min-w-0 flex-col gap-6">
          {need <= 0 ? (
            <div className="rounded-2xl border border-dashed border-control px-6 py-10 text-center text-muted-foreground">
              Enter a capacity, or pick a quick target, to see which clusters reach it.
            </div>
          ) : options.length === 0 ? (
            <WarningBox>{emptyText}</WarningBox>
          ) : (
            <>
              <PicksLayout
                picks={best}
                card={pickCard}
                why={whyText(best[0].option, best[0].keys)}
                summary={sizingSummary(best[0].option.input, best[0].option.result, unit, perfOf(best[0].option))}
              />

              <section className="flex flex-col gap-3">
                <CompareAll count={options.length}>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="font-semibold">
                    All {options.length} options{" "}
                    <span className="font-normal text-muted-foreground">· grey raw, lime usable, line = target</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="hidden text-xs text-muted-foreground sm:inline">Sort by</span>
                    <Seg options={SORT_KEYS} value={sort} onChange={setSort} label={(k) => SORT_LABELS[k]} small />
                  </div>
                </div>
                <div className="overflow-x-auto rounded-2xl border border-border/80 bg-card">
                  <div className="min-w-[720px]">
                    <div
                      className={cn(
                        "grid gap-3.5 border-b border-border px-4 py-2.5 text-[11px] font-semibold uppercase tracking-[0.05em] text-muted-foreground",
                        TABLE_COLS
                      )}
                    >
                      <span>Hardware</span>
                      <span className="text-right">Nodes</span>
                      <span>Protection</span>
                      <span>Usable vs target</span>
                      <span>Survives</span>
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
                          <div className="flex flex-col gap-1">
                            <TargetBar o={o} maxRaw={maxRaw} need={need} />
                            <div className="flex justify-between gap-2 text-[11px] text-muted-foreground tabular-nums">
                              <span className="whitespace-nowrap">
                                {fmt(o.result.netUsableBytes)}{" "}
                                <span className="text-brand-ink">+{Math.round(o.overshoot * 100)}%</span>
                              </span>
                              <span className="whitespace-nowrap">raw {fmt(o.result.rawBytes)}</span>
                            </div>
                            <div className="whitespace-nowrap text-[11px] tabular-nums text-muted-foreground">
                              License <span className="font-semibold text-foreground">{formatLicenseTiB(o.result.netUsableBytes)}</span>
                            </div>
                            {(() => {
                              const e = perfOf(o);
                              return e
                                ? [e, e.alt].map((x) =>
                                    x ? (
                                      <div key={x.transport} title={perfBasisNote(x)} className="cursor-help whitespace-nowrap text-[11px] tabular-nums text-muted-foreground">
                                        {x.transport === "rdma" ? "RDMA" : "TCP"} R <span className="font-semibold text-foreground">{formatGBps(x.read)}</span> · W{" "}
                                        <span className="font-semibold text-foreground">{formatGBps(x.write)}</span>
                                      </div>
                                    ) : null
                                  )
                                : null;
                            })()}
                          </div>
                          <div className="text-xs leading-4 text-muted-foreground">
                            {o.siteLoss ? `${o.tolerates} nodes or a site` : `${o.tolerates} node failures`}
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
                <PerfDisclaimer />
                <p className="text-xs leading-4 text-muted-foreground">
                  Every option keeps one spare node per site for rebuilds and survives at least two node failures.
                  {multiChassis && " A 4U chassis holds two nodes (30 or 45 drives each, 60 or 90 per chassis), so 4U node counts come in pairs."}{" "}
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
