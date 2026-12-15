"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Image from "next/image";
import { MaximizeIcon, MinimizeIcon, PresentationIcon, TriangleAlertIcon, XIcon } from "lucide-react";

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
import { estimateForLayout, formatGBps, PERF_DISCLAIMER, PERF_ESTIMATE_LABEL } from "@/lib/performance";
import { survives } from "@/lib/fault-tolerance";

const UNITS = ["TB", "TiB"] as const;
const STOP_PCT = Math.round(STOPWRITE_THRESHOLD_PCT * 100);
const nf = (v: number, d = 0) => v.toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d });

/** "Present" button plus the full-window, read-only view it opens. Renders nothing until the sizing is complete. */
export function PresentButton({
  input,
  unit,
  className,
  tone = "light",
}: {
  input: CalculatorInput | null;
  unit: DriveSizeUnit;
  className?: string;
  tone?: "light" | "dark";
}) {
  const [open, setOpen] = useState(false);
  if (!input) return null;
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={cn(
          "inline-flex items-center justify-center gap-2 whitespace-nowrap font-semibold transition-colors",
          tone === "dark"
            ? "h-8 rounded-[9px] border border-white/20 px-3 text-[13px] text-white/85 hover:border-brand hover:text-white"
            : "h-10 rounded-[10px] border border-border bg-card px-4 text-sm hover:border-primary/40",
          className
        )}
      >
        <PresentationIcon className="size-4" />
        Present
      </button>
      {open && <PresentationView input={input} initialUnit={unit} onClose={() => setOpen(false)} />}
    </>
  );
}

