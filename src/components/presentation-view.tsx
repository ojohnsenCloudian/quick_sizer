"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Image from "next/image";
import { ArrowRightIcon, PresentationIcon, TriangleAlertIcon, XIcon } from "lucide-react";

import { cn } from "@/lib/utils";
import { usePerfMode } from "@/components/feature-flags";
import {
  calculate,
  formatBytes,
  formatLicenseTiB,
  POLICY_LABELS,
  policyShortName,
  STOPWRITE_THRESHOLD_PCT,
  type CalculatorInput,
  type DriveSizeUnit,
} from "@/lib/calculator";
import { computeExpansion, expansionPerformance, policyName, type ExpansionPlan } from "@/lib/expansion";
import {
  estimateForLayout,
  formatGBps,
  PERF_DISCLAIMER,
  PERF_ESTIMATE_LABEL,
  type PerformanceEstimate,
  type PerfMode,
  type ThroughputResult,
} from "@/lib/performance";
import { survives } from "@/lib/fault-tolerance";

/** What can be presented: one sizing (from any sizer), or an expansion of a cluster. */
export type Presentable =
  | {
      kind: "sizing";
      input: CalculatorInput;
      /** The throughput estimate the sizer already showed; worked out from the layout when left out. */
      perf?: ThroughputResult;
      /** What it was sized for, e.g. "Sized for 1 PB usable". */
      context?: string;
    }
  | { kind: "expansion"; plan: ExpansionPlan };

const UNITS = ["TB", "TiB"] as const;
const STOP_PCT = Math.round(STOPWRITE_THRESHOLD_PCT * 100);
const GAP = "gap-[clamp(18px,3.4vh,40px)]";
const nf = (v: number, d = 0) => v.toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d });
const size = (v: number) => nf(v, v % 1 === 0 ? 0 : 2);

// ── the button ───────────────────────────────────────────────────────────────

/** "Present" button: opens the full-screen presentation. Renders nothing while there is nothing to present. */
export function PresentButton({
  what,
  unit,
  className,
  label = "Present",
}: {
  what: Presentable | null;
  unit: DriveSizeUnit;
  className?: string;
  label?: string;
}) {
  const [open, setOpen] = useState(false);
  if (!what) return null;

  function start() {
    // Full screen needs the click itself; the view still opens if the browser says no (e.g. iPhone).
    document.documentElement.requestFullscreen?.().catch(() => {});
    setOpen(true);
  }

  return (
    <>
      <button
        type="button"
        onClick={start}
        title="Show this full screen, for a meeting or screen share"
        className={cn(
          "inline-flex h-10 items-center justify-center gap-2 whitespace-nowrap rounded-[10px] bg-brand px-4 text-sm font-semibold text-brand-foreground shadow-[0_1px_2px_rgb(0_0_0/0.12)] transition-colors hover:bg-brand/85 focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-brand/40",
          className
        )}
      >
        <PresentationIcon className="size-4" />
        {label}
      </button>
      {open && <PresentationView what={what} initialUnit={unit} onClose={() => setOpen(false)} />}
    </>
  );
}

// ── the view ─────────────────────────────────────────────────────────────────

