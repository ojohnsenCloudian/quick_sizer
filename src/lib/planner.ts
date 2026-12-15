// Capacity planner: "I need X usable" → the hardware, node count and protection that get there.
// Rather than inverting the sizing formulas, it tries every catalog layout, drive size and protection
// scheme and asks `calculate()` for each, so every sizing rule (minimum nodes, even DC split,
// scheme validity, stop-write threshold) applies exactly as it does in the sizer.

import {
  calculate,
  policyShortName,
  isEcPolicy,
  distributedPresets,
  DC_POLICIES,
  EC_PRESETS,
  POLICY_MIN_NODES,
  type CalculationResult,
  type CalculatorInput,
  type DcCount,
  type DriveSizeUnit,
  type PolicyType,
} from "./calculator";
import { HARDWARE_MODELS, type DriveMedia, type FormFactor, type HardwareModel } from "./hardware";

export type TargetUnit = "TB" | "PB" | "TiB" | "PiB";
export const TARGET_UNITS: TargetUnit[] = ["TB", "PB", "TiB", "PiB"];
const UNIT_BYTES: Record<TargetUnit, number> = { TB: 1e12, PB: 1e15, TiB: 1024 ** 4, PiB: 1024 ** 5 };

export type PolicyFamily = "any" | "rf" | "ec";

export interface PlannerQuery {
  target: number;
  unit: TargetUnit;
  dc: DcCount;
  media: DriveMedia;
  formFactor: FormFactor | "any";
  /** Drive size in TB; 0 means any size. */
  driveSize: number;
  family: PolicyFamily;
  /** Only this protection (from the Smart Sizer); not part of the planner's URL. */
  scheme?: SchemeChoice;
}

/** One specific protection someone asked for, e.g. EC 4+2, RF3 or RF 2+1. */
export type SchemeChoice = { kind: "ec"; k: number; m: number } | { kind: "rf"; copies: number } | { kind: "rf2"; c1: number; c2: number };

export const DEFAULT_QUERY: PlannerQuery = {
  target: 0,
  unit: "PB",
  dc: 1,
  media: "hdd",
  formFactor: "any",
  driveSize: 0,
  family: "any",
};

/** Every option keeps one spare node per DC beyond what a stripe (or copy set) needs, so a failed node can be rebuilt. */
export const SPARE_NODES_PER_DC = 1;
/** Beyond this the planner stops; larger builds need a proper design session. */
export const MAX_NODES = 2000;
/** "Most resilient" only considers options within this factor of the least raw capacity. */
const RESILIENT_RAW_BUDGET = 1.5;

export function targetBytes(value: number, unit: TargetUnit): number {
  return value > 0 ? value * UNIT_BYTES[unit] : 0;
}

/** Decimal targets (TB/PB) are shown in TB/PB, binary ones in TiB/PiB. */
export function displayUnitFor(unit: TargetUnit): DriveSizeUnit {
  return unit === "TB" || unit === "PB" ? "TB" : "TiB";
}

export interface Protection {
  input: Pick<CalculatorInput, "policyType" | "rfCopies" | "rfCopiesDc1" | "rfCopiesDc2" | "ecK" | "ecM">;
  /** Nodes one stripe or copy set occupies in each DC. */
  perDc: number;
  /** Any this many node failures leave every object readable. */
  tolerates: number;
  /** Survives losing a whole data center. */
  siteLoss: boolean;
}

