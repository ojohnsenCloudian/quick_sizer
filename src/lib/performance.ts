// Estimated S3 throughput for HyperStore nodes. Client-safe: no server imports.
//
// HDD reference figures from tests, per node:
//   1U, 12 HDDs: 70 MB/s read and 35 MB/s write per drive  → 0.84 GB/s read, 0.42 GB/s write per node
//   4U, 45 HDDs: 2.0 GB/s read and 1.35 GB/s write per node → ≈44 MB/s read, 30 MB/s write per drive
// Between 12 and 45 drives the per-node rate is interpolated linearly (each extra drive adds ≈35 MB/s read and
// ≈28 MB/s write). Below 12 the 1U per-drive rate applies, above 45 the 4U per-drive rate, so throughput keeps
// rising with every drive.
//
// Flash reference figures from tests: three all-flash nodes on RF3 with 1 MiB objects reached 21.6 GB/s read and
// 5.7 GB/s write, i.e. 7.2 GB/s read and 1.9 GB/s write per node. The network, not the NVMe drives, set the
// limit, so flash is rated per node, whatever the drive count.
//
// Two scaling modes, chosen in /admin:
//   "as-is":  the figures are client-facing throughput, whatever the protection policy.
//   "policy": the figures are raw disk throughput. Writes are divided by the policy's write overhead
//             (copies for RF, (k+m)/k for EC, twice that for replicated EC). Reads are unchanged.

import type { CalculatorInput, DriveSizeUnit, PolicyType } from "@/lib/calculator";
import { HARDWARE_MODELS } from "@/lib/hardware";

export type PerfMode = "as-is" | "policy";
export const DEFAULT_PERF_MODE: PerfMode = "as-is";

export const PERF_REFERENCES = [
  { drives: 12, label: "1U, 12 HDDs", readMBps: 70, writeMBps: 35 },
  { drives: 45, label: "4U, 45 HDDs", readMBps: 2000 / 45, writeMBps: 1350 / 45 },
] as const;

const [LO, HI] = PERF_REFERENCES;

export const FLASH_REFERENCE = {
  label: "3 all-flash nodes on RF3, 1 MiB objects",
  nodes: 3,
  /** Cluster figures as measured, GB/s. */
  readGBps: 21.6,
  writeGBps: 5.7,
  /** Per node, GB/s. */
  readPerNode: 7.2,
  writePerNode: 1.9,
  /** The policy the writes were measured on: RF3 writes each byte three times. */
  measuredOverhead: 3,
} as const;

export type PerfMedia = "hdd" | "flash";

/** "measured": exactly a tested layout. "blended": between the two. "extrapolated": outside them. */
export type PerfBasis = "measured" | "blended" | "extrapolated";

export interface PerformanceEstimate {
  /** Cluster totals, GB/s (decimal). Write already divided by `writeOverhead`. */
  read: number;
  write: number;
  /** One node, GB/s, before any policy scaling. */
  readPerNode: number;
  writePerNode: number;
  /** One drive, MB/s. */
  readPerDrive: number;
  writePerDrive: number;
  /** Data written to disk for each byte the client writes; 1 in "as-is" mode. */
  writeOverhead: number;
  mode: PerfMode;
  basis: PerfBasis;
  media: PerfMedia;
  /** Nodes with different drive counts or media (e.g. after an expansion): per-node and per-drive figures are the first group's. */
  mixed?: boolean;
}

/** Per-drive MB/s for a node with this many HDDs (per-node rate ÷ drives). */
export function perDriveRates(drivesPerNode: number): { read: number; write: number; basis: PerfBasis } {
  const d = drivesPerNode;
  if (d === LO.drives) return { read: LO.readMBps, write: LO.writeMBps, basis: "measured" };
  if (d === HI.drives) return { read: HI.readMBps, write: HI.writeMBps, basis: "measured" };
  if (d < LO.drives) return { read: LO.readMBps, write: LO.writeMBps, basis: "extrapolated" };
  if (d > HI.drives) return { read: HI.readMBps, write: HI.writeMBps, basis: "extrapolated" };
  // Straight line between the two tested nodes' per-node rates.
  const t = (d - LO.drives) / (HI.drives - LO.drives);
  const node = (lo: number, hi: number) => lo * LO.drives + (hi * HI.drives - lo * LO.drives) * t;
  return { read: node(LO.readMBps, HI.readMBps) / d, write: node(LO.writeMBps, HI.writeMBps) / d, basis: "blended" };
}