/** A result laid out for a meeting or screen share: large figures, no editing, estimates always labelled. */
export function PresentationView({ what, initialUnit, onClose }: { what: Presentable; initialUnit: DriveSizeUnit; onClose: () => void }) {
  const perfMode = usePerfMode();
  const closeBtn = useRef<HTMLButtonElement>(null);
  const [unit, setUnit] = useState<DriveSizeUnit>(initialUnit);
  const today = new Date().toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });

  // Lock the page behind, close on Escape (or when full screen is left), and hand focus back afterwards.
  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    closeBtn.current?.focus();
    let wasFull = !!document.fullscreenElement;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    const onFull = () => {
      if (document.fullscreenElement) wasFull = true;
      else if (wasFull) onClose();
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("fullscreenchange", onFull);
    return () => {
      document.body.style.overflow = overflow;
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("fullscreenchange", onFull);
      if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
      opener?.focus();
    };
  }, [onClose]);

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Presentation"
      className="fixed inset-0 z-[100] flex flex-col overflow-y-auto overflow-x-hidden bg-hero text-white animate-in fade-in-0 duration-200"
    >
      <div aria-hidden className="pointer-events-none fixed -right-[120px] -top-[160px] size-[520px] rounded-full bg-brand/[0.12] blur-[60px]" />

      <header className="relative flex items-center justify-between gap-3 px-5 py-4 sm:px-10">
        <div className="flex items-center gap-3">
          <Image src="/cloudian-logo-nav-dark.png" alt="Cloudian" width={502} height={95} className="h-[22px] w-auto" />
          <span className="hidden text-sm text-white/55 sm:inline">{what.kind === "expansion" ? "HyperStore expansion" : "HyperStore sizing"}</span>
        </div>
        <div className="flex items-center gap-1.5">
          <div className="flex gap-0.5 rounded-lg bg-white/10 p-0.5" role="group" aria-label="Display unit">
            {UNITS.map((u) => (
              <button
                key={u}
                type="button"
                aria-pressed={unit === u}
                onClick={() => setUnit(u)}
                className={cn("h-7 rounded-md px-2.5 text-xs font-bold transition-colors", unit === u ? "bg-brand text-brand-foreground" : "text-white/75 hover:text-white")}
              >
                {u}
              </button>
            ))}
          </div>
          <button
            ref={closeBtn}
            type="button"
            onClick={onClose}
            aria-label="Close presentation"
            className="inline-flex h-9 items-center justify-center gap-1.5 rounded-[9px] px-3 text-[13px] font-semibold text-white/70 transition-colors hover:bg-white/10 hover:text-white"
          >
            <XIcon className="size-4" />
            <span className="hidden sm:inline">
              Close <kbd className="ml-1 rounded border border-white/20 px-1 font-sans text-[11px] text-white/50">Esc</kbd>
            </span>
          </button>
        </div>
      </header>

      <main className={cn("relative mx-auto flex w-full max-w-[1340px] flex-1 flex-col justify-center px-5 pb-6 pt-1 sm:px-10", GAP)}>
        {what.kind === "sizing" ? (
          <SizingSlide input={what.input} perf={what.perf} context={what.context} unit={unit} perfMode={perfMode} />
        ) : (
          <ExpansionSlide plan={what.plan} unit={unit} perfMode={perfMode} />
        )}
      </main>

      <footer className="relative flex flex-wrap items-center justify-between gap-2 px-5 pb-5 text-xs text-white/45 sm:px-10">
        <span>Cloudian HyperStore Quick Sizer · {today}</span>
        <span>Capacity figures are calculated; throughput figures are estimates.</span>
      </footer>
    </div>,
    document.body
  );
}

// ── one sizing ───────────────────────────────────────────────────────────────

function SizingSlide({
  input,
  perf: given,
  context,
  unit,
  perfMode,
}: {
  input: CalculatorInput;
  perf?: ThroughputResult;
  context?: string;
  unit: DriveSizeUnit;
  perfMode: PerfMode;
}) {
  const result = calculate(input);
  const perf = given !== undefined ? given : estimateForLayout(input, input, perfMode);
  const fmt = (b: number) => formatBytes(b, unit);
  const pct = (b: number) => (result.rawBytes > 0 ? (b / result.rawBytes) * 100 : 0);
  const reserve = result.policyUsableBytes - result.netUsableBytes;
  const overhead = result.rawBytes - result.policyUsableBytes;
  const tolerance = survives(input);
  const rows = transports(perf);

  return (
    <>
      <div className="flex flex-col gap-2.5">
        {context && <Context text={context} />}
        <LayoutLine>
          <span className="font-semibold text-white">{nf(input.nodes)} nodes</span>
          <Times />
          <span>{nf(input.drivesPerNode)} drives</span>
          <Times />
          <span>
            {size(input.driveSize)} {input.driveSizeUnit}
          </span>
          <Dot />
          <PolicyChip title={POLICY_LABELS[input.policyType]}>{policyShortName(input)}</PolicyChip>
          <Dot />
          <span>{sites(result.dcCount)}</span>
        </LayoutLine>
      </div>

      <TwoColumns
        aside={
          rows.length > 0 && (
            <ThroughputCard
              media={perf?.media}
              perfMode={perfMode}
              rows={rows.map((r) => ({ transport: r.transport, derived: r.derived, read: [r.read], write: [r.write] }))}
            />
          )
        }
      >
        <section className="flex flex-col gap-2">
          <Eyebrow>Net usable, writable capacity</Eyebrow>
          <Headline wide={rows.length > 0}>{fmt(result.netUsableBytes)}</Headline>
          <div className="text-base text-white/60 sm:text-lg">
            {Math.round(result.efficiency * 1000) / 10}% efficiency · at the {STOP_PCT}% stop-write threshold
          </div>
        </section>

        <Bar
          parts={[
            { cls: "bg-brand", label: "Usable", bytes: result.netUsableBytes, pct: pct(result.netUsableBytes) },
            { cls: "bg-brand/40", label: "Stop-write reserve", bytes: reserve, pct: pct(reserve) },
            { cls: "bg-white/[0.12]", label: input.policyType.startsWith("RF") ? "Extra copies" : "Parity", bytes: overhead, pct: pct(overhead), track: true },
          ]}
          fmt={fmt}
        />

        <Tiles>
          <Tile label="To license" value={formatLicenseTiB(result.netUsableBytes)} sub="Licenses are sold in TiB" />
          <Tile label="Raw capacity" value={fmt(result.rawBytes)} sub={`${nf(input.nodes * input.drivesPerNode)} drives in total`} />
          <Tile label="Survives" value={tolerance.main} sub={tolerance.sub ?? "without losing data"} />
        </Tiles>
      </TwoColumns>
    </>
  );
}

