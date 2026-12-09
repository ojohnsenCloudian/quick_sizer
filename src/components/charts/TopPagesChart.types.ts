import type { CSSProperties, ReactNode } from "react";
import { z } from "zod";
import type { ChartMode, ChartSurface } from "./graphite/Chart";

/** Runtime schema — single source of truth; the TS type is inferred from it. */
export const TopPagesDatumSchema = z.object({
  label: z.string(),
  visitors: z.number(),
});

export type TopPagesDatum = z.infer<typeof TopPagesDatumSchema>;

export interface TopPagesChartProps {
  /** Rows to render. Fetch anywhere and pass in; the component never fetches. */
  readonly data: readonly TopPagesDatum[];
  /** Shows a skeleton instead of the chart. */
  readonly loading?: boolean;
  /** Rendered when `data` is empty and not loading. */
  readonly emptyState?: ReactNode;
  readonly onPointClick?: (datum: TopPagesDatum) => void;
  readonly formatValue?: (value: number) => string;
  /** Overrides graphiteTheme.defaultMode for this instance. */
  readonly mode?: ChartMode;
  /** Overrides graphiteTheme.surface for this instance. */
  readonly surface?: ChartSurface;
  readonly className?: string;
  readonly style?: CSSProperties;
}
