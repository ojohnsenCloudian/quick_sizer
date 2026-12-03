"use client";

import type { CSSProperties } from "react";
import { CapacityDonut } from "@/components/charts/CapacityDonut";
import { CapacityFunnel } from "@/components/charts/CapacityFunnel";
import { graphiteTheme } from "@/lib/graphite.theme";
import { formatBytes, type CalculationResult, type DriveSizeUnit } from "@/lib/calculator";

// Net usable · stop-write reserve · overhead — the Graphite theme palette (src/lib/graphite.theme.ts).
export const CAPACITY_COLORS = {
  net: graphiteTheme.palette[0],
  reserve: graphiteTheme.palette[1],
  overhead: graphiteTheme.palette[2],
} as const;

/** Donut: where the raw capacity goes (net usable, stop-write reserve, RF/EC overhead). */
export function CapacityBreakdown({
  result,
  unit,
  isEc,
  size = 108,
}: {
  result: CalculationResult;
  unit: DriveSizeUnit;
  isEc: boolean;
  size?: number;
}) {
  const data = [
    { name: "Net usable", capacity: result.netUsableBytes },
    { name: "Stop-write reserve", capacity: result.policyUsableBytes - result.netUsableBytes },
    { name: isEc ? "Parity overhead" : "Replica overhead", capacity: result.rawBytes - result.policyUsableBytes },
  ];
  const netPct = result.rawBytes > 0 ? Math.round((result.netUsableBytes / result.rawBytes) * 100) : 0;

  return (
    <div className="flex flex-col gap-2">
      <CapacityDonut
        data={data}
        formatValue={(v) => formatBytes(v, unit)}
        aria-label={`Where the raw capacity goes: ${netPct}% usable`}
        style={{ "--gr-donut": `${size}px` } as CSSProperties}
      />
      <div className="flex items-center gap-2 pl-[calc(var(--gr-donut,128px)+31px)] text-[13px]" style={{ "--gr-donut": `${size}px` } as CSSProperties}>
        <span className="text-muted-foreground">Raw capacity</span>
        <span className="ml-auto font-medium tabular-nums">{formatBytes(result.rawBytes, unit)}</span>
        <span className="min-w-[26px]" />
      </div>
    </div>
  );
}

/** Funnel: raw → after RF/EC → net usable. */
export function CapacityStepsBar({ result, unit }: { result: CalculationResult; unit: DriveSizeUnit; height?: number }) {
  return (
    <div>
      <div className="mb-2.5 text-xs font-semibold text-muted-foreground">Raw to writable</div>
      <CapacityFunnel
        data={[
          { name: "Raw", capacity: result.rawBytes },
          { name: "After RF/EC", capacity: result.policyUsableBytes },
          { name: "Net usable", capacity: result.netUsableBytes },
        ]}
        formatValue={(v) => formatBytes(v, unit)}
      />
    </div>
  );
}
