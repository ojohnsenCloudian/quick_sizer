import { combinePerformance, estimatePerformance, isFlashDriveSize, type PerfMode, type ThroughputResult } from "@/lib/performance";
import {
  availableEcSchemes,
  availablePolicies,
  calculate,
  evenNodeOptions,
  isEcPolicy,
  splitsEvenly,
  POLICY_DC_COUNT,
  POLICY_LABELS_SHORT,
  POLICY_MIN_NODES,
  STOPWRITE_THRESHOLD_PCT,
  isDistributedEc,
  type CalculationResult,
  type DcCount,
  type DriveSizeUnit,
  type ECScheme,
  type PolicyType,
} from "@/lib/calculator";

export type Dc = DcCount;

/** Everything needed to describe an expansion plan; also what a shared link encodes. */
export interface ExpansionPlan {
  cNodes: number;
  cDrives: number;
  cSize: number;
  unit: DriveSizeUnit;
  dc: Dc;
  policy: PolicyType;
  ecK: number;
  ecM: number;
  rfCopies: number;
  rfDc1: number;
  rfDc2: number;
  aNodes: number;
  aDrives: number;
  aSize: number;
  changeScheme: boolean;
  nEcK: number | null;
  nEcM: number | null;
}

export const EMPTY_PLAN: ExpansionPlan = {
  cNodes: 0,
  cDrives: 0,
  cSize: 0,
  unit: "TB",
  dc: 1,
  policy: "EC_1DC",
  ecK: 4,
  ecM: 2,
  rfCopies: 3,
  rfDc1: 2,
  rfDc2: 1,
  aNodes: 0,
  aDrives: 0,
  aSize: 0,
  changeScheme: false,
  nEcK: null,
  nEcM: null,
};

export interface ExpansionNote {
  tone: "warn" | "info";
  text: string;
}

const efficiencyOf = (s: ECScheme) => s.k / (s.k + s.m);

function bytesPerUnit(unit: DriveSizeUnit) {
  return unit === "TB" ? 1e12 : 1024 ** 4;
}

export function policyName(plan: ExpansionPlan, k = plan.ecK, m = plan.ecM): string {
  if (isEcPolicy(plan.policy)) return `${POLICY_LABELS_SHORT[plan.policy]} ${k}+${m}`;
  return plan.policy === "RF_1DC" ? `RF${plan.rfCopies}` : `RF ${plan.rfDc1}+${plan.rfDc2}`;
}

/** Node counts to add so every DC ends up with the same number of nodes (empty when already valid). */
export function evenAddOptions(plan: ExpansionPlan): number[] {
  const total = plan.cNodes + plan.aNodes;
  if (plan.aNodes <= 0 || splitsEvenly(total, plan.dc)) return [];
  const rem = total % plan.dc;
  const down = plan.aNodes - rem;
  const up = plan.aNodes + (plan.dc - rem);
  return down > 0 ? [down, up] : [up];
}

/**
 * Before/after capacity for adding nodes to an existing cluster. The after-state assumes the
 * whole cluster runs one policy (the new EC scheme when `changeScheme` is on); raw capacity is
 * the real sum of old and new hardware, so mixed node sizes are handled.
 */
