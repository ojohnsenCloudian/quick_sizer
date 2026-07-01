export type PolicyType =
  | "RF_1DC"
  | "RF_2DC"
  | "EC_1DC"
  | "EC_REPLICATED_2DC"
  | "EC_DISTRIBUTED_3DC";

export type DriveSizeUnit = "TB" | "TiB";

export const POLICY_LABELS: Record<PolicyType, string> = {
  RF_1DC: "Replication — 1 Data Center",
  RF_2DC: "Replication — 2 Data Centers",
  EC_1DC: "Erasure Coding — 1 Data Center",
  EC_REPLICATED_2DC: "EC Replicated — 2 Data Centers",
  EC_DISTRIBUTED_3DC: "EC Distributed — 3 Data Centers",
};

export const POLICY_DC_COUNT: Record<PolicyType, number> = {
  RF_1DC: 1,
  RF_2DC: 2,
  EC_1DC: 1,
  EC_REPLICATED_2DC: 2,
  EC_DISTRIBUTED_3DC: 3,
};

export const POLICY_LABELS_SHORT: Record<PolicyType, string> = {
  RF_1DC: "Replication",
  RF_2DC: "Replication",
  EC_1DC: "Erasure Coding",
  EC_REPLICATED_2DC: "EC Replicated",
  EC_DISTRIBUTED_3DC: "EC Distributed",
};

export const DC_POLICIES: Record<1 | 2 | 3, PolicyType[]> = {
  1: ["RF_1DC", "EC_1DC"],
  2: ["RF_2DC", "EC_REPLICATED_2DC"],
  3: ["EC_DISTRIBUTED_3DC"],
};

export const POLICY_MIN_NODES: Record<PolicyType, number> = {
  RF_1DC: 3,
  RF_2DC: 3,
  EC_1DC: 5,
  EC_REPLICATED_2DC: 10,
  EC_DISTRIBUTED_3DC: 6,
};

export function availablePolicies(dcCount: 1 | 2 | 3, nodes: number): PolicyType[] {
  return DC_POLICIES[dcCount].filter((p) => nodes >= POLICY_MIN_NODES[p]);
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

// For distributed EC across 3 DCs, Cloudian HyperStore requires:
//   - (k + m) divisible by 3 for even fragment distribution across DCs
//   - k < 2m (losing one DC's fragments stays below parity count m)
// Only 5+4 and 7+5 satisfy both constraints from the standard preset list.
export const EC_DISTRIBUTED_PRESETS: ECScheme[] = [
  { k: 5, m: 4, label: "5+4" },
  { k: 7, m: 5, label: "7+5" },
];

/**
 * Returns the EC presets that are both policy-appropriate and feasible for the
 * given node count. Used to populate the EC scheme dropdown live.
 *
 * EC_1DC:           k+m ≤ nodes (every fragment on a different node)
 * EC_REPLICATED_2DC: k+m ≤ floor(nodes/2) (full stripe in each of 2 DCs)
 * EC_DISTRIBUTED_3DC: only 5+4 and 7+5 (Cloudian spec); ceil((k+m)/3) ≤ floor(nodes/3)
 */
export function availableEcSchemes(policyType: PolicyType, nodes: number): ECScheme[] {
  switch (policyType) {
    case "EC_1DC":
      return EC_PRESETS.filter((s) => s.k + s.m <= nodes);

    case "EC_REPLICATED_2DC": {
      const nodesPerDc = Math.floor(nodes / 2);
      return EC_PRESETS.filter((s) => s.k + s.m <= nodesPerDc);
    }

    case "EC_DISTRIBUTED_3DC": {
      const nodesPerDc = Math.floor(nodes / 3);
      return EC_DISTRIBUTED_PRESETS.filter(
        (s) => Math.ceil((s.k + s.m) / 3) <= nodesPerDc
      );
    }

    default:
      return [];
  }
}

const BYTES_PER_TB = 1_000_000_000_000; // decimal, matches drive-vendor labeling
const BYTES_PER_TIB = 1024 ** 4; // binary

// Capacity lost to filesystem formatting/reserved blocks before any RF/EC math.
// Matches Cloudian's reference tool: 3.13% overhead.
export const FILESYSTEM_OVERHEAD_PCT = 0.0313;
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
  // EC_1DC, EC_REPLICATED_2DC, EC_DISTRIBUTED_3DC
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
      const total = c1 + c2;
      efficiency = total > 0 ? 1 / total : 0;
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
    case "EC_DISTRIBUTED_3DC": {
      const k = input.ecK ?? 5;
      const m = input.ecM ?? 4;
      const fragmentsPerDc = Math.ceil((k + m) / 3);
      minNodesPerDc = fragmentsPerDc;
      efficiency = k + m > 0 ? k / (k + m) : 0;
      if (k < EC_MIN_K || m < EC_MIN_M) {
        warnings.push(
          `${k}+${m} is below the minimum supported EC scheme (${EC_MIN_K}+${EC_MIN_M}).`
        );
      }
      if (fragmentsPerDc > m) {
        warnings.push(
          `With ${k}+${m} spread across 3 DCs, one DC can hold up to ${fragmentsPerDc} fragments, which exceeds the parity count (m=${m}). A single DC outage could make data unreadable.`
        );
      }
      break;
    }
  }

  if (!Number.isInteger(nodesPerDc)) {
    warnings.push(
      `${nodes} nodes does not divide evenly across ${dcCount} data centers; assuming an uneven split (≈${nodesPerDc.toFixed(1)} nodes/DC). Consider a node count divisible by ${dcCount}.`
    );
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