// ── an expansion ─────────────────────────────────────────────────────────────

function ExpansionSlide({ plan, unit, perfMode }: { plan: ExpansionPlan; unit: DriveSizeUnit; perfMode: PerfMode }) {
  const x = computeExpansion(plan);
  const perf = expansionPerformance(plan, x, perfMode);
  const fmt = (b: number) => formatBytes(b, unit);
  if (!x.before || !x.after) return <div className="text-lg text-white/70">This expansion can&apos;t be worked out yet.</div>;

  const { before, after } = x;
  const gainPct = before.netUsableBytes > 0 ? Math.round((x.gain / before.netUsableBytes) * 100) : 0;
  const sign = (v: number) => (v >= 0 ? "+" : "−");
  const scheme = x.useNew && Math.abs(x.schemeGain) > 0.5e12;
  // The bar shows the capacity after, split by where it comes from.
  const parts = [
    { cls: "bg-white/45", label: "Existing nodes", bytes: x.existingNet, signed: false },
    { cls: "bg-brand", label: "New nodes", bytes: x.addedNet, signed: true },
    ...(scheme ? [{ cls: "bg-brand/40", label: `Moving to ${policyName(plan, x.nK, x.nM)}`, bytes: x.schemeGain, signed: true }] : []),
  ];
  const total = parts.reduce((s, p) => s + Math.max(0, p.bytes), 0);
  const afterInput: CalculatorInput = {
    nodes: x.totalNodes,
    drivesPerNode: 1,
    driveSize: 1,
    driveSizeUnit: plan.unit,
    policyType: plan.policy,
    ecK: x.nK,
    ecM: x.nM,
    rfCopies: plan.rfCopies,
    rfCopiesDc1: plan.rfDc1,
    rfCopiesDc2: plan.rfDc2,
  };
  const tolerance = survives(afterInput);
  const drivesAfter = plan.cNodes * plan.cDrives + plan.aNodes * plan.aDrives;

  const beforeRows = transports(perf.before);
  const rows = transports(perf.after).map((r) => {
    const b = beforeRows.find((p) => p.transport === r.transport);
    return { transport: r.transport, derived: r.derived || !!b?.derived, read: b ? [b.read, r.read] : [r.read], write: b ? [b.write, r.write] : [r.write] };
  });

  return (
    <>
      <LayoutLine>
        <span className="font-semibold text-white">
          {nf(plan.cNodes)} → {nf(x.totalNodes)} nodes
        </span>
        <Dot />
        <span>
          adding {nf(plan.aNodes)} × {nf(plan.aDrives)} × {size(plan.aSize)} {plan.unit}
        </span>
        <Dot />
        <PolicyChip>{x.useNew ? `${policyName(plan)} → ${policyName(plan, x.nK, x.nM)}` : policyName(plan)}</PolicyChip>
        <Dot />
        <span>{sites(plan.dc)}</span>
      </LayoutLine>

      <TwoColumns aside={rows.length > 0 && <ThroughputCard media={perf.after?.media} perfMode={perfMode} rows={rows} before />}>
        <section className="flex flex-col gap-2">
          <Eyebrow>Net usable after expansion</Eyebrow>
          <Headline wide={rows.length > 0}>{fmt(after.net)}</Headline>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-base text-white/60 sm:text-lg">
            <span className={cn("rounded-full px-3 py-0.5 font-semibold tabular-nums text-brand-foreground", x.gain >= 0 ? "bg-brand" : "bg-amber-400")}>
              {sign(x.gain)}
              {fmt(Math.abs(x.gain))} ({sign(gainPct)}
              {Math.abs(gainPct)}%)
            </span>
            <span>from {fmt(before.netUsableBytes)} today</span>
          </div>
        </section>

        <div className="flex flex-col gap-2">
          <Bar parts={parts.map((p) => ({ ...p, pct: total > 0 ? (Math.max(0, p.bytes) / total) * 100 : 0 }))} fmt={fmt} />
          {scheme && (
            <p className="text-xs leading-[17px] text-white/55">Data already stored gains the new scheme only after a storage-policy migration re-protects it.</p>
          )}
        </div>

        <Tiles>
          <Tile label="To license after" value={formatLicenseTiB(after.net)} sub={`${sign(x.gain)}${formatLicenseTiB(Math.abs(x.gain))}`} />
          <Tile label="Raw after" value={fmt(after.raw)} sub={`${nf(drivesAfter)} drives in total`} />
          <Tile label="Survives" value={tolerance.main} sub={tolerance.sub ?? "without losing data"} />
        </Tiles>
      </TwoColumns>
    </>
  );
}

