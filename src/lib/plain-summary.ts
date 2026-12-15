// Results in plain sentences, for people who aren't storage specialists. Client-safe.

import { formatBytes, formatLicenseTiB, POLICY_DC_COUNT, type CalculationResult, type CalculatorInput, type DriveSizeUnit } from "@/lib/calculator";
import { formatGBps, type PerformanceEstimate, type ThroughputResult } from "@/lib/performance";

/** "a, b and c". */
export function andList(parts: string[]): string {
  return parts.length <= 1 ? parts.join("") : `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}`;
}

const nf = (v: number) => v.toLocaleString("en-US", { maximumFractionDigits: 2 });
const servers = (n: number) => `${nf(n)} server${n === 1 ? "" : "s"}`;

/** "erasure coding 4+2 (each object is stored as 6 pieces; any 4 rebuild it)". */
export function protectionWords(input: CalculatorInput): string {
  switch (input.policyType) {
    case "RF_1DC":
      return `${input.rfCopies ?? 3} full copies of every object`;
    case "RF_2DC":
      return `${input.rfCopiesDc1 ?? 2} copies at the first site and ${input.rfCopiesDc2 ?? 1} at the second`;
    default: {
      const k = input.ecK ?? 4;
      const m = input.ecM ?? 2;
      const where = input.policyType === "EC_REPLICATED_2DC" ? ", kept in full at both sites" : input.policyType === "EC_1DC" ? "" : ", spread over the sites";
      return `erasure coding ${k}+${m} (each object is stored as ${k + m} pieces and any ${k} rebuild it${where})`;
    }
  }
}

/** "it keeps working if any 2 servers fail" / "… if a whole site is lost, or any 4 servers fail". */
export function survivesWords(input: CalculatorInput): string {
  switch (input.policyType) {
    case "RF_1DC":
      return `it keeps your data if any ${servers(Math.max(0, (input.rfCopies ?? 3) - 1))} fail`;
    case "RF_2DC": {
      const c1 = input.rfCopiesDc1 ?? 2;
      const c2 = input.rfCopiesDc2 ?? 1;
      const any = Math.max(0, c1 + c2 - 1);
      return c1 > 0 && c2 > 0
        ? `it keeps your data if a whole site is lost, or if any ${servers(any)} fail`
        : `it keeps your data if any ${servers(any)} fail`;
    }
    case "EC_1DC":
      return `it keeps your data if any ${servers(input.ecM ?? 2)} fail`;
    case "EC_REPLICATED_2DC":
      return `it keeps your data if a whole site is lost, plus ${servers(input.ecM ?? 2)} at the other site`;
    default: {
      const dc = POLICY_DC_COUNT[input.policyType];
      const k = input.ecK ?? (dc === 4 ? 8 : 5);
      const m = input.ecM ?? 4;
      return Math.ceil((k + m) / dc) <= m
        ? `it keeps your data if a whole site is lost, or if any ${servers(m)} fail`
        : `it keeps your data if any ${servers(m)} fail, but not if a whole site is lost`;
    }
  }
}

/** The S3-over-TCP estimate when there is one, else whichever was made. */
function tcpFirst(perf: ThroughputResult | undefined): PerformanceEstimate | null {
  if (!perf) return null;
  return [perf, perf.alt].find((e) => e?.transport === "tcp") ?? perf;
}

function speedSentence(e: PerformanceEstimate | null): string {
  if (!e) return "";
  const via = e.transport === "rdma" ? "S3 over RDMA" : "the standard S3 network (TCP)";
  return ` Estimated speed over ${via}: about ${formatGBps(e.read)} read and ${formatGBps(e.write)} write. That is an estimate, not a guarantee; confirm it with a proof of concept before committing.`;
}

/** A short paragraph on one sizing: what it stores, how it is protected, what it survives, what to license. */
export function sizingSummary(input: CalculatorInput, result: CalculationResult, unit: DriveSizeUnit, perf?: ThroughputResult): string {
  const dc = result.dcCount;
  const layout =
    `${servers(input.nodes)}${dc > 1 ? ` (${nf(input.nodes / dc)} at each of ${dc} sites)` : ""}, ` +
    `each with ${nf(input.drivesPerNode)} drives of ${nf(input.driveSize)} ${input.driveSizeUnit}`;
  return (
    `This cluster of ${layout}, can store about ${formatBytes(result.netUsableBytes, unit)} of data. ` +
    `It protects your data with ${protectionWords(input)}, and ${survivesWords(input)}. ` +
    `Of the ${formatBytes(result.rawBytes, unit)} of raw disk, ${Math.round(result.efficiency * 1000) / 10}% is left for data after protection, ` +
    `and HyperStore keeps the last 10% of each disk free. ` +
    `You would license ${formatLicenseTiB(result.netUsableBytes)}.` +
    speedSentence(tcpFirst(perf))
  );
}

export interface ExpansionWords {
  todayNodes: number;
  addNodes: number;
  addDrives: number;
  addSize: number;
  /** The drive-size unit. */
  driveUnit: DriveSizeUnit;
  /** The unit totals are shown in. */
  unit: DriveSizeUnit;
  beforeNet: number;
  afterNet: number;
  gain: number;
  /** Set when the scheme changes, e.g. "erasure coding 8+3". */
  newScheme?: string;
  schemeGain?: number;
  survives: string;
  perfBefore?: ThroughputResult;
  perfAfter?: ThroughputResult;
}

/** A short paragraph on an expansion: what is added, what it gains, what to license after. */
export function expansionSummary(w: ExpansionWords): string {
  const pct = w.beforeNet > 0 ? Math.round((w.gain / w.beforeNet) * 100) : 0;
  const up = w.gain >= 0;
  const before = tcpFirst(w.perfBefore);
  const after = tcpFirst(w.perfAfter);
  const speed =
    before && after
      ? ` Estimated read speed over the standard S3 network (TCP) goes from about ${formatGBps(before.read)} to ${formatGBps(after.read)}, and write from ${formatGBps(before.write)} to ${formatGBps(after.write)}. These are estimates, not guarantees.`
      : speedSentence(after);
  return (
    `Adding ${servers(w.addNodes)} (each with ${nf(w.addDrives)} drives of ${nf(w.addSize)} ${w.driveUnit}) to today's ${nf(w.todayNodes)} ` +
    `takes usable space from ${formatBytes(w.beforeNet, w.unit)} to ${formatBytes(w.afterNet, w.unit)}, ` +
    `${up ? "a gain of" : "a loss of"} ${formatBytes(Math.abs(w.gain), w.unit)} (${up ? "+" : "−"}${Math.abs(pct)}%). ` +
    (w.newScheme && w.schemeGain
      ? `Moving to ${w.newScheme} accounts for ${formatBytes(Math.abs(w.schemeGain), w.unit)} of that, once existing data has been migrated to the new scheme. `
      : "") +
    `Afterwards ${w.survives}. ` +
    `You would license ${formatLicenseTiB(w.afterNet)} in total, ${up ? "up" : "down"} ${formatLicenseTiB(Math.abs(w.gain))}.` +
    speed
  );
}
