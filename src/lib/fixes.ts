// One-click fixes for the problems calculate() warns about. Client-safe.

import {
  availableEcSchemes,
  calculate,
  EC_MIN_K,
  EC_MIN_M,
  evenNodeOptions,
  isEcPolicy,
  POLICY_DC_COUNT,
  type CalculatorInput,
  type DcCount,
} from "@/lib/calculator";

export interface Fix {
  label: string;
  patch: Partial<CalculatorInput>;
}

const perSite = (n: number, dc: number) => (dc > 1 ? ` · ${n / dc} per site` : "");

/** Changes that clear the current warnings, most useful first. Each one is checked to leave no warning behind. */
export function fixesFor(input: CalculatorInput): Fix[] {
  const result = calculate(input);
  if (result.warnings.length === 0) return [];
  const dc = POLICY_DC_COUNT[input.policyType];
  const candidates: Fix[] = [];

  // Uneven split across sites: the nearest even node counts.
  for (const n of evenNodeOptions(input.nodes, dc as DcCount)) candidates.push({ label: `Use ${n} nodes${perSite(n, dc)}`, patch: { nodes: n } });

  // Too few nodes for the scheme: enough nodes, or a smaller scheme that fits the nodes there are.
  if (result.nodesPerDcFloor < result.minNodesPerDc) {
    const n = result.minNodesPerDc * dc;
    candidates.push({ label: `Use ${n} nodes${perSite(n, dc)}`, patch: { nodes: n } });
  }

  if (isEcPolicy(input.policyType)) {
    // The most efficient supported scheme that fits, for a scheme that is too wide, unsupported or uneven across sites.
    const fits = availableEcSchemes(input.policyType, input.nodes)
      .filter((s) => s.k >= EC_MIN_K && s.m >= EC_MIN_M && !(s.k === input.ecK && s.m === input.ecM))
      .sort((a, b) => b.k / (b.k + b.m) - a.k / (a.k + a.m));
    for (const s of fits.slice(0, 2)) candidates.push({ label: `Use EC ${s.k}+${s.m}`, patch: { ecK: s.k, ecM: s.m } });
  }

  if (input.policyType === "RF_2DC") {
    const c1 = input.rfCopiesDc1 ?? 2;
    const c2 = input.rfCopiesDc2 ?? 1;
    if (c1 > 0 && c2 > 0 && c1 !== c2) {
      const [lo, hi] = [Math.min(c1, c2), Math.max(c1, c2)];
      candidates.push({ label: `Use RF ${hi}+${hi}`, patch: { rfCopiesDc1: hi, rfCopiesDc2: hi } });
      candidates.push({ label: `Use RF ${lo}+${lo}`, patch: { rfCopiesDc1: lo, rfCopiesDc2: lo } });
    }
  }

  // Keep the fixes that actually clear every warning; else those that clear at least one.
  const seen = new Set<string>();
  const unique = candidates.filter((f) => !seen.has(f.label) && seen.add(f.label));
  const left = (f: Fix) => calculate({ ...input, ...f.patch }).warnings.length;
  const clean = unique.filter((f) => left(f) === 0);
  return (clean.length ? clean : unique.filter((f) => left(f) < result.warnings.length)).slice(0, 3);
}
