"use client";

import { useState } from "react";
import { toast } from "sonner";
import { CheckIcon, CopyIcon, InfoIcon, MessageSquareTextIcon, TriangleAlertIcon, WandSparklesIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import type { Fix } from "@/lib/fixes";
import { Term } from "@/components/term";
import { formatLicenseTiB } from "@/lib/calculator";
import { formatGBps, perfBasisNote, PERF_DISCLAIMER, PERF_ESTIMATE_LABEL, type ThroughputResult } from "@/lib/performance";

export function InfoButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      className="inline-flex size-4 shrink-0 items-center justify-center rounded-full bg-muted p-0 align-[-3px] text-muted-foreground transition-colors hover:text-foreground"
    >
      <InfoIcon className="size-[11px]" strokeWidth={2.5} />
    </button>
  );
}

/** The throughput disclaimer, for under any table, chart or block of throughput figures. */
export function PerfDisclaimer({ className, tone = "light" }: { className?: string; tone?: "light" | "dark" }) {
  return (
    <p
      role="note"
      className={cn(
        "flex gap-2 rounded-lg border px-3 py-2 text-xs leading-[17px]",
        tone === "dark" ? "border-white/15 bg-white/[0.06] text-white/75" : "border-[oklch(0.85_0.08_85)] bg-[oklch(0.97_0.03_85)] text-[oklch(0.35_0.06_70)] dark:border-amber-400/30 dark:bg-amber-400/[0.08] dark:text-amber-100",
        className
      )}
    >
      <TriangleAlertIcon className="mt-px size-3.5 shrink-0" aria-hidden />
      <span>
        <strong className="font-semibold">Estimates, not guaranteed.</strong> {PERF_DISCLAIMER.replace(/^All throughput figures are estimates derived from benchmark results and are not guaranteed\. /, "Derived from benchmark results. ")}
      </span>
    </p>
  );
}

export function TipBox({ children, className, icon = false }: { children: React.ReactNode; className?: string; icon?: boolean }) {
  return (
    <div
      className={cn(
        "flex gap-2.5 rounded-[10px] bg-muted px-3.5 py-3 text-[13px] leading-[18px] text-ink-soft animate-in fade-in slide-in-from-bottom-1 duration-200",
        className
      )}
    >
      {icon && <InfoIcon className="mt-0.5 size-3.5 shrink-0" />}
      <div>{children}</div>
    </div>
  );
}

export function WarningBox({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex gap-2.5 rounded-[10px] border border-amber-500/40 bg-amber-500/[0.08] px-3 py-2.5 text-[13px] leading-[18px] text-ink-soft">
      <TriangleAlertIcon className="mt-0.5 size-3.5 shrink-0 text-amber-600 dark:text-amber-400" />
      <span>{children}</span>
    </div>
  );
}

export function Segmented<T extends string>({
  options,
  value,
  onChange,
  variant = "raised",
  className,
  buttonClassName,
}: {
  options: readonly T[];
  value: T;
  onChange: (v: T) => void;
  variant?: "raised" | "solid";
  className?: string;
  buttonClassName?: string;
}) {
  return (
    <div className={cn("flex gap-0.5", variant === "raised" && "rounded-lg bg-muted p-0.5", className)}>
      {options.map((o) => (
        <button
          key={o}
          type="button"
          onClick={() => onChange(o)}
          aria-pressed={value === o}
          className={cn(
            "rounded-md px-2.5 text-xs font-semibold transition-colors",
            variant === "raised"
              ? value === o
                ? "bg-card text-foreground shadow-[0_1px_2px_rgb(0_0_0/0.08)]"
                : "text-muted-foreground hover:text-foreground"
              : value === o
                ? "bg-primary text-primary-foreground"
                : "text-muted-foreground hover:text-foreground",
            buttonClassName
          )}
        >
          {o}
        </button>
      ))}
    </div>
  );
}

export function StepBadge({
  n,
  done,
  current,
  className,
}: {
  n: number;
  done: boolean;
  current: boolean;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "flex shrink-0 items-center justify-center rounded-full font-bold",
        done ? "bg-brand text-brand-foreground" : current ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground",
        className
      )}
    >
      {done ? <CheckIcon className="size-[55%]" strokeWidth={3.5} /> : n}
    </span>
  );
}

