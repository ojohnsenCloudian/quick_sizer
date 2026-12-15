// Calculators that can be switched on and off in /admin. Client-safe: no server imports.
// Size (/new, saved sizings, the planner and the home page estimate) is the core tool and always on.

export type FeatureKey = "smart" | "expansion" | "throughput" | "hardware" | "kvcache" | "mcp";
export type FeatureFlags = Record<FeatureKey, boolean>;

export const FEATURES: { key: FeatureKey; label: string; href: string; desc: string; defaultOn: boolean }[] = [
  { key: "smart", label: "Smart Sizer", href: "/smart", desc: "Describe a sizing, expansion, throughput target or node in plain English. Runs on the device, no AI.", defaultOn: true },
  { key: "expansion", label: "Expand", href: "/expansion", desc: "Expansion calculator, plus the calculate_expansion MCP tool.", defaultOn: true },
  { key: "throughput", label: "Throughput", href: "/throughput", desc: "Size a cluster for read and write GB/s, plus the size_for_throughput MCP tool.", defaultOn: true },
  { key: "hardware", label: "Hardware", href: "/hardwarespec", desc: "Hardware guide with reference node specs.", defaultOn: true },
  { key: "kvcache", label: "KV cache", href: "/kvcache", desc: "KV-cache S3 workload explorer for GPU inference.", defaultOn: false },
  { key: "mcp", label: "MCP", href: "/mcp", desc: "MCP setup page and the /api/mcp endpoint for AI assistants.", defaultOn: true },
];

export const DEFAULT_FLAGS = Object.fromEntries(FEATURES.map((f) => [f.key, f.defaultOn])) as FeatureFlags;

/** The feature a path belongs to, if it is a switchable one. */
export function featureForPath(path: string): FeatureKey | undefined {
  return FEATURES.find((f) => path === f.href || path.startsWith(`${f.href}/`) || path.startsWith(`${f.href}?`))?.key;
}

/** Whether a link to `href` should be shown. Paths that are not switchable are always on. */
export function isPathEnabled(flags: FeatureFlags, href: string): boolean {
  const key = featureForPath(href);
  return key ? flags[key] : true;
}