export function computeExpansion(plan: ExpansionPlan) {
  const isEc = isEcPolicy(plan.policy);
  const available = availablePolicies(plan.dc, plan.cNodes);
  const currentSplitOk = splitsEvenly(plan.cNodes, plan.dc);
  const curOk =
    plan.cNodes > 0 &&
    plan.cDrives > 0 &&
    plan.cSize > 0 &&
    available.includes(plan.policy) &&
    (!isEc || (plan.ecK >= 3 && plan.ecM >= 2));
  const addOk = plan.aNodes > 0 && plan.aDrives > 0 && plan.aSize > 0;
  const totalNodes = plan.cNodes + plan.aNodes;
  const totalSplitOk = splitsEvenly(totalNodes, plan.dc);

  const bpu = bytesPerUnit(plan.unit);
  const rawCur = plan.cNodes * plan.cDrives * plan.cSize * bpu;
  const rawAdd = plan.aNodes * plan.aDrives * plan.aSize * bpu;
  const base = {
    driveSizeUnit: plan.unit,
    policyType: plan.policy,
    rfCopies: plan.rfCopies,
    rfCopiesDc1: plan.rfDc1,
    rfCopiesDc2: plan.rfDc2,
  };

  const before: CalculationResult | null = curOk
    ? calculate({ ...base, nodes: plan.cNodes, drivesPerNode: plan.cDrives, driveSize: plan.cSize, ecK: plan.ecK, ecM: plan.ecM })
    : null;

  // Wider schemes the bigger cluster allows, and the best one that still leaves a spare node.
  const newSchemes = isEc ? availableEcSchemes(plan.policy, totalNodes) : [];
  const fitLimit =
    plan.policy === "EC_1DC" ? totalNodes : plan.policy === "EC_REPLICATED_2DC" ? Math.floor(totalNodes / 2) : Math.floor(totalNodes / plan.dc);
  const currentEff = plan.ecK / (plan.ecK + plan.ecM);
  const suggested =
    isDistributedEc(plan.policy)
      ? newSchemes.find((s) => efficiencyOf(s) > currentEff)
      : [...newSchemes]
          .filter((s) => s.k + s.m <= fitLimit - 1 && efficiencyOf(s) > currentEff)
          .sort((a, b) => efficiencyOf(b) - efficiencyOf(a))[0];

  const useNew = isEc && plan.changeScheme && !!plan.nEcK && !!plan.nEcM;
  const nK = useNew ? plan.nEcK! : plan.ecK;
  const nM = useNew ? plan.nEcM! : plan.ecM;

  // Efficiency and warnings come from the engine on the total node count; raw is the real sum.
  const afterEng =
    before && addOk && totalSplitOk
      ? calculate({ ...base, nodes: totalNodes, drivesPerNode: 1, driveSize: 1, ecK: nK, ecM: nM })
      : null;
  const after = afterEng
    ? (() => {
        const raw = rawCur + rawAdd;
        const policy = raw * afterEng.efficiency;
        return { raw, policy, net: policy * STOPWRITE_THRESHOLD_PCT, eff: afterEng.efficiency, warnings: afterEng.warnings };
      })()
    : null;

  // Where the writable capacity comes from: old hardware and new hardware at today's efficiency,
  // plus whatever a scheme change adds (or costs) on top.
  const existingNet = after && before ? rawCur * before.efficiency * STOPWRITE_THRESHOLD_PCT : 0;
  const addedNet = after && before ? rawAdd * before.efficiency * STOPWRITE_THRESHOLD_PCT : 0;
  const schemeGain = after ? after.net - existingNet - addedNet : 0;
  const gain = after && before ? after.net - before.netUsableBytes : 0;

  const notes: ExpansionNote[] = [];
  if (after) {
    after.warnings.forEach((text) => notes.push({ tone: "warn", text }));
    const perCur = plan.cDrives * plan.cSize;
    const perAdd = plan.aDrives * plan.aSize;
    if (perAdd < perCur * 0.8) {
      notes.push({
        tone: "warn",
        text: `New nodes hold ${Math.round((1 - perAdd / perCur) * 100)}% less than existing ones. HyperStore places data by node capacity, so smaller nodes fill proportionally; keep an eye on per-node headroom when the cluster nears the stop-write line.`,
      });
    }
    if (perAdd > perCur * 1.5) {
      notes.push({
        tone: "info",
        text: "New nodes are much larger than existing ones. The cluster rebalances to use them, but existing nodes may reach their stop-write threshold first; plan a rebalance window after adding.",
      });
    }
    if (!useNew && suggested && isEc) {
      notes.push({
        tone: "info",
        text: `With ${totalNodes} nodes you could move to ${suggested.label} (${Math.round(efficiencyOf(suggested) * 100)}% usable). Turn on "Change the EC scheme" to compare.`,
      });
    }
  }

  return {
    isEc,
    available,
    currentSplitOk,
    curOk,
    addOk,
    totalNodes,
    totalSplitOk,
    rawCur,
    rawAdd,
    before,
    after,
    newSchemes,
    suggested,
    useNew,
    nK,
    nM,
    existingNet,
    addedNet,
    schemeGain,
    gain,
    notes,
  };
}

/** Why the current cluster can't be evaluated yet, or null when it can. */
export function currentClusterIssue(plan: ExpansionPlan): string | null {
  if (!(plan.cNodes > 0 && plan.cDrives > 0 && plan.cSize > 0)) return null;
  if (!splitsEvenly(plan.cNodes, plan.dc)) {
    return `${plan.cNodes} nodes can't be split evenly across ${plan.dc} data centers. Use ${evenNodeOptions(plan.cNodes, plan.dc).join(" or ")} nodes.`;
  }
  const min = POLICY_MIN_NODES[plan.policy];
  if (plan.cNodes < min) return `${POLICY_LABELS_SHORT[plan.policy]} needs at least ${min} nodes.`;
  return null;
}

