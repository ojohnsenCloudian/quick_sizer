export type PolicyType =
  | "RF_1DC"
  | "RF_2DC"
  | "EC_1DC"
  | "EC_REPLICATED_2DC"
  | "EC_DISTRIBUTED_3DC"
  | "EC_DISTRIBUTED_4DC";

/** Number of data centers a cluster spans. */
export type DcCount = 1 | 2 | 3 | 4;
export const DC_COUNTS: DcCount[] = [1, 2, 3, 4];

export type DriveSizeUnit = "TB" | "TiB";

export const POLICY_LABELS: Record<PolicyType, string> = {
  RF_1DC: "Replication — 1 Data Center",
  RF_2DC: "Replication — 2 Data Centers",
  EC_1DC: "Erasure Coding — 1 Data Center",
  EC_REPLICATED_2DC: "EC Replicated — 2 Data Centers",
  EC_DISTRIBUTED_3DC: "EC Distributed — 3 Data Centers",
  EC_DISTRIBUTED_4DC: "EC Distributed — 4 Data Centers",
};

export const POLICY_DC_COUNT: Record<PolicyType, number> = {
  RF_1DC: 1,
  RF_2DC: 2,
  EC_1DC: 1,
  EC_REPLICATED_2DC: 2,
  EC_DISTRIBUTED_3DC: 3,
  EC_DISTRIBUTED_4DC: 4,
};

export const POLICY_LABELS_SHORT: Record<PolicyType, string> = {
  RF_1DC: "Replication",
  RF_2DC: "Replication",
  EC_1DC: "Erasure Coding",
  EC_REPLICATED_2DC: "EC Replicated",
  EC_DISTRIBUTED_3DC: "EC Distributed",
  EC_DISTRIBUTED_4DC: "EC Distributed",
};

export const DC_POLICIES: Record<DcCount, PolicyType[]> = {
  1: ["RF_1DC", "EC_1DC"],
  2: ["RF_2DC", "EC_REPLICATED_2DC"],
  3: ["EC_DISTRIBUTED_3DC"],
  4: ["EC_DISTRIBUTED_4DC"],
};

export const POLICY_MIN_NODES: Record<PolicyType, number> = {
  RF_1DC: 3,
  RF_2DC: 3,
  EC_1DC: 5,
  EC_REPLICATED_2DC: 10,
  EC_DISTRIBUTED_3DC: 6, // 2 per DC, the smallest layout a custom scheme (e.g. 3+3) can use
  EC_DISTRIBUTED_4DC: 8, // 2 per DC, e.g. a custom 5+3 or 4+4
};

/** Distributed EC spreads one stripe across every DC; true for the 3- and 4-DC policies. */
export function isDistributedEc(policy: PolicyType): boolean {
  return policy === "EC_DISTRIBUTED_3DC" || policy === "EC_DISTRIBUTED_4DC";
}

// Every data center must hold the same number of nodes.
export function splitsEvenly(nodes: number, dcCount: number): boolean {
  return dcCount <= 1 || nodes % dcCount === 0;
}

/**
 * Nearest valid node counts for a multi-DC topology when `nodes` doesn't split
 * evenly: the multiple of dcCount just below (if any policy still fits there)
 * and just above. Empty when the count is already valid.
 */
export function evenNodeOptions(nodes: number, dcCount: DcCount): number[] {
  if (nodes <= 0 || splitsEvenly(nodes, dcCount)) return [];
  const minForDc = Math.min(...DC_POLICIES[dcCount].map((p) => POLICY_MIN_NODES[p]));
  const down = Math.floor(nodes / dcCount) * dcCount;
  const up = Math.max(Math.ceil(nodes / dcCount), Math.ceil(minForDc / dcCount)) * dcCount;
  return down >= minForDc && down !== up ? [down, up] : [up];
}

export function unevenSplitMessage(nodes: number, dcCount: DcCount): string {
  const opts = evenNodeOptions(nodes, dcCount).map((n) => `${n} (${n / dcCount} per DC)`);
  return `${nodes} nodes can't be split evenly across ${dcCount} data centers; every DC needs the same number of nodes. Use ${opts.join(" or ")} nodes instead.`;
}

export function availablePolicies(dcCount: DcCount, nodes: number): PolicyType[] {
  if (!splitsEvenly(nodes, dcCount)) return [];
  return DC_POLICIES[dcCount].filter((p) => nodes >= POLICY_MIN_NODES[p]);
}

