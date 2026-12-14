"use client";

import { useState } from "react";
import { GaugeIcon } from "lucide-react";
import { CapacityBreakdown, CapacityStepsBar } from "@/components/capacity-charts";
import { InfoButton, LicenseBadge, Segmented, ThroughputBadge, TipBox, WarningBox } from "@/components/sizer-ui";
import { usePerfMode } from "@/components/feature-flags";
import { estimatePerformance } from "@/lib/performance";
import { cn } from "@/lib/utils";
import {
  formatBytes,
  isEcPolicy,
  policyShortName,
  type CalculationResult,
  type CalculatorInput,
  type DriveSizeUnit,
} from "@/lib/calculator";

const UNITS = ["TB", "TiB"] as const;

export function ResultsPanel({
  result,
  input,
  displayUnit: controlledUnit,
  onDisplayUnitChange,
  emptyHint = "Enter your hardware to see a live estimate.",
  footer,
  rail = false,
}: {
  result: CalculationResult | null;
  input: CalculatorInput;
  displayUnit?: DriveSizeUnit;
  onDisplayUnitChange?: (u: DriveSizeUnit) => void;
  emptyHint?: string;
  footer?: React.ReactNode;
  /** Sizer rail: the headline number already sits in the hero, so this panel explains the breakdown. */
  rail?: boolean;
}) {
  const [localUnit, setLocalUnit] = useState<DriveSizeUnit>(input.driveSizeUnit);
  const [showStopTip, setShowStopTip] = useState(false);
  const unit = controlledUnit ?? localUnit;
  const perfMode = usePerfMode();
  const perf = result ? estimatePerformance(input.nodes, input.drivesPerNode, input, perfMode) : null;
  const setUnit = onDisplayUnitChange ?? setLocalUnit;

  return (
    <div className="overflow-hidden rounded-2xl border border-border/70 bg-card shadow-[0_1px_2px_rgb(0_0_0/0.04)]">
      <div className="flex items-center justify-between px-5 pt-4">
        <div className="flex items-center gap-2 font-semibold">
          <GaugeIcon className="size-4 text-muted-foreground" />
          <span className="whitespace-nowrap">{rail ? "Where the capacity goes" : "Net usable capacity"}</span>
        </div>
        <Segmented options={UNITS} value={unit} onChange={setUnit} buttonClassName="h-6" />
      </div>

      {!result ? (
        <div className="flex flex-col gap-3.5 px-5 pb-6 pt-7">
          <div className="text-[40px] font-semibold leading-[44px] tracking-[-0.03em] text-border tabular-nums">— {unit}</div>
          <div className="h-2.5 rounded-full bg-[repeating-linear-gradient(90deg,var(--muted)_0_8px,oklch(0.93_0.006_255)_8px_16px)]" />
          <p className="text-[13px] text-muted-foreground">{emptyHint}</p>
        </div>
      ) : (
        <>
          <div className="flex flex-col gap-3.5 px-5 pt-5">
            <div>
              <div
                className={cn(
                  "font-semibold tabular-nums",
                  rail ? "text-[26px] leading-[30px] tracking-[-0.02em]" : "text-[40px] leading-[44px] tracking-[-0.03em]"
                )}
              >
                {formatBytes(result.netUsableBytes, unit)}
              </div>
              <div className={cn("text-[13px] text-muted-foreground", rail ? "mt-0.5" : "mt-1")}>
                writable, at the 90% stop-write threshold{" "}
                <InfoButton label="About the stop-write threshold" onClick={() => setShowStopTip((v) => !v)} />
              </div>
              <div className="mt-2.5 flex flex-wrap gap-1.5">
                <LicenseBadge bytes={result.netUsableBytes} />
                <ThroughputBadge estimate={perf} />
              </div>
            </div>
            {showStopTip && (
              <TipBox>
                HyperStore stops accepting writes to a disk once it is 90% full, to leave room for repairs and
                rebalancing. Only capacity below that line counts as writable.
              </TipBox>
            )}
            <CapacityBreakdown result={result} unit={unit} isEc={isEcPolicy(input.policyType)} />
            <CapacityStepsBar result={result} unit={unit} />
            <div className="grid grid-cols-3 gap-2 rounded-xl bg-muted/60 px-3.5 py-3 text-xs text-muted-foreground">
              <div>
                <div>Policy</div>
                <div className="mt-0.5 text-[13px] font-semibold text-foreground">{policyShortName(input)}</div>
              </div>
              <div>
                <div>Efficiency</div>
                <div className="mt-0.5 text-[13px] font-semibold text-foreground tabular-nums">
                  {(result.efficiency * 100).toFixed(1)}%
                </div>
              </div>
              <div>
                <div>Topology</div>
                <div className="mt-0.5 text-[13px] font-semibold text-foreground">
                  {result.dcCount} DC · {result.nodesPerDc % 1 === 0 ? result.nodesPerDc : result.nodesPerDc.toFixed(1)} nodes/DC
                </div>
              </div>
            </div>
            {result.warnings.length > 0 && (
              <div className="flex flex-col gap-2">
                {result.warnings.map((w) => (
                  <WarningBox key={w}>{w}</WarningBox>
                ))}
              </div>
            )}
          </div>
          {footer ? <div className="flex flex-col gap-2 px-5 pb-5 pt-4">{footer}</div> : <div className="h-5" />}
        </>
      )}
    </div>
  );
}
