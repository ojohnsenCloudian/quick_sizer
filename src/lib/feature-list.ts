// Calculators that can be switched on and off in /admin. Client-safe: no server imports.
// Size (/new, saved sizings, the planner and the home page estimate) is the core tool and always on.

export type FeatureKey = "smart" | "expansion" | "throughput" | "hardware" | "deletion" | "kvcache" | "mcp";
export type FeatureFlags = Record<FeatureKey, boolean>;

export const FEATURES: { key: FeatureKey; label: string; href: string; desc: string; defaultOn: boolean }[] = [
  { key: "smart", label: "Smart Sizer", href: "/smart", desc: "Describe a sizing, expansion, throughput target or node in plain English.", defaultOn: true },
  { key: "expansion", label: "Expand", href: "/expansion", desc: "Expansion calculator, plus the calculate_expansion MCP tool.", defaultOn: true },
  { key: "throughput", label: "Throughput", href: "/throughput", desc: "Size a cluster for read and write GB/s, plus the size_for_throughput MCP tool.", defaultOn: true },
  { key: "hardware", label: "Hardware", href: "/hardwarespec", desc: "Hardware guide with reference node specs.", defaultOn: true },
  { key: "deletion", label: "Deletion rate", href: "/deletion", desc: "How much a cluster can delete per day, or how many servers a delete workload needs.", defaultOn: true },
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

// ── beta labels ─────────────────────────────────────────────────────────────
// Any calculator, Size included, can be marked as beta in /admin. A beta calculator works as normal
// but carries a "Beta" badge wherever it is linked or shown.

export type BetaKey = "size" | FeatureKey;
export type BetaFlags = Record<BetaKey, boolean>;

export const BETA_TOOLS: { key: BetaKey; label: string; href: string }[] = [
  { key: "size", label: "Size", href: "/new" },
  ...FEATURES.map(({ key, label, href }) => ({ key, label, href })),
];

/** New calculators start as beta; the rest are not. */
export const DEFAULT_BETA = Object.fromEntries(BETA_TOOLS.map((t) => [t.key, t.key === "deletion"])) as BetaFlags;

/** Database row key for a calculator's beta switch. */
export function betaRowKey(key: BetaKey): string {
  return `beta_${key}`;
}

/** The calculator a path belongs to, for its beta badge. */
export function betaKeyForPath(path: string): BetaKey | undefined {
  if (path === "/new" || path.startsWith("/new?") || path.startsWith("/new/")) return "size";
  return featureForPath(path);
}

/** Whether a link to `href` should carry a beta badge. */
export function isPathBeta(beta: BetaFlags, href: string): boolean {
  const key = betaKeyForPath(href);
  return key ? beta[key] : false;
}