/** A sizing laid out for screen sharing: large figures, no editing, estimates always labelled. */
export function PresentationView({
  input,
  initialUnit,
  onClose,
}: {
  input: CalculatorInput;
  initialUnit: DriveSizeUnit;
  onClose: () => void;
}) {
  const perfMode = usePerfMode();
  const root = useRef<HTMLDivElement>(null);
  const closeBtn = useRef<HTMLButtonElement>(null);
  const [unit, setUnit] = useState<DriveSizeUnit>(initialUnit);
  const [full, setFull] = useState(false);

  const result = calculate(input);
  const perf = estimateForLayout(input, input, perfMode);
  const fmt = (bytes: number) => formatBytes(bytes, unit);
  const pct = (b: number) => (result.rawBytes > 0 ? (b / result.rawBytes) * 100 : 0);
  const usablePct = pct(result.netUsableBytes);
  const reservePct = pct(result.policyUsableBytes - result.netUsableBytes);
  const overheadPct = Math.max(0, 100 - usablePct - reservePct);
  const tolerance = survives(input);
  const rows = perf ? [perf, perf.alt].filter((e): e is NonNullable<typeof e> => !!e).sort((a, b) => (a.transport === "tcp" ? -1 : b.transport === "tcp" ? 1 : 0)) : [];
  const derived = rows.some((r) => r.derived);
  const today = new Date().toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });

  // Lock the page behind, close on Escape, and hand focus back to the Present button afterwards.
  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    closeBtn.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    const onFull = () => setFull(document.fullscreenElement === root.current);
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

  function toggleFull() {
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    else root.current?.requestFullscreen?.().catch(() => {});
  }

  const control = "inline-flex h-9 items-center justify-center gap-1.5 rounded-[9px] px-3 text-[13px] font-semibold text-white/70 transition-colors hover:bg-white/10 hover:text-white";

  return createPortal(
    <div
      ref={root}
      role="dialog"
      aria-modal="true"
      aria-label="Sizing presentation"
      className="fixed inset-0 z-[100] flex flex-col overflow-y-auto bg-hero text-white animate-in fade-in-0 duration-200"
    >
      <div aria-hidden className="pointer-events-none fixed -right-[120px] -top-[160px] size-[520px] rounded-full bg-brand/[0.12] blur-[60px]" />

      {/* top bar */}
      <header className="relative flex items-center justify-between gap-3 px-5 py-4 sm:px-10">
        <div className="flex items-center gap-3">
          <Image src="/cloudian-logo-nav-dark.png" alt="Cloudian" width={502} height={95} className="h-[22px] w-auto" />
          <span className="hidden text-sm text-white/55 sm:inline">HyperStore sizing</span>
        </div>
        <div className="flex items-center gap-1">
          <div className="mr-1 flex gap-0.5 rounded-lg bg-white/10 p-0.5" role="group" aria-label="Display unit">
            {UNITS.map((u) => (
              <button
                key={u}
                type="button"
                aria-pressed={unit === u}
                onClick={() => setUnit(u)}
                className={cn(
                  "h-7 rounded-md px-2.5 text-xs font-bold transition-colors",
                  unit === u ? "bg-brand text-brand-foreground" : "text-white/75 hover:text-white"
                )}
              >
                {u}
              </button>
            ))}
          </div>
          <button type="button" onClick={toggleFull} className={cn(control, "hidden sm:inline-flex")}>
            {full ? <MinimizeIcon className="size-4" /> : <MaximizeIcon className="size-4" />}
            {full ? "Exit full screen" : "Full screen"}
          </button>
          <button ref={closeBtn} type="button" onClick={onClose} className={control} aria-label="Close presentation">
            <XIcon className="size-4" />
            <span className="hidden sm:inline">Close</span>
          </button>
        </div>
      </header>

      <main className="relative mx-auto flex w-full max-w-[1340px] flex-1 flex-col justify-center gap-[clamp(18px,3.4vh,44px)] px-5 pb-6 pt-1 sm:px-10">
        {/* the layout */}
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-lg text-white/80 sm:text-2xl">
          <span className="font-semibold text-white">{nf(input.nodes)} nodes</span>
          <span className="text-white/35">×</span>
          <span>{nf(input.drivesPerNode)} drives</span>
          <span className="text-white/35">×</span>
          <span>
            {nf(input.driveSize, input.driveSize % 1 === 0 ? 0 : 2)} {input.driveSizeUnit}
          </span>
          <span className="text-white/35">·</span>
          <span title={POLICY_LABELS[input.policyType]} className="rounded-full border border-brand/50 bg-brand/[0.18] px-3 py-0.5 font-semibold text-white">
            {policyShortName(input)}
          </span>
          <span className="text-white/35">·</span>
          <span>{result.dcCount === 1 ? "1 site" : `${result.dcCount} sites`}</span>
        </div>

        <div
          className={cn(
            "grid grid-cols-1 items-center gap-[clamp(18px,3.4vh,44px)]",
            rows.length > 0 && "lg:grid-cols-[minmax(0,1.65fr)_minmax(300px,1fr)] lg:gap-10"
          )}
        >
          <div className="flex min-w-0 flex-col gap-[clamp(18px,3.4vh,40px)]">
            {/* the headline */}
            <section className="flex flex-col gap-2">
              <div className="text-sm font-semibold uppercase tracking-[0.08em] text-white/55 sm:text-base">Net usable, writable capacity</div>
              <div
                className={cn(
                  "text-[clamp(56px,min(15vh,11vw),150px)] font-semibold leading-none tracking-[-0.04em] tabular-nums",
                  rows.length > 0 && "lg:text-[clamp(56px,min(15vh,7.5vw),150px)]"
                )}
              >
                {fmt(result.netUsableBytes)}
              </div>
              <div className="text-base text-white/60 sm:text-lg">
                {Math.round(result.efficiency * 1000) / 10}% efficiency · at the {STOP_PCT}% stop-write threshold
              </div>
            </section>

            {/* where the raw capacity goes */}
            <section className="flex flex-col gap-3">
              <div className="flex h-5 overflow-hidden rounded-full bg-white/[0.12] sm:h-6">
                <div className="bg-brand" style={{ width: `${usablePct}%` }} />
                <div className="bg-brand/40" style={{ width: `${reservePct}%` }} />
              </div>
              <div className="flex flex-wrap gap-x-5 gap-y-1.5 text-sm text-white/70">
                <Legend swatch="bg-brand" label="Usable" value={fmt(result.netUsableBytes)} pct={usablePct} />
                <Legend swatch="bg-brand/40" label="Stop-write reserve" value={fmt(result.policyUsableBytes - result.netUsableBytes)} pct={reservePct} />
                <Legend
                  swatch="bg-white/[0.12]"
                  label={input.policyType.startsWith("RF") ? "Extra copies" : "Parity"}
                  value={fmt(result.rawBytes - result.policyUsableBytes)}
                  pct={overheadPct}
                />
              </div>
            </section>

            {/* key figures */}
            <section className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <Tile label="To license" value={formatLicenseTiB(result.netUsableBytes)} sub="Licenses are sold in TiB" />
              <Tile label="Raw capacity" value={fmt(result.rawBytes)} sub={`${nf(input.nodes * input.drivesPerNode)} drives in total`} />
              <Tile label="Survives" value={tolerance.main} sub={tolerance.sub ?? "without losing data"} />
            </section>
          </div>

          {/* estimated throughput, always labelled as an estimate */}
          {rows.length > 0 && (
            <section className="flex flex-col gap-3.5 self-stretch rounded-2xl border border-white/15 bg-white/[0.05] px-5 py-4 sm:px-6 lg:justify-center">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-sm font-semibold uppercase tracking-[0.08em] text-white/55">
                  Est. throughput{perf ? (perf.media === "flash" ? " · flash" : " · HDD") : ""}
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
                    <div className="flex flex-wrap gap-x-6 gap-y-1">
                      <Figure label="Read" value={formatGBps(r.read)} />
                      <Figure label="Write" value={formatGBps(r.write)} />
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
          )}
        </div>
      </main>

      <footer className="relative flex flex-wrap items-center justify-between gap-2 px-5 pb-5 text-xs text-white/45 sm:px-10">
        <span>Cloudian HyperStore Quick Sizer · {today}</span>
        <span>Capacity figures are calculated; throughput figures are estimates.</span>
      </footer>
    </div>,
    document.body
  );
}

function Legend({ swatch, label, value, pct }: { swatch: string; label: string; value: string; pct: number }) {
  return (
    <span className="flex items-center gap-2">
      <span className={cn("size-3 rounded-[3px]", swatch)} />
      {label}
      <span className="font-semibold text-white tabular-nums">{value}</span>
      <span className="tabular-nums text-white/45">{Math.round(pct)}%</span>
    </span>
  );
}

function Figure({ label, value }: { label: string; value: string }) {
  return (
    <span className="whitespace-nowrap text-[26px] font-semibold tabular-nums sm:text-[30px]">
      <span className="mr-1.5 text-sm font-medium text-white/55">{label}</span>
      {value}
    </span>
  );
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