// ── pieces ───────────────────────────────────────────────────────────────────

/** TCP first, then RDMA. */
function transports(perf: ThroughputResult | undefined): PerformanceEstimate[] {
  if (!perf) return [];
  return [perf, perf.alt].filter((e): e is PerformanceEstimate => !!e).sort((a, b) => (a.transport === "tcp" ? -1 : b.transport === "tcp" ? 1 : 0));
}

const sites = (n: number) => (n === 1 ? "1 site" : `${n} sites`);
const Times = () => <span className="text-white/35">×</span>;
const Dot = () => <span className="text-white/35">·</span>;

function LayoutLine({ children }: { children: React.ReactNode }) {
  return <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-lg text-white/80 sm:text-2xl">{children}</div>;
}

function PolicyChip({ children, title }: { children: React.ReactNode; title?: string }) {
  return (
    <span title={title} className="rounded-full border border-brand/50 bg-brand/[0.18] px-3 py-0.5 font-semibold text-white">
      {children}
    </span>
  );
}

function Context({ text }: { text: string }) {
  return <div className="w-fit rounded-full border border-white/20 bg-white/[0.06] px-3 py-1 text-sm font-medium text-white/80">{text}</div>;
}

function Eyebrow({ children }: { children: React.ReactNode }) {
  return <div className="text-sm font-semibold uppercase tracking-[0.08em] text-white/55 sm:text-base">{children}</div>;
}

function Headline({ children, wide }: { children: React.ReactNode; wide: boolean }) {
  return (
    <div
      className={cn(
        "text-[clamp(56px,min(15vh,11vw),150px)] font-semibold leading-none tracking-[-0.04em] tabular-nums",
        wide && "lg:text-[clamp(56px,min(15vh,7.5vw),150px)]"
      )}
    >
      {children}
    </div>
  );
}

/** Main figures on the left; the throughput card beside them on wide screens. */
function TwoColumns({ children, aside }: { children: React.ReactNode; aside: React.ReactNode }) {
  return (
    <div className={cn("grid grid-cols-1 items-center", GAP, aside && "lg:grid-cols-[minmax(0,1.65fr)_minmax(300px,1fr)] lg:gap-10")}>
      <div className={cn("flex min-w-0 flex-col", GAP)}>{children}</div>
      {aside}
    </div>
  );
}

/** A stacked bar with a legend. Parts marked `track` show in the legend only (the bar's empty track). */
function Bar({
  parts,
  fmt,
}: {
  parts: { cls: string; label: string; bytes: number; pct: number; track?: boolean; signed?: boolean }[];
  fmt: (b: number) => string;
}) {
  const showPct = parts.every((p) => p.signed === undefined);
  return (
    <section className="flex flex-col gap-3">
      <div className="flex h-5 overflow-hidden rounded-full bg-white/[0.12] sm:h-6">
        {parts
          .filter((p) => !p.track)
          .map((p) => (
            <div key={p.label} className={p.cls} style={{ width: `${p.pct}%` }} />
          ))}
      </div>
      <div className="flex flex-wrap gap-x-5 gap-y-1.5 text-sm text-white/70">
        {parts.map((p) => (
          <span key={p.label} className="flex items-center gap-2">
            <span className={cn("size-3 rounded-[3px]", p.cls)} />
            {p.label}
            <span className="font-semibold text-white tabular-nums">
              {p.signed ? (p.bytes >= 0 ? "+" : "−") : ""}
              {fmt(Math.abs(p.bytes))}
            </span>
            {showPct && <span className="tabular-nums text-white/45">{Math.round(p.pct)}%</span>}
          </span>
        ))}
      </div>
    </section>
  );
}

