import type { CSSProperties, ReactNode } from "react";
import { z } from "zod";
import type { ChartMode, ChartSurface } from "./graphite/Chart";

/** Runtime schema — single source of truth; the TS type is inferred from it. */
export const ExpansionSourceDonutDatumSchema = z.object({
  name: z.string(),
  capacity: z.number(),
});

export type ExpansionSourceDonutDatum = z.infer<typeof ExpansionSourceDonutDatumSchema>;

export interface ExpansionSourceDonutProps {
  /** Rows to render. Fetch anywhere and pass in; the component never fetches. */
  readonly data: readonly ExpansionSourceDonutDatum[];
  /** Shows a skeleton instead of the chart. */
  readonly loading?: boolean;
  /** Rendered when `data` is empty and not loading. */
  readonly emptyState?: ReactNode;
  readonly onPointClick?: (datum: ExpansionSourceDonutDatum) => void;
  readonly formatValue?: (value: number) => string;
  /** Overrides graphiteTheme.defaultMode for this instance. */
  readonly mode?: ChartMode;
  /** Overrides graphiteTheme.surface for this instance. */
  readonly surface?: ChartSurface;
  /** Show Graphite's title / headline row. Default false: the host card has its own. */
  readonly header?: boolean;
  readonly "aria-label"?: string;
  readonly className?: string;
  readonly style?: CSSProperties;
}
