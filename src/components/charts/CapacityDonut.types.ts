import type { CSSProperties, ReactNode } from "react";
import { z } from "zod";
import type { ChartMode, ChartSurface } from "./graphite/Chart";

/** Runtime schema — single source of truth; the TS type is inferred from it. */
export const CapacityDonutDatumSchema = z.object({
  name: z.string(),
  capacity: z.number(),
});

export type CapacityDonutDatum = z.infer<typeof CapacityDonutDatumSchema>;

export interface CapacityDonutProps {
  /** Rows to render. Fetch anywhere and pass in; the component never fetches. */
  readonly data: readonly CapacityDonutDatum[];
  /** Shows a skeleton instead of the chart. */
  readonly loading?: boolean;
  /** Rendered when `data` is empty and not loading. */
  readonly emptyState?: ReactNode;
  readonly onPointClick?: (datum: CapacityDonutDatum) => void;
  readonly formatValue?: (value: number) => string;
  /** Overrides graphiteTheme.defaultMode for this instance. */
  readonly mode?: ChartMode;
  /** Overrides graphiteTheme.surface for this instance. */
  readonly surface?: ChartSurface;
  /** Show Graphite's title / headline row. Default false: the host card has its own. */
  readonly header?: boolean;
  /** Layout density; "compact" suits the ~350px result panel. Default compact. */
  readonly density?: "comfortable" | "compact";
  readonly title?: string;
  readonly unit?: string;
  readonly "aria-label"?: string;
  readonly className?: string;
  readonly style?: CSSProperties;
}