function Tiles({ children }: { children: React.ReactNode }) {
  return <section className="grid grid-cols-1 gap-3 sm:grid-cols-3">{children}</section>;
}

function Tile({ label, value, sub }: { label: string; value: string; sub: string }) {
  return (
    <div className="flex min-w-0 flex-col gap-0.5 rounded-2xl border border-white/15 bg-white/[0.06] px-4 py-3">
      <div className="text-xs font-semibold uppercase tracking-[0.08em] text-white/55">{label}</div>
      <div className="text-balance text-[26px] font-semibold leading-tight tracking-[-0.02em] tabular-nums sm:text-[clamp(20px,1.9vw,30px)]">{value}</div>
      <div className="text-[13px] leading-[17px] text-white/60">{sub}</div>
    </div>
  );
}

/** Estimated throughput, always labelled as an estimate. With `before`, each figure reads "today → after". */
function ThroughputCard({
  rows,
  media,
  perfMode,
  before,
}: {
  rows: { transport: string; derived?: boolean; read: number[]; write: number[] }[];
  media?: string;
  perfMode: PerfMode;
  before?: boolean;
}) {
  const derived = rows.some((r) => r.derived);
  return (
    <section className="flex flex-col gap-3.5 self-stretch rounded-2xl border border-white/15 bg-white/[0.05] px-5 py-4 sm:px-6 lg:justify-center">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="text-sm font-semibold uppercase tracking-[0.08em] text-white/55">
          Est. throughput{before ? " · today → after" : media === "flash" ? " · flash" : media ? " · HDD" : ""}
        </div>
        <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-300/40 bg-amber-300/10 px-2.5 py-0.5 text-xs font-semibold text-amber-100">
          <TriangleAlertIcon className="size-3.5" aria-hidden />
          {PERF_ESTIMATE_LABEL}
        </span>
      </div>
      <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-1">
        {rows.map((r) => (
          <div key={r.transport} className="flex flex-col gap-1">
            <span className="text-sm font-semibold text-white/70">
              S3 over {r.transport === "rdma" ? "RDMA" : "TCP"}
              {r.derived && "*"}
            </span>
            <div className={cn("flex flex-wrap gap-x-6 gap-y-1", before && "flex-col")}>
              <Figure label="Read" values={r.read} />
              <Figure label="Write" values={r.write} />
            </div>
          </div>
        ))}
      </div>
      <p className="text-xs leading-[17px] text-white/60">
        {perfMode === "policy" ? "Writes are scaled by the protection policy. " : "Cluster figures as measured. "}
        {derived && "* Derived from the RDMA gain measured on flash; HDD was not tested over RDMA. "}
        {PERF_DISCLAIMER}
      </p>
    </section>
  );
}

function Figure({ label, values }: { label: string; values: number[] }) {
  const first = values[0];
  const last = values[values.length - 1];
  return (
    <span className="flex items-baseline whitespace-nowrap text-[26px] font-semibold tabular-nums sm:text-[30px]">
      <span className="mr-1.5 w-[44px] text-sm font-medium text-white/55">{label}</span>
      {values.length > 1 && (
        <>
          <span className="text-[0.7em] font-medium text-white/55">{formatGBps(first)}</span>
          <ArrowRightIcon className="mx-1.5 size-4 self-center text-white/40" aria-label="to" />
        </>
      )}
      {formatGBps(last)}
    </span>
  );
}

// ── "sized for" lines ────────────────────────────────────────────────────────

/** "Sized for 1 PB usable". */
export function capacityContext(q: { target: number; unit: string }): string {
  return `Sized for ${nf(q.target, q.target % 1 === 0 ? 0 : 2)} ${q.unit} usable`;
}

/** "Sized for 20 GB/s read and 10 GB/s write, +20% headroom". */
export function throughputContext(q: { read: number; write: number; headroom: number; capacity: number; capUnit: string }): string {
  const need = [q.read > 0 && `${nf(q.read, q.read % 1 === 0 ? 0 : 1)} GB/s read`, q.write > 0 && `${nf(q.write, q.write % 1 === 0 ? 0 : 1)} GB/s write`]
    .filter(Boolean)
    .join(" and ");
  const extra = [q.headroom > 0 && `+${Math.round(q.headroom * 100)}% headroom`, q.capacity > 0 && `at least ${nf(q.capacity)} ${q.capUnit} usable`].filter(Boolean);
  return `Sized for ${need}${extra.length ? `, ${extra.join(", ")}` : ""} (estimated)`;
}
