import type { CSSProperties, ReactNode } from "react";
import { z } from "zod";
import type { ChartMode, ChartSurface } from "./graphite/Chart";

/** Runtime schema — single source of truth; the TS type is inferred from it. */
export const KvOpsMixDatumSchema = z.object({
  name: z.string(),
  rate: z.number(),
});

export type KvOpsMixDatum = z.infer<typeof KvOpsMixDatumSchema>;

export interface KvOpsMixProps {
  /** Rows to render. Fetch anywhere and pass in; the component never fetches. */
  readonly data: readonly KvOpsMixDatum[];
  /** Shows a skeleton instead of the chart. */
  readonly loading?: boolean;
  /** Rendered when `data` is empty and not loading. */
  readonly emptyState?: ReactNode;
  readonly onPointClick?: (datum: KvOpsMixDatum) => void;
  readonly formatValue?: (value: number) => string;
  /** Overrides graphiteTheme.defaultMode for this instance. */
  readonly mode?: ChartMode;
  /** Overrides graphiteTheme.surface for this instance. */
  readonly surface?: ChartSurface;
  readonly className?: string;
  readonly style?: CSSProperties;
}