/**
 * Two-site replication with the same nodes in each DC: each site holds half the raw space,
 * and the site storing more copies fills first. Usable = raw / (2 × the larger copy count).
 * 2+1 → 25%, 1+1 → 50%, 2+2 → 25%.
 */
export function rf2dcEfficiency(c1: number, c2: number): number {
  const hi = Math.max(c1, c2);
  return hi > 0 ? 1 / (2 * hi) : 0;
}

export function isEcPolicy(policy: PolicyType): boolean {
  return policy !== "RF_1DC" && policy !== "RF_2DC";
}

// Compact policy label, e.g. "Erasure Coding 6+2", "RF3", "RF 2+1".
export function policyShortName(input: CalculatorInput): string {
  if (isEcPolicy(input.policyType)) {
    return `${POLICY_LABELS_SHORT[input.policyType]} ${input.ecK}+${input.ecM}`;
  }
  if (input.policyType === "RF_1DC") return `RF${input.rfCopies ?? 3}`;
  return `RF ${input.rfCopiesDc1 ?? 2}+${input.rfCopiesDc2 ?? 1}`;
}

export interface ECScheme {
  k: number;
  m: number;
  label: string;
}

// Cloudian HyperStore supports a minimum EC scheme of 3+2 (k>=3, m>=2). "Custom"
// in the UI lets the user enter any k/m above that floor.
export const EC_MIN_K = 3;
export const EC_MIN_M = 2;

// All presets usable for single-site EC (EC_1DC) and EC Replicated (EC_REPLICATED_2DC).
export const EC_PRESETS: ECScheme[] = [
  { k: 3, m: 2, label: "3+2" },
  { k: 4, m: 2, label: "4+2" },
  { k: 5, m: 2, label: "5+2" },
  { k: 5, m: 4, label: "5+4" },
  { k: 6, m: 2, label: "6+2" },
  { k: 6, m: 3, label: "6+3" },
  { k: 7, m: 5, label: "7+5" },
  { k: 8, m: 2, label: "8+2" },
  { k: 8, m: 4, label: "8+4" },
  { k: 9, m: 3, label: "9+3" },
  { k: 10, m: 2, label: "10+2" },
  { k: 10, m: 4, label: "10+4" },
  { k: 12, m: 4, label: "12+4" },
];

// For distributed EC across N DCs (N = 3 or 4), Cloudian HyperStore requires:
//   - (k + m) divisible by N for even fragment distribution across DCs
//   - one DC's share (k+m)/N stays below the parity count m, so a full DC outage
//     still leaves at least one more failure of headroom (3 DCs: k < 2m; 4 DCs: k < 3m)
// From the standard preset list that leaves 5+4 and 7+5 for 3 DCs, 8+4 and 7+5 for 4 DCs.
export const EC_DISTRIBUTED_PRESETS: ECScheme[] = [
  { k: 5, m: 4, label: "5+4" },
  { k: 7, m: 5, label: "7+5" },
];

export const EC_DISTRIBUTED_4DC_PRESETS: ECScheme[] = [
  { k: 8, m: 4, label: "8+4" },
  { k: 7, m: 5, label: "7+5" },
];

/** Preset schemes valid for a distributed EC policy (empty for other policies). */
export function distributedPresets(policy: PolicyType): ECScheme[] {
  if (policy === "EC_DISTRIBUTED_3DC") return EC_DISTRIBUTED_PRESETS;
  if (policy === "EC_DISTRIBUTED_4DC") return EC_DISTRIBUTED_4DC_PRESETS;
  return [];
}

/**
 * Returns the EC presets that are both policy-appropriate and feasible for the
 * given node count. Used to populate the EC scheme dropdown live.
 *
 * EC_1DC:           k+m ≤ nodes (every fragment on a different node)
 * EC_REPLICATED_2DC: k+m ≤ floor(nodes/2) (full stripe in each of 2 DCs)
 * EC_DISTRIBUTED_3DC: only 5+4 and 7+5 (Cloudian spec); ceil((k+m)/3) ≤ floor(nodes/3)
 * EC_DISTRIBUTED_4DC: only 8+4 and 7+5; ceil((k+m)/4) ≤ floor(nodes/4)
 */