export function protections(dc: DcCount, family: PolicyFamily): Protection[] {
  const out: Protection[] = [];
  for (const policyType of DC_POLICIES[dc]) {
    const ec = isEcPolicy(policyType);
    if ((family === "rf" && ec) || (family === "ec" && !ec)) continue;
    switch (policyType) {
      case "RF_1DC":
        out.push({ input: { policyType, rfCopies: 3 }, perDc: 3, tolerates: 2, siteLoss: false });
        break;
      case "RF_2DC":
        // 2+2 only: 2+1 has the same 25% with less protection, and 1+1 survives just one node
        // failure, below the two-failure floor every other option meets (RF3, EC m ≥ 2).
        out.push({ input: { policyType, rfCopiesDc1: 2, rfCopiesDc2: 2 }, perDc: 2, tolerates: 3, siteLoss: true });
        break;
      case "EC_1DC":
        for (const s of EC_PRESETS) {
          out.push({ input: { policyType, ecK: s.k, ecM: s.m }, perDc: s.k + s.m, tolerates: s.m, siteLoss: false });
        }
        break;
      case "EC_REPLICATED_2DC":
        // A full stripe per DC: data is lost only once both stripes lose more than m fragments.
        for (const s of EC_PRESETS) {
          out.push({ input: { policyType, ecK: s.k, ecM: s.m }, perDc: s.k + s.m, tolerates: 2 * s.m + 1, siteLoss: true });
        }
        break;
      default:
        for (const s of distributedPresets(policyType)) {
          out.push({
            input: { policyType, ecK: s.k, ecM: s.m },
            perDc: Math.ceil((s.k + s.m) / dc),
            tolerates: s.m,
            siteLoss: true,
          });
        }
    }
  }
  return out;
}

/**
 * The protections to try: every standard one for the sites and family, or only the scheme asked for.
 * Distributed EC (3 and 4 sites) is limited to the supported presets, as in the sizer.
 */
export function protectionsFor(dc: DcCount, family: PolicyFamily, scheme?: SchemeChoice): Protection[] {
  if (!scheme) return protections(dc, family);
  const out: Protection[] = [];
  for (const policyType of DC_POLICIES[dc]) {
    const ec = isEcPolicy(policyType);
    if (scheme.kind === "ec") {
      if (!ec) continue;
      const { k, m } = scheme;
      if (policyType === "EC_1DC") out.push({ input: { policyType, ecK: k, ecM: m }, perDc: k + m, tolerates: m, siteLoss: false });
      else if (policyType === "EC_REPLICATED_2DC")
        out.push({ input: { policyType, ecK: k, ecM: m }, perDc: k + m, tolerates: 2 * m + 1, siteLoss: true });
      else if (distributedPresets(policyType).some((s) => s.k === k && s.m === m))
        out.push({ input: { policyType, ecK: k, ecM: m }, perDc: Math.ceil((k + m) / dc), tolerates: m, siteLoss: true });
    } else {
      if (ec) continue;
      if (policyType === "RF_1DC") {
        const n = scheme.kind === "rf" ? scheme.copies : scheme.c1 + scheme.c2;
        out.push({ input: { policyType, rfCopies: n }, perDc: n, tolerates: n - 1, siteLoss: false });
      } else {
        const [c1, c2] = scheme.kind === "rf2" ? [scheme.c1, scheme.c2] : [Math.ceil(scheme.copies / 2), Math.floor(scheme.copies / 2)];
        if (c1 < 1 || c2 < 1) continue;
        out.push({ input: { policyType, rfCopiesDc1: c1, rfCopiesDc2: c2 }, perDc: Math.max(c1, c2), tolerates: c1 + c2 - 1, siteLoss: true });
      }
    }
  }
  return out;
}

export interface PlanOption {
  key: string;
  model: HardwareModel;
  driveSize: number;
  input: CalculatorInput;
  result: CalculationResult;
  scheme: string;
  tolerates: number;
  siteLoss: boolean;
  /** Net usable above the target, as a fraction of the target. */
  overshoot: number;
}

export const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a);

/** Drive sizes on offer for the chosen media and chassis. */
export function driveSizeChoices(media: DriveMedia, formFactor: FormFactor | "any"): number[] {
  const sizes = HARDWARE_MODELS.filter((m) => m.media === media && (formFactor === "any" || m.formFactor === formFactor)).flatMap(
    (m) => m.sizeOptions
  );
  return [...new Set(sizes)].sort((a, b) => a - b);
}

