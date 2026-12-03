import type { CSSProperties, ReactNode } from "react";
import { z } from "zod";
import type { ChartMode, ChartSurface } from "./graphite/Chart";

/** Runtime schema — single source of truth; the TS type is inferred from it. */
export const ExpansionCompareDatumSchema = z.object({
  label: z.string(),
  Today: z.number(),
  Added: z.number(),
});

export type ExpansionCompareDatum = z.infer<typeof ExpansionCompareDatumSchema>;

export interface ExpansionCompareChartProps {
  /** Rows to render. Fetch anywhere and pass in; the component never fetches. */
  readonly data: readonly ExpansionCompareDatum[];
  /** Shows a skeleton instead of the chart. */
  readonly loading?: boolean;
  /** Rendered when `data` is empty and not loading. */
  readonly emptyState?: ReactNode;
  readonly onPointClick?: (datum: ExpansionCompareDatum) => void;
  readonly formatValue?: (value: number) => string;
  /** Overrides graphiteTheme.defaultMode for this instance. */
  readonly mode?: ChartMode;
  /** Overrides graphiteTheme.surface for this instance. */
  readonly surface?: ChartSurface;
  /** Show Graphite's title / headline row. Default false: the host card has its own. */
  readonly header?: boolean;
  readonly className?: string;
  readonly style?: CSSProperties;
}