export function NumberField({
  value,
  onChange,
  onBlur,
  placeholder,
  min,
  step,
  size = "md",
  className,
  id,
  "aria-label": ariaLabel,
}: {
  value: number | undefined;
  onChange: (n: number) => void;
  onBlur?: (n: number) => void;
  placeholder?: string;
  min?: number;
  step?: string;
  size?: "md" | "lg" | "xl";
  className?: string;
  id?: string;
  "aria-label"?: string;
}) {
  return (
    <input
      id={id}
      aria-label={ariaLabel}
      type="number"
      min={min}
      step={step}
      placeholder={placeholder}
      value={value ? value : ""}
      onChange={(e) => onChange(Number(e.target.value) || 0)}
      onBlur={onBlur ? (e) => onBlur(Number(e.target.value) || 0) : undefined}
      className={cn(
        "w-full min-w-0 rounded-[10px] border border-border bg-card px-3.5 font-medium tabular-nums shadow-[0_1px_2px_rgb(0_0_0/0.04)] outline-none transition-[border-color,box-shadow] [appearance:textfield] focus:border-brand focus:ring-[3px] focus:ring-brand/30 [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none",
        size === "md" && "h-11 text-lg",
        size === "lg" && "h-12 text-xl font-semibold",
        size === "xl" && "h-14 rounded-xl px-4 text-2xl font-semibold",
        className
      )}
    />
  );
}

/** "To license" figure: net usable in TiB, the unit HyperStore licenses are sold in. */
export function LicenseBadge({
  bytes,
  tone = "light",
  label = "To license",
  extra,
  className,
}: {
  bytes: number;
  tone?: "light" | "dark";
  label?: string;
  /** Optional trailing text, e.g. "+786.00 TiB" for an expansion. */
  extra?: string;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "inline-flex h-7 w-fit max-w-full items-center gap-2 whitespace-nowrap rounded-lg border px-2.5 text-[13px] tabular-nums",
        tone === "dark" ? "border-white/15 bg-white/[0.08] text-white" : "border-brand/50 bg-brand/[0.14] text-foreground",
        className
      )}
    >
      <span className={cn("text-[11px] font-semibold uppercase tracking-[0.05em]", tone === "dark" ? "text-white/60" : "text-brand-ink-strong")}>
        {label}
      </span>
      <span className="font-semibold">{formatLicenseTiB(bytes)}</span>
      <Term k="license" tone={tone} />
      {extra && <span className={cn("font-medium", tone === "dark" ? "text-brand" : "text-brand-ink-strong")}>{extra}</span>}
    </span>
  );
}

