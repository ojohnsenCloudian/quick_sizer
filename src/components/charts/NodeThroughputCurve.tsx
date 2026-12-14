"use client";

import { Chart } from "./graphite/Chart";
import { graphiteTheme } from "@/lib/graphite.theme";
import type { NodeThroughputCurveProps, NodeThroughputCurveDatum } from "./NodeThroughputCurve.types";

const X_KEY = "label" as const satisfies keyof NodeThroughputCurveDatum;
const SERIES_KEYS = ["Read", "Write", "RDMA read", "RDMA write"] as const satisfies readonly (keyof NodeThroughputCurveDatum)[];

// App palette: navy read, lime write. The host card renders title and legend.
const theme = { ...graphiteTheme, palette: ["var(--viz-navy)", "var(--viz-lime)", "var(--viz-slate)", "var(--viz-lime-mid)"], grid: true, labels: false };

/**
 * NodeThroughputCurve — Graphite line chart of per-node HDD throughput against drives per node; presentational.
 */
export function NodeThroughputCurve({
  data,
  loading = false,
  emptyState = null,
  onPointClick,
  formatValue,
  mode = graphiteTheme.defaultMode,
  surface = graphiteTheme.surface,
  marker,
  className,
  style,
}: NodeThroughputCurveProps) {
  const rows = data.filter(Boolean);

  if (loading) return <Chart.Skeleton className={className} aria-busy />;
  if (rows.length === 0) return <>{emptyState}</>;

  return (
    <Chart
      type="line"
      theme={theme}
      surface={surface}
      mode={mode}
      data={rows}
      x={X_KEY}
      series={SERIES_KEYS}
      title="Throughput per node by drives per node"
      unit="GB/s"
      header={false}
      density="compact"
      marker={marker}
      onPointClick={onPointClick}
      formatValue={formatValue}
      className={["w-full", className].filter(Boolean).join(" ")}
      style={style}
      role="img"
      aria-label="Throughput per node by drives per node"
    />
  );
}