// ── shareable links ────────────────────────────────────────────────────────

const POLICIES: PolicyType[] = ["RF_1DC", "RF_2DC", "EC_1DC", "EC_REPLICATED_2DC", "EC_DISTRIBUTED_3DC", "EC_DISTRIBUTED_4DC"];

/** Encode a plan as readable query params, e.g. ?cn=9&cd=12&cs=16&p=EC_1DC&k=4&m=2&an=6… */
export function planToSearch(plan: ExpansionPlan): string {
  const q = new URLSearchParams();
  q.set("cn", String(plan.cNodes));
  q.set("cd", String(plan.cDrives));
  q.set("cs", String(plan.cSize));
  if (plan.unit !== "TB") q.set("u", plan.unit);
  q.set("dc", String(plan.dc));
  q.set("p", plan.policy);
  if (isEcPolicy(plan.policy)) {
    q.set("k", String(plan.ecK));
    q.set("m", String(plan.ecM));
  } else if (plan.policy === "RF_1DC") {
    q.set("rf", String(plan.rfCopies));
  } else {
    q.set("r1", String(plan.rfDc1));
    q.set("r2", String(plan.rfDc2));
  }
  q.set("an", String(plan.aNodes));
  q.set("ad", String(plan.aDrives));
  q.set("as", String(plan.aSize));
  if (plan.changeScheme && plan.nEcK && plan.nEcM) {
    q.set("nk", String(plan.nEcK));
    q.set("nm", String(plan.nEcM));
  }
  return q.toString();
}

type Params = { [key: string]: string | string[] | undefined };

/** Inverse of planToSearch; returns null when the params don't describe a plan. */
export function planFromParams(sp: Params): ExpansionPlan | null {
  const get = (k: string) => {
    const v = sp[k];
    return Array.isArray(v) ? v[0] : v;
  };
  const num = (k: string, max: number, fallback = 0) => {
    const n = Number(get(k));
    return Number.isFinite(n) && n > 0 && n <= max ? n : fallback;
  };
  const policy = get("p") as PolicyType | undefined;
  if (!policy || !POLICIES.includes(policy) || !get("cn")) return null;
  const nEcK = num("nk", 50) || null;
  const nEcM = num("nm", 50) || null;
  return {
    cNodes: Math.floor(num("cn", 10_000)),
    cDrives: Math.floor(num("cd", 500)),
    cSize: num("cs", 1_000),
    unit: get("u") === "TiB" ? "TiB" : "TB",
    dc: POLICY_DC_COUNT[policy] as Dc, // the policy decides the topology
    policy,
    ecK: Math.floor(num("k", 50, 4)),
    ecM: Math.floor(num("m", 50, 2)),
    rfCopies: Math.floor(num("rf", 10, 3)),
    rfDc1: Math.floor(num("r1", 10, 2)),
    rfDc2: Math.floor(num("r2", 10, 1)),
    aNodes: Math.floor(num("an", 10_000)),
    aDrives: Math.floor(num("ad", 500)),
    aSize: num("as", 1_000),
    changeScheme: !!(nEcK && nEcM),
    nEcK,
    nEcM,
  };
}

/** Estimated throughput today and after the expansion. Existing and new nodes are rated by their own drive counts. */
export function expansionPerformance(
  plan: ExpansionPlan,
  x: ReturnType<typeof computeExpansion>,
  mode: PerfMode
): { before: ThroughputResult; after: ThroughputResult } {
  // No flash figures yet: a flash group makes its total unknown.
  const curFlash = isFlashDriveSize(plan.cSize, plan.unit);
  const addFlash = plan.aNodes > 0 && isFlashDriveSize(plan.aSize, plan.unit);
  if (curFlash) return { before: x.before ? "flash" : null, after: x.after ? "flash" : null };
  const pol = { policyType: plan.policy, rfCopies: plan.rfCopies, rfCopiesDc1: plan.rfDc1, rfCopiesDc2: plan.rfDc2 };
  const before = x.before ? estimatePerformance(plan.cNodes, plan.cDrives, { ...pol, ecK: plan.ecK, ecM: plan.ecM }, mode) : null;
  const afterPol = { ...pol, ecK: x.nK, ecM: x.nM };
  const existing = x.after ? estimatePerformance(plan.cNodes, plan.cDrives, afterPol, mode) : null;
  const after = addFlash && x.after ? "flash" : existing ? combinePerformance(existing, estimatePerformance(plan.aNodes, plan.aDrives, afterPol, mode)) : null;
  return { before, after };
}
