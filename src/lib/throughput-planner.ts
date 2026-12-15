// Throughput planner: "I need X GB/s read and Y GB/s write" → the hardware, node count and protection that get there.
// Same approach as the capacity planner: try every catalog layout, drive size and protection scheme, and size each
// one with the same throughput model (src/lib/performance.ts) and sizing rules (calculate()) as the rest of the app.

import { calculate, policyShortName, POLICY_MIN_NODES, type CalculatorInput, type DcCount } from "./calculator";
import { HARDWARE_MODELS, type DriveMedia, type FormFactor } from "./hardware";
import { estimatePerformance, type PerfMode, type PerfTransport, type PerformanceEstimate } from "./performance";
import {
  familiesFor,
  gcd,
  sortOptions,
  protectionsFor,
  targetBytes,
  MAX_NODES,
  SPARE_NODES_PER_DC,
  TARGET_UNITS,
  type PlanOption,
  type PolicyFamily,
  type SchemeChoice,
  type TargetUnit,
} from "./planner";

export type MediaChoice = "any" | DriveMedia;

export interface ThroughputQuery {
  /** Client GB/s needed; 0 means no requirement. */
  read: number;
  write: number;
  /** Optional minimum usable capacity; 0 means none. */
  capacity: number;
  capUnit: TargetUnit;
  /** Extra throughput on top of the requirement, as a fraction (0.2 = 20%). */
  headroom: number;
  dc: DcCount;
  media: MediaChoice;
  formFactor: FormFactor | "any";
  /** Drive size in TB; 0 means any size. */
  driveSize: number;
  family: PolicyFamily;
  /** S3 transport to size for; HDD over RDMA is derived from the flash uplift. */
  transport: PerfTransport;
  /** Only this protection (from the Smart Sizer); not part of the planner's URL. */
  scheme?: SchemeChoice;
}

export const DEFAULT_TP_QUERY: ThroughputQuery = {
  read: 0,
  write: 0,
  capacity: 0,
  capUnit: "PB",
  headroom: 0,
  dc: 1,
  media: "any",
  formFactor: "any",
  driveSize: 0,
  family: "any",
  transport: "tcp",
};

export const HEADROOM_CHOICES = [0, 0.2, 0.3, 0.5] as const;

/** What set the node count. "minimum" is the policy's minimum nodes plus one spare per site. */
export type Limit = "read" | "write" | "capacity" | "minimum";

export const LIMIT_LABELS: Record<Limit, string> = {
  read: "Reads",
  write: "Writes",
  capacity: "Capacity",
  minimum: "Policy minimum",
};

export interface ThroughputOption extends PlanOption {
  perf: PerformanceEstimate;
  limit: Limit;
}

function modelsFor(q: Pick<ThroughputQuery, "media" | "formFactor">) {
  return HARDWARE_MODELS.filter((m) => (q.media === "any" || m.media === q.media) && (q.formFactor === "any" || m.formFactor === q.formFactor));
}

/** Drive sizes on offer for the chosen media (or both) and chassis. */
export function tpDriveSizeChoices(media: MediaChoice, formFactor: FormFactor | "any"): number[] {
  return [...new Set(modelsFor({ media, formFactor }).flatMap((m) => m.sizeOptions))].sort((a, b) => a - b);
}

export function tpChassisChoices(media: MediaChoice): FormFactor[] {
  return [...new Set(HARDWARE_MODELS.filter((m) => media === "any" || m.media === media).map((m) => m.formFactor))];
}

export function throughputOptions(q: ThroughputQuery, mode: PerfMode): ThroughputOption[] {
  if (!(q.read > 0) && !(q.write > 0)) return [];
  const needRead = Math.max(0, q.read) * (1 + q.headroom);
  const needWrite = Math.max(0, q.write) * (1 + q.headroom);
  const needCap = targetBytes(q.capacity, q.capUnit);
  const prots = protectionsFor(q.dc, q.family, q.scheme);
  const out: ThroughputOption[] = [];

  for (const model of modelsFor(q)) {
    // Every DC holds the same nodes, and multi-node chassis ship whole.
    const step = (q.dc * model.nodesPerChassis) / gcd(q.dc, model.nodesPerChassis);
    const sizes = q.driveSize ? model.sizeOptions.filter((s) => s === q.driveSize) : model.sizeOptions;
    const layouts = model.driveCounts
      .flatMap((drives) => sizes.map((driveSize) => ({ drives, driveSize })))
      .sort((a, b) => a.drives * a.driveSize - b.drives * b.driveSize);
    for (const p of prots) {
      // A bigger node is only worth listing when it saves nodes.
      let fewestSoFar = Infinity;
      for (const { drives, driveSize } of layouts) {
        const one = estimatePerformance(1, drives, p.input, mode, model.media, q.transport);
        if (!one || one.read <= 0 || one.write <= 0) continue;
        const base: CalculatorInput = { nodes: step, drivesPerNode: drives, driveSize, driveSizeUnit: "TB", ...p.input };
        const usablePerNode = calculate(base).netUsableBytes / step;
        if (usablePerNode <= 0) continue;

        const wants: [Limit, number][] = [
          ["read", needRead / one.read],
          ["write", needWrite / one.write],
          ["capacity", needCap / usablePerNode],
          ["minimum", Math.max(POLICY_MIN_NODES[p.input.policyType], q.dc * (p.perDc + SPARE_NODES_PER_DC))],
        ];
        const [limit, want] = wants.reduce((a, b) => (b[1] > a[1] + 1e-9 ? b : a));
        let nodes = Math.ceil(Math.max(want - 1e-9, 1) / step) * step;
        let result = calculate({ ...base, nodes });
        if (needCap > 0 && result.netUsableBytes < needCap) {
          nodes += step;
          result = calculate({ ...base, nodes });
        }
        if (nodes > MAX_NODES || result.warnings.length > 0 || nodes >= fewestSoFar) continue;
        fewestSoFar = nodes;
        const input = { ...base, nodes };
        const perf = estimatePerformance(nodes, drives, p.input, mode, model.media, q.transport)!;
        out.push({
          key: `${model.id}-${drives}x${driveSize}-${policyShortName(input)}-${input.policyType}`,
          model,
          driveSize,
          input,
          result,
          scheme: policyShortName(input),
          tolerates: p.tolerates,
          siteLoss: p.siteLoss,
          overshoot: needCap > 0 ? result.netUsableBytes / needCap - 1 : 0,
          perf,
          limit,
        });
      }
    }
  }
  return out;
}