type PolicyInput = Pick<CalculatorInput, "policyType" | "rfCopies" | "rfCopiesDc1" | "rfCopiesDc2" | "ecK" | "ecM">;

/** Bytes written to disk per client byte under a protection policy. */
export function writeOverhead(p: PolicyInput): number {
  const ec = (dk: number, dm: number) => {
    const k = p.ecK ?? dk;
    const m = p.ecM ?? dm;
    return k > 0 ? (k + m) / k : 1;
  };
  const byPolicy: Record<PolicyType, () => number> = {
    RF_1DC: () => p.rfCopies ?? 3,
    RF_2DC: () => (p.rfCopiesDc1 ?? 2) + (p.rfCopiesDc2 ?? 1),
    EC_1DC: () => ec(4, 2),
    EC_REPLICATED_2DC: () => 2 * ec(4, 2),
    EC_DISTRIBUTED_3DC: () => ec(5, 4),
    EC_DISTRIBUTED_4DC: () => ec(8, 4),
  };
  return Math.max(1, byPolicy[p.policyType]?.() ?? 1);
}

export function estimatePerformance(
  nodes: number,
  drivesPerNode: number,
  policy: PolicyInput | null,
  mode: PerfMode,
  media: PerfMedia = "hdd"
): PerformanceEstimate | null {
  if (!(nodes > 0) || !(drivesPerNode > 0)) return null;
  const overhead = mode === "policy" && policy ? writeOverhead(policy) : 1;
  if (media === "flash") {
    const F = FLASH_REFERENCE;
    // In policy mode the measured RF3 writes are turned back into disk writes, then divided by this policy's overhead.
    const writePerNode = mode === "policy" ? F.writePerNode * F.measuredOverhead : F.writePerNode;
    return {
      read: F.readPerNode * nodes,
      write: (writePerNode * nodes) / overhead,
      readPerNode: F.readPerNode,
      writePerNode,
      readPerDrive: (F.readPerNode * 1000) / drivesPerNode,
      writePerDrive: (writePerNode * 1000) / drivesPerNode,
      writeOverhead: overhead,
      mode,
      basis: "measured",
      media,
    };
  }
  const r = perDriveRates(drivesPerNode);
  const readPerNode = (r.read * drivesPerNode) / 1000;
  const writePerNode = (r.write * drivesPerNode) / 1000;
  return {
    read: readPerNode * nodes,
    write: (writePerNode * nodes) / overhead,
    readPerNode,
    writePerNode,
    readPerDrive: r.read,
    writePerDrive: r.write,
    writeOverhead: overhead,
    mode,
    basis: r.basis,
    media,
  };
}

/** Two groups of nodes in one cluster (e.g. existing plus added): rates add, the weaker basis wins. */
export function combinePerformance(a: PerformanceEstimate, b: PerformanceEstimate | null): PerformanceEstimate {
  if (!b) return a;
  const rank: PerfBasis[] = ["measured", "blended", "extrapolated"];
  return {
    ...a,
    read: a.read + b.read,
    write: a.write + b.write,
    basis: rank[Math.max(rank.indexOf(a.basis), rank.indexOf(b.basis))],
    mixed: a.mixed || b.mixed || a.media !== b.media || a.readPerDrive !== b.readPerDrive,
  };
}

export function formatGBps(v: number): string {
  const d = v >= 100 ? 0 : v >= 10 ? 1 : 2;
  return `${v.toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d })} GB/s`;
}

