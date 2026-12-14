"use client";

import { useState } from "react";
import Link from "next/link";
import { CheckIcon, CopyIcon, GaugeIcon, NotebookPenIcon, PencilRulerIcon, ServerIcon, ShieldCheckIcon, TrendingUpIcon } from "lucide-react";
import { toast } from "sonner";

import { cn } from "@/lib/utils";
import { ResultsPanel } from "@/components/results-panel";
import { LicenseBadge, ThroughputBadge } from "@/components/sizer-ui";
import { Figure } from "@/components/throughput-estimator";
import { POLICY_DESCRIPTIONS } from "@/components/calculator-form";
import { useFeatures, usePerfMode } from "@/components/feature-flags";
import { estimateForLayout, formatGBps, NO_FLASH_FIGURES, perfBasisNote } from "@/lib/performance";
import {
  calculate,
  formatBytes,
  isEcPolicy,
  POLICY_LABELS,
  policyShortName,
  type CalculatorInput,
  type DriveSizeUnit,
} from "@/lib/calculator";

const UNITS = ["TB", "TiB"] as const;
const CARD = "flex flex-col gap-4 rounded-2xl border border-border/70 bg-card px-[22px] py-5 shadow-[0_1px_2px_rgb(0_0_0/0.04)]";
const BTN =
  "inline-flex h-10 items-center justify-center gap-2 whitespace-nowrap rounded-[10px] px-4 text-sm font-semibold transition-colors";
const BTN_PRIMARY = cn(BTN, "bg-primary text-primary-foreground hover:bg-primary/85");
const BTN_OUTLINE = cn(BTN, "border border-border bg-card hover:border-primary/40");

const nf = (v: number, d = 0) => v.toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d });
const date = (iso?: string) =>
  iso ? new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : null;

/** The protection part of a sizer or expansion URL. */
function sizerUrl(i: CalculatorInput) {
  const q = new URLSearchParams({ nodes: String(i.nodes), drives: String(i.drivesPerNode), size: String(i.driveSize), unit: i.driveSizeUnit, policy: i.policyType });
  if (i.policyType === "RF_1DC") q.set("rf", String(i.rfCopies ?? 3));
  else if (i.policyType === "RF_2DC") {
    q.set("c1", String(i.rfCopiesDc1 ?? 2));
    q.set("c2", String(i.rfCopiesDc2 ?? 1));
  } else {
    q.set("k", String(i.ecK ?? 4));
    q.set("m", String(i.ecM ?? 2));
  }
  return `/new?${q}`;
}

function expansionUrl(i: CalculatorInput) {
  const q = new URLSearchParams({ p: i.policyType, cn: String(i.nodes), cd: String(i.drivesPerNode), cs: String(i.driveSize), u: i.driveSizeUnit });
  if (i.policyType === "RF_1DC") q.set("rf", String(i.rfCopies ?? 3));
  else if (i.policyType === "RF_2DC") {
    q.set("r1", String(i.rfCopiesDc1 ?? 2));
    q.set("r2", String(i.rfCopiesDc2 ?? 1));
  } else {
    q.set("k", String(i.ecK ?? 4));
    q.set("m", String(i.ecM ?? 2));
  }
  return `/expansion?${q}`;
}

function Stat({ label, value, sub }: { label: string; value: React.ReactNode; sub?: string }) {
  return (
    <div className="flex min-w-0 flex-col gap-0.5 rounded-xl bg-muted/60 px-3.5 py-3">
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className="truncate text-[19px] font-semibold tracking-[-0.02em] tabular-nums">{value}</div>
      {sub && <div className="text-xs text-muted-foreground">{sub}</div>}
    </div>
  );
}

function CardTitle({ icon: Icon, children, aside }: { icon: React.ElementType; children: React.ReactNode; aside?: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h2 className="flex items-center gap-2 text-[15px] font-semibold">
        <Icon className="size-4 text-[oklch(0.45_0.12_124)]" />
        {children}
      </h2>
      {aside}
    </div>
  );
}

function CopyLinkButton() {
  const [copied, setCopied] = useState(false);
  async function copy() {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      toast.success("Link copied");
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error("Could not copy the link");
    }
  }
  return (
    <button type="button" onClick={copy} className={BTN_OUTLINE}>
      {copied ? <CheckIcon className="size-4" /> : <CopyIcon className="size-4" />}
      {copied ? "Copied" : "Copy link"}
    </button>
  );
}