export function availableEcSchemes(policyType: PolicyType, nodes: number): ECScheme[] {
  switch (policyType) {
    case "EC_1DC":
      return EC_PRESETS.filter((s) => s.k + s.m <= nodes);

    case "EC_REPLICATED_2DC": {
      const nodesPerDc = Math.floor(nodes / 2);
      return EC_PRESETS.filter((s) => s.k + s.m <= nodesPerDc);
    }

    case "EC_DISTRIBUTED_3DC":
    case "EC_DISTRIBUTED_4DC": {
      const dcs = POLICY_DC_COUNT[policyType];
      const nodesPerDc = Math.floor(nodes / dcs);
      return distributedPresets(policyType).filter(
        (s) => Math.ceil((s.k + s.m) / dcs) <= nodesPerDc
      );
    }

    default:
      return [];
  }
}

const BYTES_PER_TB = 1_000_000_000_000; // decimal, matches drive-vendor labeling
const BYTES_PER_TIB = 1024 ** 4; // binary

// Capacity lost to filesystem formatting/reserved blocks before any RF/EC math.
export const FILESYSTEM_OVERHEAD_PCT = 0;
// HyperStore stops accepting writes once a disk crosses this fill threshold;
// only capacity up to this line is actually writable.
export const STOPWRITE_THRESHOLD_PCT = 0.9;

export interface CalculatorInput {
  nodes: number;
  drivesPerNode: number;
  driveSize: number;
  driveSizeUnit: DriveSizeUnit;
  policyType: PolicyType;
  // RF_1DC
  rfCopies?: number;
  // RF_2DC
  rfCopiesDc1?: number;
  rfCopiesDc2?: number;
  // EC_1DC, EC_REPLICATED_2DC, EC_DISTRIBUTED_3DC, EC_DISTRIBUTED_4DC
  ecK?: number;
  ecM?: number;
}

export interface CalculationResult {
  dcCount: number;
  nodesPerDc: number;
  nodesPerDcFloor: number;
  minNodesPerDc: number;
  efficiency: number; // 0..1, RF/EC fraction of (post-filesystem) capacity that is usable
  rawBytes: number;
  fsAdjustedBytes: number; // raw, after filesystem overhead
  policyUsableBytes: number; // fsAdjustedBytes after RF/EC efficiency, before stopwrite cap
  netUsableBytes: number; // policyUsableBytes after the 90% stopwrite threshold — actual writable capacity
  warnings: string[];
  unit: DriveSizeUnit;
}

function bytesPerUnit(unit: DriveSizeUnit): number {
  return unit === "TB" ? BYTES_PER_TB : BYTES_PER_TIB;
}