/** One sentence on where the figure comes from, for tooltips, notes and MCP. */
export function perfBasisNote(e: PerformanceEstimate): string {
  if (e.media === "flash" && !e.mixed) {
    const F = FLASH_REFERENCE;
    const scaling =
      e.mode === "policy"
        ? ` Writes scaled from RF3 to this policy's ×${e.writeOverhead.toLocaleString("en-US", { maximumFractionDigits: 2 })} write overhead.`
        : " Client throughput as measured on RF3, whatever the protection policy.";
    return (
      `Flash estimate from tests: ${F.nodes} all-flash nodes on RF3 reached ${F.readGBps} GB/s read and ${F.writeGBps} GB/s write ` +
      `with 1 MiB objects, about ${F.readPerNode} and ${F.writePerNode} GB/s per node. Network-bound, so the drive count doesn't change it; ` +
      `assumes similar networking (about 60 Gbit/s per node), well above the base 2× 10 GbE.${scaling}`
    );
  }
  const src =
    e.basis === "measured"
      ? e.mixed
        ? "Every layout in it was tested."
        : "Measured on this layout."
      : e.basis === "blended"
        ? "Interpolated between the tested 1U 12-drive and 4U 45-drive nodes."
        : "Outside the tested 12 to 45 drives per node; nearest tested rate used.";
  const scaling =
    e.mode === "policy"
      ? ` Writes divided by the policy's ×${e.writeOverhead.toLocaleString("en-US", { maximumFractionDigits: 2 })} write overhead.`
      : " Client throughput as measured, whatever the protection policy.";
  if (e.mixed) return `Each group of nodes rated by its own media and drive count (HDD from the 1U and 4U tests, flash from the all-flash tests). ${src}${scaling}`;
  return `HDD estimate, ${e.readPerDrive.toFixed(0)} MB/s read and ${e.writePerDrive.toFixed(0)} MB/s write per drive. ${src}${scaling}`;
}

/** Short label for where an estimate comes from; tone picks the pill colour. */
export function perfBasisLabel(e: PerformanceEstimate): { text: string; tone: "good" | "neutral" | "warn" } {
  if (e.media === "flash" && !e.mixed) return { text: "Tested flash, RF3", tone: "good" };
  if (e.basis === "measured") return { text: e.mixed ? "Tested layouts" : "Tested layout", tone: "good" };
  if (e.basis === "blended") return { text: "Between tested layouts", tone: "neutral" };
  return { text: "Outside the tested 12–45 drives", tone: "warn" };
}

export const BASIS_TONE_CLASS = {
  good: "border-brand/50 bg-brand/[0.14] text-[oklch(0.38_0.1_124)]",
  neutral: "border-border bg-muted text-foreground",
  warn: "border-amber-500/40 bg-amber-500/[0.1] text-amber-800",
} as const;

/** "+2.0 GB/s read, +1.35 GB/s write" for MCP and notes. */
export function expansionThroughputNote(before: ThroughputResult, after: ThroughputResult): string | undefined {
  if (!before || !after) return undefined;
  const dw = after.write - before.write;
  return `+${formatGBps(Math.max(0, after.read - before.read))} read, ${dw >= 0 ? "+" : "−"}${formatGBps(Math.abs(dw))} write (estimate)`;
}

// ── media ───────────────────────────────────────────────────────────────────
// The sizer and Expand don't know a node's media, so a drive size that only flash nodes are sold in
// (7.68, 7.86, 15.36, 30.72 TB) is taken to mean flash.

const FLASH_SIZES_TB = new Set(HARDWARE_MODELS.filter((m) => m.media === "flash").flatMap((m) => m.sizeOptions));
const HDD_SIZES_TB = new Set(HARDWARE_MODELS.filter((m) => m.media === "hdd").flatMap((m) => m.sizeOptions));

export function isFlashDriveSize(driveSize: number, unit: DriveSizeUnit = "TB"): boolean {
  return unit === "TB" && FLASH_SIZES_TB.has(driveSize) && !HDD_SIZES_TB.has(driveSize);
}

export function mediaForDriveSize(driveSize: number, unit: DriveSizeUnit = "TB"): PerfMedia {
  return isFlashDriveSize(driveSize, unit) ? "flash" : "hdd";
}

export type ThroughputResult = PerformanceEstimate | null;

export function estimateForLayout(
  layout: { nodes: number; drivesPerNode: number; driveSize: number; driveSizeUnit?: DriveSizeUnit },
  policy: PolicyInput | null,
  mode: PerfMode
): ThroughputResult {
  return estimatePerformance(layout.nodes, layout.drivesPerNode, policy, mode, mediaForDriveSize(layout.driveSize, layout.driveSizeUnit));
}