export function planOptions(q: PlannerQuery): PlanOption[] {
  const need = targetBytes(q.target, q.unit);
  if (need <= 0) return [];
  const models = HARDWARE_MODELS.filter((m) => m.media === q.media && (q.formFactor === "any" || m.formFactor === q.formFactor));
  const prots = protectionsFor(q.dc, q.family, q.scheme);
  const out: PlanOption[] = [];

  for (const model of models) {
    // Every DC holds the same nodes, and multi-node chassis ship whole.
    const step = (q.dc * model.nodesPerChassis) / gcd(q.dc, model.nodesPerChassis);
    const sizes = q.driveSize ? model.sizeOptions.filter((s) => s === q.driveSize) : model.sizeOptions;
    // Every drive count × drive size the model ships, smallest node first.
    const layouts = model.driveCounts
      .flatMap((drives) => sizes.map((driveSize) => ({ drives, driveSize })))
      .sort((a, b) => a.drives * a.driveSize - b.drives * b.driveSize);
    for (const p of prots) {
      // A bigger node is only worth listing when it saves nodes.
      let fewestSoFar = Infinity;
      for (const { drives, driveSize } of layouts) {
        const base: CalculatorInput = {
          nodes: step,
          drivesPerNode: drives,
          driveSize,
          driveSizeUnit: "TB",
          ...p.input,
        };
        const perNode = calculate(base).netUsableBytes / step;
        if (perNode <= 0) continue;
        const minNodes = Math.max(POLICY_MIN_NODES[p.input.policyType], q.dc * (p.perDc + SPARE_NODES_PER_DC));
        let nodes = Math.ceil(Math.max(need / perNode - 1e-9, minNodes) / step) * step;
        let result = calculate({ ...base, nodes });
        if (result.netUsableBytes < need) {
          nodes += step;
          result = calculate({ ...base, nodes });
        }
        if (nodes > MAX_NODES || result.warnings.length > 0 || nodes >= fewestSoFar) continue;
        fewestSoFar = nodes;
        const input = { ...base, nodes };
        out.push({
          key: `${model.id}-${drives}x${driveSize}-${policyShortName(input)}-${input.policyType}`,
          model,
          driveSize,
          input,
          result,
          scheme: policyShortName(input),
          tolerates: p.tolerates,
          siteLoss: p.siteLoss,
          overshoot: result.netUsableBytes / need - 1,
        });
      }
    }
  }
  return out;
}

// ── ranking ──────────────────────────────────────────────────────────────────

export type SortKey = "nodes" | "raw" | "resilient";

export const SORT_LABELS: Record<SortKey, string> = {
  nodes: "Fewest nodes",
  raw: "Least raw capacity",
  resilient: "Most resilient",
};

export const SORT_HINTS: Record<SortKey, string> = {
  nodes: "Smallest node count, so the least rack space, power and network ports.",
  raw: "Most efficient protection, so the fewest drives to buy for the target.",
  resilient: "Tolerates the most failures while staying within 1.5× the least raw capacity.",
};

const COMPARE: Record<SortKey, (a: PlanOption, b: PlanOption) => number> = {
  nodes: (a, b) => a.input.nodes - b.input.nodes || a.result.rawBytes - b.result.rawBytes || b.tolerates - a.tolerates,
  raw: (a, b) => a.result.rawBytes - b.result.rawBytes || a.input.nodes - b.input.nodes || b.tolerates - a.tolerates,
  resilient: (a, b) =>
    Number(b.siteLoss) - Number(a.siteLoss) ||
    b.tolerates - a.tolerates ||
    a.input.nodes - b.input.nodes ||
    a.result.rawBytes - b.result.rawBytes,
};

export function sortOptions<T extends PlanOption>(options: T[], key: SortKey): T[] {
  return [...options].sort(COMPARE[key]);
}

export interface Highlight<T extends PlanOption = PlanOption> {
  option: T;
  keys: SortKey[];
}

