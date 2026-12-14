import type { CSSProperties, ReactNode } from "react";
import { z } from "zod";
import type { ChartMode, ChartSurface } from "./graphite/Chart";

/** Runtime schema — single source of truth; the TS type is inferred from it. */
export const KvOpsSweepDatumSchema = z.object({
  label: z.string(),
  GET: z.number(),
  PUT: z.number(),
  HEAD: z.number(),
});

export type KvOpsSweepDatum = z.infer<typeof KvOpsSweepDatumSchema>;

export interface KvOpsSweepProps {
  /** Rows to render. Fetch anywhere and pass in; the component never fetches. */
  readonly data: readonly KvOpsSweepDatum[];
  /** Shows a skeleton instead of the chart. */
  readonly loading?: boolean;
  /** Rendered when `data` is empty and not loading. */
  readonly emptyState?: ReactNode;
  readonly onPointClick?: (datum: KvOpsSweepDatum) => void;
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
