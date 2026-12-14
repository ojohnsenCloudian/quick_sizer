import type { CSSProperties, ReactNode } from "react";
import { z } from "zod";
import type { ChartMode, ChartSurface } from "./graphite/Chart";

/** Runtime schema — single source of truth; the TS type is inferred from it. */
export const KvThroughputSweepDatumSchema = z.object({
  label: z.string(),
  Read: z.number(),
  Write: z.number(),
});

export type KvThroughputSweepDatum = z.infer<typeof KvThroughputSweepDatumSchema>;

export interface KvThroughputSweepProps {
  /** Rows to render. Fetch anywhere and pass in; the component never fetches. */
  readonly data: readonly KvThroughputSweepDatum[];
  /** Shows a skeleton instead of the chart. */
  readonly loading?: boolean;
  /** Rendered when `data` is empty and not loading. */
  readonly emptyState?: ReactNode;
  readonly onPointClick?: (datum: KvThroughputSweepDatum) => void;
  readonly formatValue?: (value: number) => string;
  /** Overrides graphiteTheme.defaultMode for this instance. */
  readonly mode?: ChartMode;
  /** Overrides graphiteTheme.surface for this instance. */
  readonly surface?: ChartSurface;
  /** Row index of the current setting; drawn as a dashed line. */
  readonly marker?: number;
  readonly className?: string;
  readonly style?: CSSProperties;
}