/** The best option for each sort key, merged when one option wins more than one. */
export function highlights<T extends PlanOption>(options: T[]): Highlight<T>[] {
  if (options.length === 0) return [];
  const minRaw = Math.min(...options.map((o) => o.result.rawBytes));
  const pools: Record<SortKey, T[]> = {
    nodes: options,
    raw: options,
    resilient: options.filter((o) => o.result.rawBytes <= minRaw * RESILIENT_RAW_BUDGET),
  };
  const out: Highlight<T>[] = [];
  for (const key of ["nodes", "raw", "resilient"] as SortKey[]) {
    let best = sortOptions(pools[key], key)[0];
    if (!best) continue;
    // An option already shown that is just as resilient takes the badge instead of a near-duplicate card.
    if (key === "resilient") {
      const top = best;
      best = out.map((h) => h.option).find((o) => o.siteLoss === top.siteLoss && o.tolerates === top.tolerates) ?? top;
    }
    const existing = out.find((h) => h.option.key === best.key);
    if (existing) existing.keys.push(key);
    else out.push({ option: best, keys: [key] });
  }
  return out;
}

export function toleranceText(o: Pick<PlanOption, "tolerates" | "siteLoss">): string {
  const nodes = `Any ${o.tolerates} node failure${o.tolerates === 1 ? "" : "s"}`;
  return o.siteLoss ? `${nodes}, or a full site` : nodes;
}

// ── links and URL state ──────────────────────────────────────────────────────

/** Opens the option in the sizer, on its result. */
export function sizerHref(o: PlanOption): string {
  const i = o.input;
  const p = new URLSearchParams({
    nodes: String(i.nodes),
    drives: String(i.drivesPerNode),
    size: String(i.driveSize),
    policy: i.policyType,
  });
  if (isEcPolicy(i.policyType)) {
    p.set("k", String(i.ecK));
    p.set("m", String(i.ecM));
  } else if (i.policyType === "RF_1DC") {
    p.set("rf", String(i.rfCopies ?? 3));
  } else {
    p.set("c1", String(i.rfCopiesDc1));
    p.set("c2", String(i.rfCopiesDc2));
  }
  return `/new?${p}`;
}

export function queryToSearch(q: PlannerQuery): string {
  const p = new URLSearchParams({ start: "target" });
  if (q.target > 0) p.set("t", String(q.target));
  p.set("tu", q.unit);
  p.set("dc", String(q.dc));
  p.set("media", q.media);
  if (q.formFactor !== "any") p.set("ff", q.formFactor);
  if (q.driveSize) p.set("ds", String(q.driveSize));
  if (q.family !== "any") p.set("fam", q.family);
  return p.toString();
}

type Params = { [key: string]: string | string[] | undefined };

export function queryFromParams(sp: Params): PlannerQuery {
  const get = (k: string) => {
    const v = sp[k];
    return Array.isArray(v) ? v[0] : v;
  };
  const num = (k: string) => {
    const n = Number(get(k));
    return Number.isFinite(n) && n > 0 ? n : 0;
  };
  const pick = <T extends string | number>(value: T | undefined, allowed: readonly T[], fallback: T): T =>
    value !== undefined && allowed.includes(value) ? value : fallback;

  const media = pick(get("media") as DriveMedia, ["hdd", "flash"], DEFAULT_QUERY.media);
  const ff = pick(get("ff") as FormFactor, ["1u", "2u", "4u"], "any" as FormFactor | "any");
  const formFactor = HARDWARE_MODELS.some((m) => m.media === media && m.formFactor === ff) ? ff : "any";
  const ds = num("ds");
  return {
    target: Math.min(num("t"), 1e6),
    unit: pick(get("tu") as TargetUnit, TARGET_UNITS, DEFAULT_QUERY.unit),
    dc: pick(num("dc") as DcCount, [1, 2, 3, 4], DEFAULT_QUERY.dc),
    media,
    formFactor,
    driveSize: driveSizeChoices(media, formFactor).includes(ds) ? ds : 0,
    family: pick(get("fam") as PolicyFamily, ["any", "rf", "ec"], "any"),
  };
}

/** Which policy families exist for a DC count (3 and 4 DCs are EC only). */
export function familiesFor(dc: DcCount): PolicyFamily[] {
  const hasRf = DC_POLICIES[dc].some((p: PolicyType) => !isEcPolicy(p));
  return hasRf ? ["any", "rf", "ec"] : ["ec"];
}
