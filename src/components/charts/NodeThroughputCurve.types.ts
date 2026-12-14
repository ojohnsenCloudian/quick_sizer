import type { CSSProperties, ReactNode } from "react";
import { z } from "zod";
import type { ChartMode, ChartSurface } from "./graphite/Chart";

/** Runtime schema — single source of truth; the TS type is inferred from it. */
export const NodeThroughputCurveDatumSchema = z.object({
  label: z.string(),
  Read: z.number(),
  Write: z.number(),
  "RDMA read": z.number().optional(),
  "RDMA write": z.number().optional(),
});

export type NodeThroughputCurveDatum = z.infer<typeof NodeThroughputCurveDatumSchema>;

export interface NodeThroughputCurveProps {
  /** Rows to render. Fetch anywhere and pass in; the component never fetches. */
  readonly data: readonly NodeThroughputCurveDatum[];
  readonly loading?: boolean;
  readonly emptyState?: ReactNode;
  readonly onPointClick?: (datum: NodeThroughputCurveDatum) => void;
  readonly formatValue?: (value: number) => string;
  readonly mode?: ChartMode;
  readonly surface?: ChartSurface;
  /** Row index of the current setting; drawn as a dashed line. */
  readonly marker?: number;
  readonly className?: string;
  readonly style?: CSSProperties;
}
