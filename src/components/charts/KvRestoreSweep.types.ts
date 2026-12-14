import type { CSSProperties, ReactNode } from "react";
import { z } from "zod";
import type { ChartMode, ChartSurface } from "./graphite/Chart";

/** Runtime schema — single source of truth; the TS type is inferred from it. */
export const KvRestoreSweepDatumSchema = z.object({
  label: z.string(),
  Recompute: z.number(),
  Restore: z.number(),
});

export type KvRestoreSweepDatum = z.infer<typeof KvRestoreSweepDatumSchema>;

export interface KvRestoreSweepProps {
  /** Rows to render. Fetch anywhere and pass in; the component never fetches. */
  readonly data: readonly KvRestoreSweepDatum[];
  /** Shows a skeleton instead of the chart. */
  readonly loading?: boolean;
  /** Rendered when `data` is empty and not loading. */
  readonly emptyState?: ReactNode;
  readonly onPointClick?: (datum: KvRestoreSweepDatum) => void;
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