/** Estimated S3 throughput (HDD), shown next to the capacity result. The tooltip says how it was worked out. */
export function ThroughputBadge({
  estimate,
  tone = "light",
  label = "Est. throughput",
  extra,
  className,
}: {
  estimate: ThroughputResult;
  tone?: "light" | "dark";
  label?: string;
  /** Optional trailing text on the TCP row, e.g. "+2.0 GB/s read" for an expansion. */
  extra?: string;
  className?: string;
}) {
  if (!estimate) return null;
  // S3 over TCP first, then S3 over RDMA, whichever the estimate was made for.
  const rows = [estimate, estimate.alt].filter((e): e is NonNullable<typeof e> => !!e).sort((a, b) => (a.transport === "tcp" ? -1 : b.transport === "tcp" ? 1 : 0));
  const dim = tone === "dark" ? "text-white/60" : "text-muted-foreground";
  return (
    <span
      title={[...rows.map(perfBasisNote), PERF_DISCLAIMER].join("\n\n")}
      className={cn(
        "inline-grid w-fit max-w-full cursor-help grid-cols-[auto_auto_auto_auto] items-center gap-x-2 gap-y-0.5 whitespace-nowrap rounded-lg border px-2.5 py-1 text-[13px] leading-[18px] tabular-nums",
        tone === "dark" ? "border-white/15 bg-white/[0.08] text-white" : "border-border bg-muted/60 text-foreground",
        className
      )}
    >
      {/* The label may wrap onto two lines where space is tight (phone-width cards); the figures never do. */}
      <span className={cn("whitespace-normal text-[11px] font-semibold uppercase leading-[13px] tracking-[0.05em]", dim)} style={{ gridRow: `span ${rows.length}` }}>
        {label}
      </span>
      {rows.map((e, i) => (
        <span key={e.transport} className="contents">
          <span className={cn("text-[11px] font-semibold", dim)}>
            {e.transport === "rdma" ? "RDMA" : "TCP"}
            {e.derived && "*"}
          </span>
          <span>
            <span className={dim}>R</span> <span className="font-semibold">{formatGBps(e.read)}</span>
            <span className={tone === "dark" ? "text-white/40" : "text-muted-foreground/60"}> · </span>
            <span className={dim}>W</span> <span className="font-semibold">{formatGBps(e.write)}</span>
          </span>
          <span className={cn("font-medium", tone === "dark" ? "text-brand" : "text-brand-ink-strong")}>{i === 0 ? extra : null}</span>
        </span>
      ))}
      <span className={cn("col-span-4 text-[10.5px] font-medium italic", tone === "dark" ? "text-white/55" : "text-muted-foreground")}>{PERF_ESTIMATE_LABEL}</span>
    </span>
  );
}

/** "What this means": a result in plain sentences, with a button to copy it into an email or chat. */
export function PlainSummary({ text, tone = "light", className }: { text: string; tone?: "light" | "dark"; className?: string }) {
  const [copied, setCopied] = useState(false);
  const dark = tone === "dark";
  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      toast.success("Copied as text", { description: "Paste it into an email or chat." });
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error("Couldn't copy. Select the text and copy it instead.");
    }
  }
  return (
    <section
      aria-label="What this means"
      className={cn(
        "flex flex-col gap-2 rounded-xl border px-4 py-3.5",
        dark ? "border-white/15 bg-white/[0.06] text-white" : "border-border/80 bg-muted/40",
        className
      )}
    >
      <div className="flex items-center justify-between gap-3">
        <span className={cn("flex items-center gap-1.5 text-[13px] font-semibold", dark ? "text-white" : "text-foreground")}>
          <MessageSquareTextIcon className={cn("size-3.5", dark ? "text-brand" : "text-brand-ink")} aria-hidden />
          What this means
        </span>
        <button
          type="button"
          onClick={copy}
          className={cn(
            "inline-flex h-7 items-center gap-1.5 whitespace-nowrap rounded-lg border px-2.5 text-xs font-semibold transition-colors",
            dark ? "border-white/20 text-white/85 hover:bg-white/10" : "border-border bg-card hover:border-primary"
          )}
        >
          {copied ? <CheckIcon className="size-3.5" /> : <CopyIcon className="size-3.5" />}
          {copied ? "Copied" : "Copy as text"}
        </button>
      </div>
      <p className={cn("text-pretty text-[13px] leading-[19px]", dark ? "text-white/75" : "text-ink-soft")}>{text}</p>
    </section>
  );
}

/** The calculator's warnings, each list followed by one-click fixes where there are any. */
export function WarningsWithFixes({ warnings, fixes, onFix }: { warnings: string[]; fixes: Fix[]; onFix?: (f: Fix) => void }) {
  if (warnings.length === 0) return null;
  return (
    <div className="flex flex-col gap-2">
      {warnings.map((w) => (
        <WarningBox key={w}>{w}</WarningBox>
      ))}
      {onFix && fixes.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          <span className="flex items-center gap-1 font-semibold text-ink-soft">
            <WandSparklesIcon className="size-3.5 text-brand-ink" aria-hidden />
            Fix it:
          </span>
          {fixes.map((f) => (
            <button
              key={f.label}
              type="button"
              onClick={() => onFix(f)}
              className="h-7 whitespace-nowrap rounded-full border border-brand/60 bg-brand/[0.14] px-3 font-semibold text-foreground transition-colors hover:bg-brand/30"
            >
              {f.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
