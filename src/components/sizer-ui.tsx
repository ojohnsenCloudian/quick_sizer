"use client";

import { CheckIcon, InfoIcon, TriangleAlertIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { formatLicenseTiB } from "@/lib/calculator";
import { formatGBps, NO_FLASH_FIGURES, perfBasisNote, type ThroughputResult } from "@/lib/performance";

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

export function TipBox({ children, className, icon = false }: { children: React.ReactNode; className?: string; icon?: boolean }) {
  return (
    <div
      className={cn(
        "flex gap-2.5 rounded-[10px] bg-muted px-3.5 py-3 text-[13px] leading-[18px] text-[oklch(0.35_0.03_255)] animate-in fade-in slide-in-from-bottom-1 duration-200",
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
    <div className="flex gap-2.5 rounded-[10px] border border-amber-500/40 bg-amber-500/[0.08] px-3 py-2.5 text-[13px] leading-[18px] text-[oklch(0.35_0.03_255)]">
      <TriangleAlertIcon className="mt-0.5 size-3.5 shrink-0 text-amber-600" />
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
        done ? "bg-brand text-foreground" : current ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground",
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
}) {
  return (
    <input
      id={id}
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
      <span className={cn("text-[11px] font-semibold uppercase tracking-[0.05em]", tone === "dark" ? "text-white/60" : "text-[oklch(0.38_0.1_124)]")}>
        {label}
      </span>
      <span className="font-semibold">{formatLicenseTiB(bytes)}</span>
      {extra && <span className={cn("font-medium", tone === "dark" ? "text-brand" : "text-[oklch(0.38_0.1_124)]")}>{extra}</span>}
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
  /** Optional trailing text, e.g. "+2.0 GB/s read" for an expansion. */
  extra?: string;
  className?: string;
}) {
  if (!estimate) return null;
  if (estimate === "flash") {
    return (
      <span
        className={cn(
          "inline-flex h-7 w-fit max-w-full items-center gap-2 whitespace-nowrap rounded-lg border border-dashed px-2.5 text-[13px]",
          tone === "dark" ? "border-white/20 text-white/60" : "border-border text-muted-foreground",
          className
        )}
      >
        <span className="text-[11px] font-semibold uppercase tracking-[0.05em]">{label}</span>
        {NO_FLASH_FIGURES}
      </span>
    );
  }
  return (
    <span
      title={perfBasisNote(estimate)}
      className={cn(
        "inline-flex h-7 w-fit max-w-full cursor-help items-center gap-2 whitespace-nowrap rounded-lg border px-2.5 text-[13px] tabular-nums",
        tone === "dark" ? "border-white/15 bg-white/[0.08] text-white" : "border-border bg-muted/60 text-foreground",
        className
      )}
    >
      <span className={cn("text-[11px] font-semibold uppercase tracking-[0.05em]", tone === "dark" ? "text-white/60" : "text-muted-foreground")}>
        {label}
      </span>
      <span>
        <span className={tone === "dark" ? "text-white/60" : "text-muted-foreground"}>R</span>{" "}
        <span className="font-semibold">{formatGBps(estimate.read)}</span>
        <span className={tone === "dark" ? "text-white/40" : "text-muted-foreground/60"}> · </span>
        <span className={tone === "dark" ? "text-white/60" : "text-muted-foreground"}>W</span>{" "}
        <span className="font-semibold">{formatGBps(estimate.write)}</span>
      </span>
      {extra && <span className={cn("font-medium", tone === "dark" ? "text-brand" : "text-[oklch(0.38_0.1_124)]")}>{extra}</span>}
    </span>
  );
}