// ── picks ────────────────────────────────────────────────────────────────────

export type TpPickKey = "nodes" | "hdd" | "flash" | "resilient";

export const TP_PICK_LABELS: Record<TpPickKey, string> = {
  nodes: "Fewest nodes",
  hdd: "Best HDD",
  flash: "Best flash",
  resilient: "Most resilient",
};

export const TP_PICK_HINTS: Record<TpPickKey, string> = {
  nodes: "Smallest node count estimated to meet the throughput, so the least rack space, power and network ports.",
  hdd: "Fewest HDD nodes estimated to meet it. HDD gives far more capacity per node.",
  flash: "Fewest flash nodes estimated to meet it. Flash gives far more throughput per node.",
  resilient: "Tolerates the most failures within 1.5× the fewest nodes.",
};

/** The fewest-nodes option, the best of each media when both compete, and the most resilient; merged when one wins several. */
export function tpHighlights(options: ThroughputOption[], media: MediaChoice): { option: ThroughputOption; keys: TpPickKey[] }[] {
  if (options.length === 0) return [];
  const out: { option: ThroughputOption; keys: TpPickKey[] }[] = [];
  const add = (key: TpPickKey, o: ThroughputOption | undefined) => {
    if (!o) return;
    const existing = out.find((h) => h.option.key === o.key);
    if (existing) existing.keys.push(key);
    else out.push({ option: o, keys: [key] });
  };
  add("nodes", sortOptions(options, "nodes")[0]);
  if (media === "any") {
    const hdd = options.filter((o) => o.model.media === "hdd");
    const flash = options.filter((o) => o.model.media === "flash");
    if (hdd.length && flash.length) {
      add("hdd", sortOptions(hdd, "nodes")[0]);
      add("flash", sortOptions(flash, "nodes")[0]);
    }
  }
  if (out.length < 3) {
    const fewest = Math.min(...options.map((o) => o.input.nodes));
    const top = sortOptions(options.filter((o) => o.input.nodes <= fewest * 1.5), "resilient")[0];
    // An option already shown that is just as resilient takes the badge instead of a near-duplicate card.
    add("resilient", out.map((h) => h.option).find((o) => o.siteLoss === top.siteLoss && o.tolerates === top.tolerates) ?? top);
  }
  return out;
}

// ── URL state ────────────────────────────────────────────────────────────────

export function tpQueryToSearch(q: ThroughputQuery): string {
  const p = new URLSearchParams();
  if (q.read > 0) p.set("r", String(q.read));
  if (q.write > 0) p.set("w", String(q.write));
  if (q.capacity > 0) {
    p.set("cap", String(q.capacity));
    p.set("cu", q.capUnit);
  }
  if (q.headroom) p.set("hr", String(Math.round(q.headroom * 100)));
  if (q.dc !== 1) p.set("dc", String(q.dc));
  if (q.media !== "any") p.set("media", q.media);
  if (q.formFactor !== "any") p.set("ff", q.formFactor);
  if (q.driveSize) p.set("ds", String(q.driveSize));
  if (q.family !== "any") p.set("fam", q.family);
  if (q.transport === "rdma") p.set("tr", "rdma");
  return p.toString();
}

type Params = { [key: string]: string | string[] | undefined };

export function tpQueryFromParams(sp: Params): ThroughputQuery {
  const get = (k: string) => {
    const v = sp[k];
    return Array.isArray(v) ? v[0] : v;
  };
  const num = (k: string, max: number) => {
    const n = Number(get(k));
    return Number.isFinite(n) && n > 0 ? Math.min(n, max) : 0;
  };
  const pick = <T extends string | number>(value: T | undefined, allowed: readonly T[], fallback: T): T =>
    value !== undefined && allowed.includes(value) ? value : fallback;

  const media = pick(get("media") as MediaChoice, ["any", "hdd", "flash"], "any");
  const ff = pick(get("ff") as FormFactor, ["1u", "2u", "4u"], "any" as FormFactor | "any");
  const formFactor = ff !== "any" && tpChassisChoices(media).includes(ff) ? ff : "any";
  const ds = num("ds", 1000);
  const dc = pick(num("dc", 4) as DcCount, [1, 2, 3, 4], 1);
  const fam = pick(get("fam") as PolicyFamily, ["any", "rf", "ec"], "any");
  const hr = num("hr", 100) / 100;
  return {
    read: num("r", 100_000),
    write: num("w", 100_000),
    capacity: num("cap", 1e6),
    capUnit: pick(get("cu") as TargetUnit, TARGET_UNITS, "PB"),
    headroom: (HEADROOM_CHOICES as readonly number[]).includes(hr) ? hr : 0,
    dc,
    media,
    formFactor,
    driveSize: tpDriveSizeChoices(media, formFactor).includes(ds) ? ds : 0,
    family: familiesFor(dc).includes(fam) ? fam : familiesFor(dc)[0],
    transport: get("tr") === "rdma" ? "rdma" : "tcp",
  };
}