/** Read-only view of a saved sizing, opened with its share code. */
export function SharedSizingView({
  input,
  notes,
  createdAt,
  updatedAt,
}: {
  input: CalculatorInput;
  notes?: string;
  createdAt?: string;
  updatedAt?: string;
}) {
  const features = useFeatures();
  const perfMode = usePerfMode();
  const [unit, setUnit] = useState<DriveSizeUnit>(input.driveSizeUnit);
  const result = calculate(input);
  const perf = estimateForLayout(input, input, perfMode);
  const fmt = (bytes: number) => formatBytes(bytes, unit);

  const totalDrives = input.nodes * input.drivesPerNode;
  const netPct = result.rawBytes > 0 ? (result.netUsableBytes / result.rawBytes) * 100 : 0;
  const reservePct = result.rawBytes > 0 ? ((result.policyUsableBytes - result.netUsableBytes) / result.rawBytes) * 100 : 0;
  const nodesPerDc = result.nodesPerDc % 1 === 0 ? String(result.nodesPerDc) : result.nodesPerDc.toFixed(1);
  const scheme =
    input.policyType === "RF_1DC"
      ? `${input.rfCopies ?? 3} copies`
      : input.policyType === "RF_2DC"
        ? `${input.rfCopiesDc1 ?? 2} + ${input.rfCopiesDc2 ?? 1} copies`
        : `${input.ecK}+${input.ecM}`;
  const saved = date(createdAt);
  const updated = date(updatedAt);

  const heroChip = "inline-flex h-10 items-center whitespace-nowrap rounded-[10px] border border-white/[0.18] bg-white/[0.08] px-3 text-base font-semibold";

  return (
    <div className="flex flex-col gap-6">
      {/* header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-[26px] font-semibold leading-8 tracking-[-0.02em]">Shared sizing</h1>
            <span className="rounded-full bg-muted px-2.5 py-0.5 text-xs font-semibold text-muted-foreground">Read-only</span>
          </div>
          <p className="mt-1 text-muted-foreground">
            {saved ? `Saved ${saved}` : "Saved sizing"}
            {updated && updated !== saved ? ` · updated ${updated}` : ""}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <CopyLinkButton />
          {features.expansion && (
            <Link href={expansionUrl(input)} className={BTN_OUTLINE}>
              <TrendingUpIcon className="size-4" />
              Plan an expansion
            </Link>
          )}
          <Link href={sizerUrl(input)} className={BTN_PRIMARY}>
            <PencilRulerIcon className="size-4" />
            Open a copy in the sizer
          </Link>
        </div>
      </div>

      {/* hero */}
      <section className="relative grid items-center gap-6 overflow-hidden rounded-[18px] bg-primary px-5 py-[22px] text-white sm:px-[30px] lg:grid-cols-[minmax(0,1fr)_auto] lg:gap-8">
        <div aria-hidden className="pointer-events-none absolute -right-[60px] -top-[90px] size-80 rounded-full bg-brand/[0.14] blur-[40px]" />
        <div className="relative flex min-w-0 flex-col gap-2.5">
          <div className="text-[13px] text-white/65">This sizing has</div>
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-2 text-[17px]">
            <span className={heroChip}>{nf(input.nodes)} nodes</span>
            <span className="text-white/40">×</span>
            <span className={heroChip}>{nf(input.drivesPerNode)} drives</span>
            <span className="text-white/40">×</span>
            <span className={heroChip}>
              {nf(input.driveSize, input.driveSize % 1 === 0 ? 0 : 2)} {input.driveSizeUnit}
            </span>
            <span className="text-white/40">on</span>
            <span className={cn(heroChip, "border-brand/50 bg-brand/[0.18]")}>{policyShortName(input)}</span>
            <span className="text-white/40">across</span>
            <span className={heroChip}>{result.dcCount === 1 ? "1 site" : `${result.dcCount} sites`}</span>
          </div>
          <div className="text-xs text-white/55">
            {nf(totalDrives)} drives in total · {fmt(result.rawBytes)} raw · {POLICY_LABELS[input.policyType]}
          </div>
        </div>
        <div className="relative flex min-w-0 flex-col gap-1 lg:min-w-[260px] lg:items-end lg:text-right">
          <div className="flex items-center gap-2.5">
            <span className="text-xs text-white/65">Net usable, writable</span>
            <div className="flex gap-0.5 rounded-lg bg-white/10 p-0.5">
              {UNITS.map((u) => (
                <button
                  key={u}
                  type="button"
                  aria-pressed={unit === u}
                  onClick={() => setUnit(u)}
                  className={cn(
                    "h-[22px] rounded-md px-2 text-[11px] font-bold transition-colors",
                    unit === u ? "bg-brand text-foreground" : "text-white/75 hover:text-white"
                  )}
                >
                  {u}
                </button>
              ))}
            </div>
          </div>
          <div className="whitespace-nowrap text-[40px] font-semibold leading-[48px] tracking-[-0.035em] tabular-nums sm:text-[44px]">
            {fmt(result.netUsableBytes)}
          </div>
          <div className="mb-1.5 flex flex-col gap-1.5 lg:items-end">
            <LicenseBadge bytes={result.netUsableBytes} tone="dark" />
            <ThroughputBadge estimate={perf} tone="dark" />
          </div>
          <div className="flex h-2 w-60 max-w-full overflow-hidden rounded-full bg-white/[0.12]">
            <div className="bg-brand" style={{ width: `${netPct}%` }} />
            <div className="bg-brand/40" style={{ width: `${reservePct}%` }} />
          </div>
          <div className="text-xs text-white/65">
            of {fmt(result.rawBytes)} raw · {Math.round(result.efficiency * 1000) / 10}% efficiency · 90% stop-write
          </div>
        </div>
      </section>

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_360px]">
        <div className="flex min-w-0 flex-col gap-4">
          {/* hardware */}
          <section className={CARD}>
            <CardTitle icon={ServerIcon}>Hardware</CardTitle>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <Stat label="Nodes" value={nf(input.nodes)} sub={result.dcCount > 1 ? `${nodesPerDc} per site` : undefined} />
              <Stat label="Drives per node" value={nf(input.drivesPerNode)} />
              <Stat label="Drive size" value={`${nf(input.driveSize, input.driveSize % 1 === 0 ? 0 : 2)} ${input.driveSizeUnit}`} />
              <Stat label="Total drives" value={nf(totalDrives)} />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <Stat label="Raw capacity" value={fmt(result.rawBytes)} />
              <Stat label="Raw per node" value={fmt(result.rawBytes / input.nodes)} />
            </div>
          </section>

          {/* protection */}
          <section className={CARD}>
            <CardTitle icon={ShieldCheckIcon}>Data protection</CardTitle>
            <div>
              <div className="text-[17px] font-semibold">{POLICY_LABELS[input.policyType]}</div>
              <p className="mt-0.5 text-[13px] text-muted-foreground">{POLICY_DESCRIPTIONS[input.policyType]}</p>
            </div>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <Stat label={isEcPolicy(input.policyType) ? "EC scheme" : "Replicas"} value={scheme} />
              <Stat label="Efficiency" value={`${(result.efficiency * 100).toFixed(1)}%`} />
              <Stat label="Sites" value={String(result.dcCount)} />
              <Stat label="Nodes per site" value={nodesPerDc} />
            </div>
          </section>

          {/* performance */}
          <section className={CARD}>
            <CardTitle
              icon={GaugeIcon}
              aside={
                <span className="rounded-full bg-muted px-2.5 py-1 text-xs font-medium text-muted-foreground">
                  {perfMode === "policy" ? "Writes scaled by policy" : "Figures as measured"}
                </span>
              }
            >
              Estimated throughput
            </CardTitle>
            {perf === "flash" ? (
              <div className="rounded-xl border border-dashed border-border px-4 py-5 text-center text-[13px] text-muted-foreground">
                {NO_FLASH_FIGURES}. Estimates cover HDD nodes only.
              </div>
            ) : perf ? (
              <>
                <div className="grid gap-3 sm:grid-cols-3">
                  <Figure label={`Cluster, ${nf(input.nodes)} nodes`} read={formatGBps(perf.read)} write={formatGBps(perf.write)} />
                  <Figure
                    label="Per node"
                    read={formatGBps(perf.readPerNode)}
                    write={formatGBps(perf.writePerNode / perf.writeOverhead)}
                    sub={perf.writeOverhead > 1 ? `${formatGBps(perf.writePerNode)} to disk` : undefined}
                  />
                  <Figure label="Per drive" read={`${nf(perf.readPerDrive, 1)} MB/s`} write={`${nf(perf.writePerDrive, 1)} MB/s`} sub="before policy" />
                </div>
                <p className="text-xs leading-[17px] text-muted-foreground">
                  <span
                    className={cn(
                      "mr-2 inline-flex rounded-full border px-2.5 py-0.5 font-semibold",
                      perf.basis === "measured"
                        ? "border-brand/50 bg-brand/[0.14] text-[oklch(0.38_0.1_124)]"
                        : perf.basis === "blended"
                          ? "border-border bg-muted text-foreground"
                          : "border-amber-500/40 bg-amber-500/[0.1] text-amber-800"
                    )}
                  >
                    {perf.basis === "measured" ? "Tested layout" : perf.basis === "blended" ? "Between tested layouts" : "Outside the tested 12–45 drives"}
                  </span>
                  {perfBasisNote(perf)} Estimates, not a guarantee.
                </p>
              </>
            ) : null}
          </section>

          {notes && (
            <section className={CARD}>
              <CardTitle icon={NotebookPenIcon}>Notes</CardTitle>
              <p className="whitespace-pre-wrap text-sm leading-[21px]">{notes}</p>
            </section>
          )}
        </div>

        <aside className="flex flex-col gap-3 lg:sticky lg:top-[84px]">
          <ResultsPanel result={result} input={input} displayUnit={unit} onDisplayUnitChange={setUnit} rail />
        </aside>
      </div>
    </div>
  );
}