export function calculate(input: CalculatorInput): CalculationResult {
  const { nodes, drivesPerNode, driveSize, driveSizeUnit, policyType } = input;
  const dcCount = POLICY_DC_COUNT[policyType];
  const nodesPerDc = nodes / dcCount;
  const nodesPerDcFloor = Math.floor(nodesPerDc);
  const rawBytes = nodes * drivesPerNode * driveSize * bytesPerUnit(driveSizeUnit);

  const warnings: string[] = [];
  let efficiency = 0;
  let minNodesPerDc = 0;

  switch (policyType) {
    case "RF_1DC": {
      const n = input.rfCopies ?? 3;
      minNodesPerDc = n;
      efficiency = n > 0 ? 1 / n : 0;
      break;
    }
    case "RF_2DC": {
      const c1 = input.rfCopiesDc1 ?? 2;
      const c2 = input.rfCopiesDc2 ?? 1;
      minNodesPerDc = Math.max(c1, c2);
      efficiency = rf2dcEfficiency(c1, c2);
      if (c1 > 0 && c2 > 0 && c1 !== c2) {
        const [heavy, light] = c1 > c2 ? [1, 2] : [2, 1];
        const [hi, lo] = [Math.max(c1, c2), Math.min(c1, c2)];
        const unusedPct = Math.round((1 - lo / hi) * 100);
        warnings.push(
          `With a ${c1}+${c2} split and the same nodes in both data centers, DC${heavy} (${hi} copies) fills first. ` +
            `DC${light} only ever uses ${100 - unusedPct}% of its space, so ${unusedPct}% of its raw capacity stays unused. ` +
            `A balanced split (e.g. ${lo}+${lo} or ${hi}+${hi}) uses both sites fully.`
        );
      }
      break;
    }
    case "EC_1DC": {
      const k = input.ecK ?? 4;
      const m = input.ecM ?? 2;
      minNodesPerDc = k + m;
      efficiency = k + m > 0 ? k / (k + m) : 0;
      if (k < EC_MIN_K || m < EC_MIN_M) {
        warnings.push(
          `${k}+${m} is below the minimum supported EC scheme (${EC_MIN_K}+${EC_MIN_M}).`
        );
      }
      break;
    }
    case "EC_REPLICATED_2DC": {
      const k = input.ecK ?? 4;
      const m = input.ecM ?? 2;
      // a full k+m stripe is independently stored in each DC
      minNodesPerDc = k + m;
      efficiency = k + m > 0 ? k / (2 * (k + m)) : 0;
      if (k < EC_MIN_K || m < EC_MIN_M) {
        warnings.push(
          `${k}+${m} is below the minimum supported EC scheme (${EC_MIN_K}+${EC_MIN_M}).`
        );
      }
      break;
    }
    case "EC_DISTRIBUTED_3DC":
    case "EC_DISTRIBUTED_4DC": {
      const [dk, dm] = policyType === "EC_DISTRIBUTED_4DC" ? [8, 4] : [5, 4];
      const k = input.ecK ?? dk;
      const m = input.ecM ?? dm;
      const fragmentsPerDc = Math.ceil((k + m) / dcCount);
      minNodesPerDc = fragmentsPerDc;
      // Every DC has the same raw space, so the DC holding the most fragments fills first.
      // When k+m divides evenly this is simply k/(k+m).
      efficiency = k + m > 0 ? k / (dcCount * fragmentsPerDc) : 0;
      if ((k + m) % dcCount !== 0) {
        warnings.push(
          `${k}+${m} = ${k + m} fragments don't divide evenly across ${dcCount} DCs. The DCs holding ${fragmentsPerDc} fragments fill first, ` +
            `so usable capacity is ${Math.round((k / (dcCount * fragmentsPerDc)) * 100)}% rather than ${Math.round((k / (k + m)) * 100)}%. ` +
            `Pick a scheme where k+m is a multiple of ${dcCount}.`
        );
      }
      if (k < EC_MIN_K || m < EC_MIN_M) {
        warnings.push(
          `${k}+${m} is below the minimum supported EC scheme (${EC_MIN_K}+${EC_MIN_M}).`
        );
      }
      if (fragmentsPerDc > m) {
        warnings.push(
          `With ${k}+${m} spread across ${dcCount} DCs, one DC can hold up to ${fragmentsPerDc} fragments, which exceeds the parity count (m=${m}). A single DC outage could make data unreadable.`
        );
      }
      break;
    }
  }

  if (!splitsEvenly(nodes, dcCount)) {
    warnings.push(`Invalid topology: ${unevenSplitMessage(nodes, dcCount as DcCount)}`);
  }

  if (nodesPerDcFloor < minNodesPerDc) {
    warnings.push(
      `This scheme needs at least ${minNodesPerDc} nodes per data center, but only ${nodesPerDcFloor} are available per DC with the current node count.`
    );
  }

  const fsAdjustedBytes = rawBytes * (1 - FILESYSTEM_OVERHEAD_PCT);
  const policyUsableBytes = fsAdjustedBytes * efficiency;
  const netUsableBytes = policyUsableBytes * STOPWRITE_THRESHOLD_PCT;

  return {
    dcCount,
    nodesPerDc,
    nodesPerDcFloor,
    minNodesPerDc,
    efficiency,
    rawBytes,
    fsAdjustedBytes,
    policyUsableBytes,
    netUsableBytes,
    warnings,
    unit: driveSizeUnit,
  };
}

const TIB_FORMAT = new Intl.NumberFormat("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/**
 * Licensable capacity: HyperStore licenses are sold in TiB, so this always reads in TiB
 * (never scaled up to PiB), e.g. "1,862.65 TiB". Use it next to any net usable figure.
 */
export function formatLicenseTiB(bytes: number): string {
  return `${TIB_FORMAT.format(bytes / BYTES_PER_TIB)} TiB`;
}

export function formatBytes(bytes: number, unit: DriveSizeUnit): string {
  if (unit === "TB") {
    if (bytes >= 1_000_000_000_000_000) {
      return `${(bytes / 1_000_000_000_000_000).toFixed(2)} PB`;
    }
    return `${(bytes / BYTES_PER_TB).toFixed(2)} TB`;
  }
  if (bytes >= 1024 ** 5) {
    return `${(bytes / 1024 ** 5).toFixed(2)} PiB`;
  }
  return `${(bytes / BYTES_PER_TIB).toFixed(2)} TiB`;
}
