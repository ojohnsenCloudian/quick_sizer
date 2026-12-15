import { type NextRequest } from "next/server";
import { getFeatureFlags, getPerfMode } from "@/lib/features";
import { throughputOptions, tpHighlights, tpQueryToSearch, TP_PICK_LABELS, DEFAULT_TP_QUERY, HEADROOM_CHOICES, LIMIT_LABELS, type ThroughputOption, type ThroughputQuery } from "@/lib/throughput-planner";
import { estimateForLayout, estimatePerformance, PERF_DISCLAIMER, RDMA_UPLIFT, TRANSPORT_LABELS, expansionThroughputNote, formatGBps, perfBasisNote, type PerfMode, type ThroughputResult } from "@/lib/performance";
import { expansionPerformance } from "@/lib/expansion";
import { getBaseUrl } from "@/lib/base-url";
import {
  calculate,
  availablePolicies,
  availableEcSchemes,
  evenNodeOptions,
  formatBytes,
  formatLicenseTiB,
  splitsEvenly,
  POLICY_DC_COUNT,
  distributedPresets,
  isDistributedEc,
  type DcCount,
  POLICY_LABELS,
  type PolicyType,
  type DriveSizeUnit,
  type CalculatorInput,
} from "@/lib/calculator";
import { recordMcpCall } from "@/lib/analytics";
import { HARDWARE_MODELS } from "@/lib/hardware";
import { configToCalculatorInput } from "@/lib/config-mapping";
import { findByCode } from "@/lib/codes";
import { cleanCode, codeKind } from "@/lib/code-format";
import { clientKey, codeByClient, codeLookupSiteWide, failDelay, minutes } from "@/lib/attempt-limit";
import type { Config } from "@/generated/prisma/client";
import {
  highlights,
  planOptions,
  queryToSearch,
  sizerHref,
  sortOptions,
  toleranceText,
  displayUnitFor,
  familiesFor,
  DEFAULT_QUERY,
  MAX_NODES,
  SORT_LABELS,
  TARGET_UNITS,
  type PlanOption,
  type PlannerQuery,
  type TargetUnit,
} from "@/lib/planner";
import { computeExpansion, currentClusterIssue, evenAddOptions, planToSearch, policyName, EMPTY_PLAN, type ExpansionPlan } from "@/lib/expansion";

export const dynamic = "force-dynamic";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Accept, Authorization, Mcp-Session-Id",
};

// ── JSON-RPC helpers ────────────────────────────────────────────────────────

function ok(id: string | number | null, result: unknown) {
  return Response.json({ jsonrpc: "2.0", id, result }, { headers: CORS });
}

function rpcErr(id: string | number | null, code: number, message: string) {
  return Response.json({ jsonrpc: "2.0", id, error: { code, message } }, { headers: CORS });
}

function textContent(data: unknown) {
  return { content: [{ type: "text", text: JSON.stringify(data, null, 2) }] };
}

function errContent(message: string) {
  return { content: [{ type: "text", text: message }], isError: true };
}

// ── Tool schemas ────────────────────────────────────────────────────────────

const TOOLS = [
  {
    name: "calculate_capacity",
    description:
      "Calculate net usable storage capacity for a Cloudian HyperStore cluster. " +
      "Returns raw capacity, post-policy capacity, and net writable capacity (after the 90% stop-write threshold). " +
      "`to_license` is the net writable capacity in TiB, the unit HyperStore licenses are sold in; always quote it alongside the result. " +
      "`estimated_throughput` is an estimated read and write GB/s from Cloudian test figures for HDD and all-flash nodes (flash is assumed from flash-only drive sizes). " +
      "IMPORTANT: every throughput figure is an estimate from benchmark results, not a guarantee; always say so when you present it, and do not promise or commit to it. " +
      
      "Multi-DC policies require the same number of nodes in every data center: if `nodes` doesn't divide evenly " +
      "by the policy's DC count the result is `valid: false` with no capacity, and `suggestions` lists the nearest " +
      "valid node counts with their capacity. Never report capacity for an invalid configuration.",
    inputSchema: {
      type: "object",
      required: ["nodes", "drivesPerNode", "driveSize", "policyType"],
      properties: {
        nodes: {
          type: "number",
          description: "Total storage nodes across all DCs. Must be divisible by the policy's DC count (2 or 3 for multi-DC policies).",
        },
        drivesPerNode: { type: "number", description: "Data drives per node" },
        driveSize: { type: "number", description: "Capacity of a single drive" },
        driveSizeUnit: {
          type: "string",
          enum: ["TB", "TiB"],
          description: "Drive size unit — TB (decimal, default) or TiB (binary)",
          default: "TB",
        },
        policyType: {
          type: "string",
          enum: ["RF_1DC", "RF_2DC", "EC_1DC", "EC_REPLICATED_2DC", "EC_DISTRIBUTED_3DC", "EC_DISTRIBUTED_4DC"],
          description:
            "RF_1DC: N copies in 1 DC | RF_2DC: copies split across 2 DCs | " +
            "EC_1DC: erasure coding in 1 DC | EC_REPLICATED_2DC: full EC stripe in each of 2 DCs | " +
            "EC_DISTRIBUTED_3DC: fragments spread across 3 DCs (presets 5+4, 7+5) | " +
            "EC_DISTRIBUTED_4DC: fragments spread across 4 DCs (presets 8+4, 7+5)",
        },
        rfCopies: { type: "number", description: "RF_1DC only — number of full copies (default 3)" },
        rfCopiesDc1: { type: "number", description: "RF_2DC only — copies in DC1 (default 2)" },
        rfCopiesDc2: { type: "number", description: "RF_2DC only — copies in DC2 (default 1)" },
        ecK: { type: "number", description: "EC policies — data fragment count (k)" },
        ecM: { type: "number", description: "EC policies — parity fragment count (m)" },
      },
    },
  },
  {
    name: "list_policies",
    description:
      "List the Cloudian HyperStore data protection policies available for a given number of data centers and nodes. " +
      "Every DC must hold the same number of nodes; if `nodes` doesn't divide evenly by `dcCount`, no policies are " +
      "returned and `suggested_node_counts` gives the nearest valid totals.",
    inputSchema: {
      type: "object",
      required: ["dcCount"],
      properties: {
        dcCount: { type: "number", enum: [1, 2, 3, 4], description: "Number of data centers" },
        nodes: {
          type: "number",
          description: "Total node count — filters out policies that need more nodes than you have (default 100)",
          default: 100,
        },
      },
    },
  },
  {
    name: "list_ec_schemes",
    description:
      "List the erasure coding k+m schemes supported for a given policy type and node count. " +
      "Returns efficiency, minimum total nodes required, and fault tolerance for each scheme. " +
      "For multi-DC policies the node count must split evenly across DCs; otherwise no schemes are returned and " +
      "`suggested_node_counts` gives the nearest valid totals.",
    inputSchema: {
      type: "object",
      required: ["policyType", "nodes"],
      properties: {
        policyType: {
          type: "string",
          enum: ["EC_1DC", "EC_REPLICATED_2DC", "EC_DISTRIBUTED_3DC", "EC_DISTRIBUTED_4DC"],
        },
        nodes: { type: "number", description: "Total node count" },
      },
    },
  },
  {
    name: "calculate_expansion",
    description:
      "Expansion calculator: capacity gained by adding nodes to an existing Cloudian HyperStore cluster. " +
      "Any `estimated_throughput` in the answer is an estimate, not a guarantee; say so when you present it. " +
      "Describe the current cluster (or load it from a saved sizing with `currentCode`), the nodes to add, and optionally " +
      "a wider EC scheme to move to after expanding (newEcK/newEcM). Returns net usable before and after, the gain, where " +
      "the writable capacity comes from (existing nodes, new nodes, scheme change), planning notes, a suggested wider " +
      "scheme, and a link that opens the plan in the web expansion calculator. New nodes may use different drives than " +
      "existing ones. Every DC must keep the same number of nodes: if the current or total node count doesn't split " +
      "evenly across the policy's DCs the result is `valid: false` with suggested node counts (and their results). " +
      "Never report capacity for an invalid plan.",
    inputSchema: {
      type: "object",
      required: ["addNodes"],
      properties: {
        currentCode: {
          type: "string",
          description: "Share code (6 digits) or edit code (like K7MQ-4QXZ) of a saved sizing to use as the current cluster. Replaces the current* / policy fields.",
        },
        currentNodes: { type: "number", description: "Nodes in the cluster today (all DCs)" },
        currentDrivesPerNode: { type: "number", description: "Data drives per existing node" },
        currentDriveSize: { type: "number", description: "Drive size in existing nodes" },
        driveSizeUnit: { type: "string", enum: ["TB", "TiB"], default: "TB", description: "Unit for all drive sizes" },
        policyType: {
          type: "string",
          enum: ["RF_1DC", "RF_2DC", "EC_1DC", "EC_REPLICATED_2DC", "EC_DISTRIBUTED_3DC", "EC_DISTRIBUTED_4DC"],
          description: "Protection policy the cluster runs today; also sets the DC count (1 to 4).",
        },
        ecK: { type: "number", description: "EC policies — current data fragments (k)" },
        ecM: { type: "number", description: "EC policies — current parity fragments (m)" },
        rfCopies: { type: "number", description: "RF_1DC only — replica count (default 3)" },
        rfCopiesDc1: { type: "number", description: "RF_2DC only — copies in DC1 (default 2)" },
        rfCopiesDc2: { type: "number", description: "RF_2DC only — copies in DC2 (default 1)" },
        addNodes: { type: "number", description: "Nodes to add in total, spread evenly across the DCs" },
        addDrivesPerNode: { type: "number", description: "Data drives per new node (default: same as current)" },
        addDriveSize: { type: "number", description: "Drive size in new nodes, same unit (default: same as current)" },
        newEcK: { type: "number", description: "EC only — move the whole cluster to this k after expanding" },
        newEcM: { type: "number", description: "EC only — move the whole cluster to this m after expanding" },
      },
    },
  },
  {
    name: "size_to_target",
    description:
      "Capacity planner: find the Cloudian HyperStore clusters that reach a usable-capacity target. Tries every appliance " +
      "Any `estimated_throughput` in the answer is an estimate, not a guarantee; say so when you present it. " +
      "layout (HDD 1U with 12 drives, 2U with 24, 4U with 30 or 45 drives per node; Flash 1U/2U), drive size and protection scheme for the number of data centers, and returns " +
      "the best options: fewest nodes, least raw capacity, and most resilient (within 1.5× the least raw). Usable means " +
      "net writable capacity at the 90% stop-write threshold. Every option splits evenly across DCs, keeps one spare node " +
      "per DC for rebuilds, survives at least two node failures, and ships 4U nodes in pairs (two nodes per 4U chassis). Each option has a link that " +
      "opens it in the web sizer. Use this when the user knows how much capacity they need but not the hardware.",
    inputSchema: {
      type: "object",
      required: ["targetCapacity"],
      properties: {
        targetCapacity: { type: "number", description: "Usable capacity needed, in targetUnit" },
        targetUnit: { type: "string", enum: TARGET_UNITS, default: "PB", description: "Unit of targetCapacity" },
        dcCount: { type: "number", enum: [1, 2, 3, 4], default: 1, description: "Number of data centers" },
        media: { type: "string", enum: ["hdd", "flash"], default: "hdd", description: "Drive media" },
        formFactor: { type: "string", enum: ["1u", "2u", "4u"], description: "Limit to one chassis size (default: all)" },
        driveSize: { type: "number", description: "Limit to one drive size in TB (default: all orderable sizes)" },
        protection: {
          type: "string",
          enum: ["any", "replication", "erasure_coding"],
          default: "any",
          description: "Limit to replication or erasure coding (3 and 4 DCs are erasure coding only)",
        },
        limit: { type: "number", default: 5, description: "How many options to list in `more_options`, sorted by fewest nodes" },
      },
    },
  },
  {
    name: "size_for_throughput",
    description:
      "IMPORTANT: every throughput figure is an estimate from benchmark results, not a guarantee; always say so when you present it, and do not promise or commit to it. " +
      "Throughput planner: find the Cloudian HyperStore clusters estimated to meet a required S3 read and/or write throughput in GB/s, " +
      "optionally with a minimum usable capacity. Tries every appliance layout (HDD 1U/2U/4U, Flash 1U/2U), drive size and protection " +
      "scheme, and returns the best options (fewest nodes, best HDD and best flash when both compete, most resilient) plus what set each node count " +
      "(reads, writes, capacity or the policy minimum). Throughput comes from the same estimates as estimate_throughput: HDD from " +
      "tested 1U 12-drive and 4U 45-drive nodes, flash from tested all-flash nodes (7.2 GB/s read, 1.9 GB/s write per node, " +
      "network-bound, assuming about 60 Gbit/s per node) over S3 over TCP. With transport: rdma, flash uses S3 over RDMA figures " +
      "(17.4 GB/s read, 9.7 GB/s write per node, measured on EC 6+3); HDD over RDMA is derived from that uplift " +
      "(about 2.4x read and 2.6x write over TCP). Each option also lists throughput over the other protocol. " +
      "Every option splits evenly across DCs, keeps one spare node per DC and " +
      "survives at least two node failures. Present throughput as an estimate. Use this when the user knows the performance they need.",
    inputSchema: {
      type: "object",
      properties: {
        readGBps: { type: "number", description: "Client read throughput needed, GB/s (0 or omit for no read requirement)" },
        writeGBps: { type: "number", description: "Client write throughput needed, GB/s (0 or omit for no write requirement)" },
        minCapacity: { type: "number", description: "Optional minimum usable capacity, in capacityUnit" },
        capacityUnit: { type: "string", enum: TARGET_UNITS, default: "PB" },
        headroomPct: { type: "number", enum: [0, 20, 30, 50], default: 0, description: "Extra throughput on top of the requirement" },
        dcCount: { type: "number", enum: [1, 2, 3, 4], default: 1, description: "Number of data centers" },
        media: { type: "string", enum: ["any", "hdd", "flash"], default: "any", description: "Drive media; any compares HDD and flash" },
        protection: { type: "string", enum: ["any", "replication", "erasure_coding"], default: "any" },
        transport: { type: "string", enum: ["tcp", "rdma"], default: "tcp", description: "Protocol to size for: S3 over TCP or S3 over RDMA" },
        limit: { type: "number", default: 5, description: "How many options to list in `more_options`, sorted by fewest nodes" },
      },
    },
  },
  {
    name: "estimate_throughput",
    description:
      "IMPORTANT: every throughput figure is an estimate from benchmark results, not a guarantee; always say so when you present it, and do not promise or commit to it. " +
      "Estimate S3 read and write throughput for HyperStore HDD or all-flash nodes with any number of drives per node (1-200), " +
      "without a capacity sizing. Based on Cloudian test figures: a 1U node with 12 HDDs (70 MB/s read, 35 MB/s write per drive) " +
      "and a 4U node with 45 HDDs (2.0 GB/s read, 1.35 GB/s write per node); other drive counts are interpolated linearly per node between them, or use the nearest per-drive rate outside 12-45. " +
      "Flash (media: flash) comes from Cloudian tests: 3 all-flash nodes on RF3 reached 21.6 GB/s read and 5.7 GB/s write with 1 MiB objects " +
      "(7.2 / 1.9 GB/s per node); they were network-bound, so flash is rated per node whatever the drive count. " +
      "All of those figures are S3 over TCP. With transport: rdma, flash uses S3 over RDMA figures from a standalone benchmark on 9 all-flash " +
      "1U nodes with 10 drives each (EC 6+3, 32 MiB objects): 17.4 GB/s read and 9.7 GB/s write per node, client-side. That is about 2.4x read and 2.6x write over TCP (writes compared at the same protection overhead); HDD over RDMA " +
      "is the HDD TCP figure times that uplift (derived, not tested). The answer always includes the other protocol too. " +
      "Whether writes are scaled by the protection policy is a server setting; the answer says which. " +
      "Present the result as an estimate.",
    inputSchema: {
      type: "object",
      properties: {
        drivesPerNode: { type: "number", description: "Drives per node, 1-200." },
        media: { type: "string", enum: ["hdd", "flash"], description: "Drive media (default hdd)." },
        transport: { type: "string", enum: ["tcp", "rdma"], description: "S3 over TCP (default) or S3 over RDMA; the other protocol is returned as well." },
        nodes: { type: "number", description: "Number of nodes (default 1)." },
        policyType: {
          type: "string",
          enum: ["RF_1DC", "RF_2DC", "EC_1DC", "EC_REPLICATED_2DC", "EC_DISTRIBUTED_3DC", "EC_DISTRIBUTED_4DC"],
          description: "Optional protection policy; only used when the server scales writes by policy.",
        },
        rfCopies: { type: "number" },
        rfCopiesDc1: { type: "number" },
        rfCopiesDc2: { type: "number" },
        ecK: { type: "number" },
        ecM: { type: "number" },
      },
      required: ["drivesPerNode"],
    },
  },
  {
    name: "get_saved_sizing",
    description:
      "Retrieve a previously saved Cloudian Sizing Tools configuration by its 6-digit share code or its edit code (like K7MQ-4QXZ; older edit codes are 6 digits). " +
      "Returns the hardware inputs, policy, topology, calculated capacity, warnings, notes, and a direct link. " +
      "Any `estimated_throughput` in the answer is an estimate, not a guarantee; say so when you present it. " +
      "Older sizings with an uneven node split across DCs come back with `valid: false` and suggested node counts.",
    inputSchema: {
      type: "object",
      required: ["code"],
      properties: {
        code: { type: "string", description: "6-digit share code (read-only), or edit code like K7MQ-4QXZ" },
      },
    },
  },
];

// ── Tool implementations ────────────────────────────────────────────────────

type Dc = DcCount;

// Every DC must hold the same number of nodes. Returns null when the split is valid,
// otherwise an explanation plus the nearest valid node counts.
function unevenSplit(nodes: number, dcCount: Dc) {
  if (splitsEvenly(nodes, dcCount)) return null;
  const options = evenNodeOptions(nodes, dcCount);
  return {
    error:
      `${nodes} nodes can't be split evenly across ${dcCount} data centers; every DC needs the same number of nodes. ` +
      `Use ${options.join(" or ")} nodes instead.`,
    suggested_node_counts: options.map((n) => ({ nodes: n, nodes_per_dc: n / dcCount })),
  };
}

/** Estimated throughput block for MCP answers. */
function oneProtocolJson(e: NonNullable<ThroughputResult>) {
  return {
    read: formatGBps(e.read),
    write: formatGBps(e.write),
    ...(e.mixed ? {} : { per_node: `${formatGBps(e.readPerNode)} read, ${formatGBps(e.writePerNode)} write` }),
    figures: e.derived ? "derived from the RDMA uplift measured on flash" : "tested",
  };
}

/** Throughput over S3 over TCP and S3 over RDMA. */
function throughputJson(e: ThroughputResult) {
  if (!e) return undefined;
  const tcp = e.transport === "tcp" ? e : e.alt;
  const rdma = e.transport === "rdma" ? e : e.alt;
  return {
    media: e.mixed ? undefined : e.media === "flash" ? "flash" : "HDD",
    s3_over_tcp: tcp ? oneProtocolJson(tcp) : undefined,
    s3_over_rdma: rdma ? oneProtocolJson(rdma) : undefined,
    basis: perfBasisNote(tcp ?? e),
    disclaimer: PERF_DISCLAIMER,
  };
}

function capacitySummary(r: ReturnType<typeof calculate>, u: DriveSizeUnit, input: CalculatorInput, mode: PerfMode) {
  return {
    raw: formatBytes(r.rawBytes, u),
    after_policy: formatBytes(r.policyUsableBytes, u),
    net_usable: formatBytes(r.netUsableBytes, u),
    to_license: formatLicenseTiB(r.netUsableBytes),
    efficiency_pct: Math.round(r.efficiency * 1000) / 10,
    dc_count: r.dcCount,
    nodes_per_dc: r.nodesPerDc,
    estimated_throughput: throughputJson(estimateForLayout(input, input, mode)),
  };
}

// Same EC scheme if it still fits at the new node count, otherwise the first scheme that does.
function withNodes(input: CalculatorInput, nodes: number): CalculatorInput {
  const fits = availableEcSchemes(input.policyType, nodes);
  const keep = fits.length === 0 || fits.some((s) => s.k === input.ecK && s.m === input.ecM);
  return keep ? { ...input, nodes } : { ...input, nodes, ecK: fits[0].k, ecM: fits[0].m };
}

function toolCalculateCapacity(args: Record<string, unknown>, mode: PerfMode) {
  const input: CalculatorInput = {
    nodes: Number(args.nodes),
    drivesPerNode: Number(args.drivesPerNode),
    driveSize: Number(args.driveSize),
    driveSizeUnit: ((args.driveSizeUnit as string) ?? "TB") as DriveSizeUnit,
    policyType: args.policyType as PolicyType,
    rfCopies: args.rfCopies != null ? Number(args.rfCopies) : undefined,
    rfCopiesDc1: args.rfCopiesDc1 != null ? Number(args.rfCopiesDc1) : undefined,
    rfCopiesDc2: args.rfCopiesDc2 != null ? Number(args.rfCopiesDc2) : undefined,
    ecK: args.ecK != null ? Number(args.ecK) : undefined,
    ecM: args.ecM != null ? Number(args.ecM) : undefined,
  };

  if (!(input.policyType in POLICY_DC_COUNT)) throw new Error(`Unknown policyType: ${String(args.policyType)}`);
  const u = input.driveSizeUnit;
  const dcCount = POLICY_DC_COUNT[input.policyType] as Dc;
  const base = {
    policy: POLICY_LABELS[input.policyType],
    hardware: {
      nodes: input.nodes,
      drives_per_node: input.drivesPerNode,
      drive_size: `${input.driveSize} ${u}`,
    },
  };

  const uneven = unevenSplit(input.nodes, dcCount);
  if (uneven) {
    return {
      valid: false,
      ...base,
      error: uneven.error,
      suggestions: uneven.suggested_node_counts.map(({ nodes }) => {
        const alt = withNodes(input, nodes);
        const r = calculate(alt);
        return {
          nodes,
          nodes_per_dc: nodes / dcCount,
          ...(alt.ecK !== input.ecK || alt.ecM !== input.ecM ? { ec_scheme: `${alt.ecK}+${alt.ecM}` } : {}),
          result: capacitySummary(r, u, alt, mode),
          warnings: r.warnings,
        };
      }),
    };
  }

  const r = calculate(input);
  return { valid: true, ...base, result: capacitySummary(r, u, input, mode), warnings: r.warnings };
}

function toolListPolicies(args: Record<string, unknown>) {
  const dcCount = Number(args.dcCount) as Dc;
  if (![1, 2, 3, 4].includes(dcCount)) throw new Error("dcCount must be 1, 2, 3 or 4.");
  const nodes = Number(args.nodes ?? 100);
  const uneven = unevenSplit(nodes, dcCount);
  return {
    dc_count: dcCount,
    nodes,
    ...(uneven ? { valid: false, ...uneven } : { valid: true, nodes_per_dc: nodes / dcCount }),
    policies: availablePolicies(dcCount, nodes).map((p) => ({ type: p, label: POLICY_LABELS[p] })),
  };
}

function toolListEcSchemes(args: Record<string, unknown>) {
  const policyType = args.policyType as PolicyType;
  if (!(policyType in POLICY_DC_COUNT)) throw new Error(`Unknown policyType: ${String(args.policyType)}`);
  const nodes = Number(args.nodes);
  const dcCount = POLICY_DC_COUNT[policyType] as Dc;
  const uneven = unevenSplit(nodes, dcCount);
  // Minimum total nodes, with the same count in every DC.
  const minNodes = (k: number, m: number) =>
    policyType === "EC_REPLICATED_2DC" ? 2 * (k + m) : isDistributedEc(policyType) ? dcCount * Math.ceil((k + m) / dcCount) : k + m;
  return {
    policy: POLICY_LABELS[policyType],
    nodes,
    ...(uneven ? { valid: false, ...uneven } : { valid: true, nodes_per_dc: nodes / dcCount }),
    schemes: uneven
      ? []
      : availableEcSchemes(policyType, nodes).map((s) => ({
          scheme: s.label,
          k: s.k,
          m: s.m,
          // EC Replicated stores a full stripe in each DC, so it's half the k/(k+m) ratio.
          efficiency_pct:
            Math.round((s.k / (s.k + s.m)) * (policyType === "EC_REPLICATED_2DC" ? 0.5 : 1) * 1000) / 10,
          min_nodes: minNodes(s.k, s.m),
          fault_tolerance: `any ${s.m} node failure${s.m !== 1 ? "s" : ""}`,
        })),
  };
}

async function toolCalculateExpansion(args: Record<string, unknown>, origin: string, mode: PerfMode) {
  const n = (v: unknown) => (v != null && v !== "" ? Number(v) : undefined);
  let plan: ExpansionPlan = { ...EMPTY_PLAN };

  if (args.currentCode != null) {
    const found = await mcpFindByCode(String(args.currentCode));
    if (!found.ok) return errContent(found.error);
    const config = found.config;
    const i = configToCalculatorInput(config);
    plan = {
      ...plan,
      cNodes: i.nodes,
      cDrives: i.drivesPerNode,
      cSize: i.driveSize,
      unit: i.driveSizeUnit,
      policy: i.policyType,
      ecK: i.ecK ?? 4,
      ecM: i.ecM ?? 2,
      rfCopies: i.rfCopies ?? 3,
      rfDc1: i.rfCopiesDc1 ?? 2,
      rfDc2: i.rfCopiesDc2 ?? 1,
    };
  } else {
    const policy = args.policyType as PolicyType;
    if (!(policy in POLICY_DC_COUNT)) return errContent("policyType is required (or pass currentCode).");
    plan = {
      ...plan,
      cNodes: n(args.currentNodes) ?? 0,
      cDrives: n(args.currentDrivesPerNode) ?? 0,
      cSize: n(args.currentDriveSize) ?? 0,
      unit: args.driveSizeUnit === "TiB" ? "TiB" : "TB",
      policy,
      ecK: n(args.ecK) ?? distributedPresets(policy)[0]?.k ?? 4,
      ecM: n(args.ecM) ?? distributedPresets(policy)[0]?.m ?? 2,
      rfCopies: n(args.rfCopies) ?? 3,
      rfDc1: n(args.rfCopiesDc1) ?? 2,
      rfDc2: n(args.rfCopiesDc2) ?? 1,
    };
  }
  plan.dc = POLICY_DC_COUNT[plan.policy] as Dc;
  plan.aNodes = n(args.addNodes) ?? 0;
  plan.aDrives = n(args.addDrivesPerNode) ?? plan.cDrives;
  plan.aSize = n(args.addDriveSize) ?? plan.cSize;
  const nk = n(args.newEcK);
  const nm = n(args.newEcM);
  if (nk && nm) Object.assign(plan, { changeScheme: true, nEcK: nk, nEcM: nm });

  const u = plan.unit;
  const fmt = (b: number) => formatBytes(b, u);
  const x = computeExpansion(plan);
  const perf = expansionPerformance(plan, x, mode);
  const current = {
    nodes: plan.cNodes,
    drives_per_node: plan.cDrives,
    drive_size: `${plan.cSize} ${u}`,
    policy: POLICY_LABELS[plan.policy],
    scheme: policyName(plan),
  };
  const adding = { nodes: plan.aNodes, drives_per_node: plan.aDrives, drive_size: `${plan.aSize} ${u}` };

  if (!x.curOk) {
    const uneven = unevenSplit(plan.cNodes, plan.dc);
    return textContent({
      valid: false,
      error: uneven?.error ?? currentClusterIssue(plan) ?? "The current cluster needs nodes, drives per node, drive size and a supported policy/scheme.",
      ...(uneven ? { suggested_current_node_counts: uneven.suggested_node_counts } : {}),
      current,
    });
  }
  if (!x.addOk) return errContent("addNodes, addDrivesPerNode and addDriveSize must all be positive.");

  if (!x.totalSplitOk) {
    const options = evenAddOptions(plan);
    return textContent({
      valid: false,
      error:
        `${x.totalNodes} nodes in total can't be split evenly across ${plan.dc} data centers; add the same number of nodes ` +
        `to every DC. Add ${options.join(" or ")} nodes instead.`,
      current,
      adding,
      suggestions: options.map((a) => {
        const alt = computeExpansion({ ...plan, aNodes: a });
        return {
          add_nodes: a,
          nodes_per_dc_added: a / plan.dc,
          total_nodes: plan.cNodes + a,
          net_usable_after: alt.after ? fmt(alt.after.net) : undefined,
          to_license_after: alt.after ? formatLicenseTiB(alt.after.net) : undefined,
          gain: alt.after ? fmt(alt.gain) : undefined,
        };
      }),
    });
  }

  const before = x.before!;
  const after = x.after!;
  // Notes are written for the web page; point at the tool's parameters instead of its switch.
  const notes = x.notes.map((note) => note.text.replace(`Turn on "Change the EC scheme" to compare.`, "Pass newEcK/newEcM to compare."));
  if (x.useNew && x.schemeGain > 1) {
    notes.push(`Moving the whole cluster to ${x.nK}+${x.nM} adds ${fmt(x.schemeGain)} on top of the new hardware. Existing objects need re-protection (storage-policy migration) to realise this.`);
  }
  if (x.useNew && x.schemeGain < -1) {
    notes.push(`${x.nK}+${x.nM} is less efficient than the current ${plan.ecK}+${plan.ecM} and costs ${fmt(-x.schemeGain)} of writable capacity.`);
  }

  return textContent({
    valid: true,
    current,
    adding,
    before: {
      raw: fmt(before.rawBytes),
      after_policy: fmt(before.policyUsableBytes),
      net_usable: fmt(before.netUsableBytes),
      to_license: formatLicenseTiB(before.netUsableBytes),
      efficiency_pct: Math.round(before.efficiency * 1000) / 10,
      estimated_throughput: throughputJson(perf.before),
    },
    after: {
      nodes: x.totalNodes,
      dc_count: plan.dc,
      nodes_per_dc: x.totalNodes / plan.dc,
      scheme: policyName(plan, x.nK, x.nM),
      raw: fmt(after.raw),
      after_policy: fmt(after.policy),
      net_usable: fmt(after.net),
      to_license: formatLicenseTiB(after.net),
      efficiency_pct: Math.round(after.eff * 1000) / 10,
      estimated_throughput: throughputJson(perf.after),
    },
    gain: {
      net_usable: fmt(x.gain),
      to_license_additional: formatLicenseTiB(x.gain),
      throughput: expansionThroughputNote(perf.before, perf.after),
      pct: before.netUsableBytes > 0 ? Math.round((x.gain / before.netUsableBytes) * 100) : null,
    },
    writable_capacity_sources: {
      existing_nodes: fmt(x.existingNet),
      new_nodes: fmt(x.addedNet),
      ...(x.useNew ? { scheme_change: fmt(x.schemeGain) } : {}),
    },
    ...(x.isEc && x.suggested && !x.useNew
      ? {
          suggested_scheme: {
            scheme: x.suggested.label,
            efficiency_pct: Math.round((x.suggested.k / (x.suggested.k + x.suggested.m)) * 1000) / 10,
            hint: "Pass newEcK/newEcM to compare moving the whole cluster to this scheme.",
          },
        }
      : {}),
    notes,
    warnings: after.warnings,
    url: `${origin}/expansion?${planToSearch(plan)}`,
  });
}

function toolSizeToTarget(args: Record<string, unknown>, origin: string, mode: PerfMode) {
  const target = Number(args.targetCapacity);
  if (!Number.isFinite(target) || target <= 0) return errContent("targetCapacity must be a positive number.");
  const unit = (TARGET_UNITS.includes(args.targetUnit as TargetUnit) ? args.targetUnit : "PB") as TargetUnit;
  const dc = Number(args.dcCount ?? 1) as Dc;
  if (![1, 2, 3, 4].includes(dc)) return errContent("dcCount must be 1, 2, 3 or 4.");
  const media = args.media === "flash" ? "flash" : "hdd";
  const formFactor = ["1u", "2u", "4u"].includes(String(args.formFactor)) ? (args.formFactor as "1u" | "2u" | "4u") : "any";
  if (formFactor !== "any" && !HARDWARE_MODELS.some((m) => m.media === media && m.formFactor === formFactor)) {
    const offered = HARDWARE_MODELS.filter((m) => m.media === media).map((m) => m.formFactor);
    return errContent(`${media === "flash" ? "Flash" : "HDD"} nodes come in ${offered.join(" and ")} only.`);
  }
  const family = args.protection === "replication" ? "rf" : args.protection === "erasure_coding" ? "ec" : "any";
  if (family === "rf" && !familiesFor(dc).includes("rf")) {
    return errContent(`${dc} data centers support erasure coding only; replication isn't available.`);
  }
  const q: PlannerQuery = {
    ...DEFAULT_QUERY,
    target,
    unit,
    dc,
    media,
    formFactor,
    driveSize: args.driveSize != null ? Number(args.driveSize) : 0,
    family,
  };
  const u = displayUnitFor(unit);
  const options = planOptions(q);
  const plannerUrl = `${origin}/new?${queryToSearch(q)}`;
  if (options.length === 0) {
    return textContent({
      found: false,
      error:
        `No configuration reaches ${target} ${unit} within ${MAX_NODES} nodes with these filters` +
        (q.driveSize ? " (check that driveSize is an orderable size for this media and chassis)" : "") +
        ". Try larger drives, a denser chassis or fewer filters.",
      planner_url: plannerUrl,
    });
  }
  const describe = (o: PlanOption) => ({
    hardware: `${o.model.label}, ${o.input.drivesPerNode} × ${o.driveSize} TB per node`,
    nodes: o.input.nodes,
    nodes_per_dc: o.result.nodesPerDc,
    policy: POLICY_LABELS[o.input.policyType],
    scheme: o.scheme,
    net_usable: formatBytes(o.result.netUsableBytes, u),
    to_license: formatLicenseTiB(o.result.netUsableBytes),
    above_target_pct: Math.round(o.overshoot * 100),
    raw: formatBytes(o.result.rawBytes, u),
    efficiency_pct: Math.round(o.result.efficiency * 1000) / 10,
    survives: toleranceText(o),
    estimated_throughput:
      throughputJson(estimatePerformance(o.input.nodes, o.input.drivesPerNode, o.input, mode, o.model.media)),
    url: `${origin}${sizerHref(o)}`,
  });
  const limit = Math.min(Math.max(Math.floor(Number(args.limit ?? 5)) || 5, 1), 25);
  return textContent({
    found: true,
    target: `${target} ${unit} usable (writable, at the 90% stop-write threshold)`,
    dc_count: dc,
    options_considered: options.length,
    best: highlights(options).map((h) => ({ best_for: h.keys.map((k) => SORT_LABELS[k]), ...describe(h.option) })),
    more_options: sortOptions(options, "nodes").slice(0, limit).map(describe),
    rules:
      "Even node split across DCs, one spare node per DC, at least two node failures tolerated, 4U nodes in pairs. " +
      "RF across two DCs is offered as 2+2 only.",
    planner_url: plannerUrl,
  });
}

function toolSizeForThroughput(args: Record<string, unknown>, origin: string, mode: PerfMode) {
  const n = (v: unknown) => {
    const x = Number(v ?? 0);
    return Number.isFinite(x) && x > 0 ? x : 0;
  };
  const read = n(args.readGBps);
  const write = n(args.writeGBps);
  if (!read && !write) return errContent("Give readGBps, writeGBps or both, as positive numbers.");
  const dc = Number(args.dcCount ?? 1) as Dc;
  if (![1, 2, 3, 4].includes(dc)) return errContent("dcCount must be 1, 2, 3 or 4.");
  const family = args.protection === "replication" ? "rf" : args.protection === "erasure_coding" ? "ec" : "any";
  if (family === "rf" && !familiesFor(dc).includes("rf")) {
    return errContent(`${dc} data centers support erasure coding only; replication isn't available.`);
  }
  const hr = n(args.headroomPct) / 100;
  const q: ThroughputQuery = {
    ...DEFAULT_TP_QUERY,
    read,
    write,
    capacity: n(args.minCapacity),
    capUnit: (TARGET_UNITS.includes(args.capacityUnit as TargetUnit) ? args.capacityUnit : "PB") as TargetUnit,
    headroom: (HEADROOM_CHOICES as readonly number[]).includes(hr) ? hr : 0,
    dc,
    media: args.media === "hdd" || args.media === "flash" ? args.media : "any",
    family,
    transport: args.transport === "rdma" ? "rdma" : "tcp",
  };
  const options = throughputOptions(q, mode);
  const plannerUrl = `${origin}/throughput?${tpQueryToSearch(q)}`;
  const need = [read ? `${read} GB/s read` : null, write ? `${write} GB/s write` : null].filter(Boolean).join(" and ");
  if (options.length === 0) {
    return textContent({
      found: false,
      error: `No configuration is estimated to meet ${need} within ${MAX_NODES} nodes with these filters. Try fewer filters, or flash.`,
      planner_url: plannerUrl,
    });
  }
  const u = displayUnitFor(q.capUnit);
  const describe = (o: ThroughputOption) => ({
    hardware: `${o.model.label}, ${o.input.drivesPerNode} × ${o.driveSize} TB per node`,
    media: o.model.media === "flash" ? "flash" : "HDD",
    transport: TRANSPORT_LABELS[o.perf.transport],
    nodes: o.input.nodes,
    nodes_per_dc: o.result.nodesPerDc,
    policy: POLICY_LABELS[o.input.policyType],
    scheme: o.scheme,
    estimated_throughput: { read: formatGBps(o.perf.read), write: formatGBps(o.perf.write), protocol: TRANSPORT_LABELS[o.perf.transport] },
    ...(o.perf.alt
      ? {
          [o.perf.alt.transport === "rdma" ? "over_s3_rdma" : "over_s3_tcp"]: {
            read: formatGBps(o.perf.alt.read),
            write: formatGBps(o.perf.alt.write),
            ...(o.perf.alt.derived ? { figures: "derived" } : {}),
          },
        }
      : {}),
    node_count_set_by: LIMIT_LABELS[o.limit].toLowerCase(),
    net_usable: formatBytes(o.result.netUsableBytes, u),
    to_license: formatLicenseTiB(o.result.netUsableBytes),
    survives: toleranceText(o),
    url: `${origin}${sizerHref(o)}`,
  });
  const limit = Math.min(Math.max(Math.floor(Number(args.limit ?? 5)) || 5, 1), 25);
  return textContent({
    found: true,
    requirement: need + (q.headroom ? ` plus ${q.headroom * 100}% headroom` : "") + (q.capacity ? `, at least ${q.capacity} ${q.capUnit} usable` : ""),
    scaling: mode === "policy" ? "writes scaled by each option's protection policy" : "throughput figures as measured, whatever the protection policy",
    dc_count: dc,
    options_considered: options.length,
    best: tpHighlights(options, q.media).map((h) => ({ best_for: h.keys.map((k) => TP_PICK_LABELS[k]), ...describe(h.option) })),
    more_options: sortOptions(options, "nodes").slice(0, limit).map(describe),
    disclaimer: PERF_DISCLAIMER,
    note:
      `Throughput is an estimate, not a guarantee, sized for ${TRANSPORT_LABELS[q.transport]}; each option also lists the other protocol. ` +
      `HDD over RDMA is derived from the flash uplift (x${RDMA_UPLIFT.read.toFixed(2)} read, x${RDMA_UPLIFT.write.toFixed(2)} write). ` +
      "Flash over TCP assumes about 60 Gbit/s of network per node; flash over RDMA needs about 140 Gbit/s of RDMA networking per node.",
    planner_url: plannerUrl,
  });
}

function toolEstimateThroughput(args: Record<string, unknown>, mode: PerfMode) {
  const drives = Math.floor(Number(args.drivesPerNode));
  const nodes = args.nodes != null ? Math.floor(Number(args.nodes)) : 1;
  if (!(drives >= 1 && drives <= 200)) return errContent("drivesPerNode must be a whole number from 1 to 200.");
  if (!(nodes >= 1 && nodes <= 1000)) return errContent("nodes must be a whole number from 1 to 1000.");
  const policyType = args.policyType as PolicyType | undefined;
  if (policyType && !(policyType in POLICY_DC_COUNT)) return errContent(`Unknown policyType: ${String(policyType)}`);
  const num = (v: unknown) => (v != null ? Number(v) : undefined);
  const policy = policyType
    ? { policyType, rfCopies: num(args.rfCopies), rfCopiesDc1: num(args.rfCopiesDc1), rfCopiesDc2: num(args.rfCopiesDc2), ecK: num(args.ecK), ecM: num(args.ecM) }
    : null;
  const media = args.media === "flash" ? "flash" : "hdd";
  const transport = args.transport === "rdma" ? "rdma" : "tcp";
  const e = estimatePerformance(nodes, drives, policy, mode, media, transport)!;
  return textContent({
    media: media === "flash" ? "flash" : "HDD",
    transport: TRANSPORT_LABELS[e.transport] + (e.derived ? " (derived for HDD from the flash uplift)" : ""),
    nodes,
    drives_per_node: drives,
    scaling: mode === "policy" ? (policy ? `writes divided by the policy's x${+e.writeOverhead.toFixed(2)} write overhead` : "writes before any policy overhead (no policy given)") : "figures as measured; the protection policy does not change them",
    cluster: { read: formatGBps(e.read), write: formatGBps(e.write) },
    per_node: { read: formatGBps(e.readPerNode), write: formatGBps(e.writePerNode / e.writeOverhead) },
    per_drive: { read: `${e.readPerDrive.toFixed(1)} MB/s`, write: `${e.writePerDrive.toFixed(1)} MB/s` },
    basis: media === "flash" ? (e.transport === "rdma" ? "tested all-flash nodes over S3 over RDMA (EC 6+3, 32 MiB objects)" : "tested all-flash nodes over S3 over TCP (RF3, 1 MiB objects); network-bound, drive count doesn't change it") : e.basis === "measured" ? "tested layout" : e.basis === "blended" ? "between the tested 12- and 45-drive layouts" : "outside the tested 12-45 drives; indicative only",
    other_protocol: e.alt
      ? {
          protocol: TRANSPORT_LABELS[e.alt.transport],
          cluster: { read: formatGBps(e.alt.read), write: formatGBps(e.alt.write) },
          per_node: { read: formatGBps(e.alt.readPerNode), write: formatGBps(e.alt.writePerNode / e.alt.writeOverhead) },
          figures: e.alt.derived ? "derived from the RDMA uplift measured on flash" : "tested",
        }
      : undefined,
    disclaimer: PERF_DISCLAIMER,
    rdma_vs_tcp: `S3 over RDMA measured x${RDMA_UPLIFT.read.toFixed(2)} read and x${RDMA_UPLIFT.write.toFixed(2)} write over S3 over TCP on flash`,
    note: perfBasisNote(e),
  });
}

/** A saved sizing by code, with the same wrong-code limits as the website. */
async function mcpFindByCode(raw: string): Promise<{ ok: true; config: Config } | { ok: false; error: string }> {
  if (!codeKind(cleanCode(raw))) return { ok: false, error: "Code must be a 6-digit share code or an edit code like K7MQ-4QXZ." };
  const client = await clientKey();
  const wait = Math.max(codeByClient.blockedFor(client), codeLookupSiteWide.blockedFor("all"));
  if (wait) return { ok: false, error: `Too many wrong codes. Try again in ${minutes(wait)} minutes.` };
  const found = await findByCode(raw);
  if (found.ok) return { ok: true, config: found.config };
  if (found.reason === "ambiguous") return { ok: false, error: "That code belongs to more than one older sizing; open it from its link instead." };
  codeByClient.fail(client);
  codeLookupSiteWide.fail("all");
  await failDelay();
  return { ok: false, error: "No saved sizing found with that code." };
}

async function toolGetSavedSizing(args: Record<string, unknown>, mode: PerfMode) {
  const found = await mcpFindByCode(String(args.code ?? ""));
  if (!found.ok) return errContent(found.error);
  const config = found.config;

  const input = configToCalculatorInput(config);
  const r = calculate(input);
  const u = input.driveSizeUnit;
  const uneven = unevenSplit(input.nodes, r.dcCount as Dc);

  return textContent({
    valid: !uneven,
    ...(uneven ?? {}),
    hardware: {
      nodes: config.nodes,
      drives_per_node: config.drivesPerNode,
      drive_size: `${config.driveSize} ${config.driveSizeUnit}`,
    },
    policy: POLICY_LABELS[config.policyType as PolicyType],
    result: capacitySummary(r, u, input, mode),
    warnings: r.warnings,
    notes: config.notes ?? undefined,
    url: `https://configurator.storio.dev/c/${config.token}`,
  });
}

// ── Route handlers ──────────────────────────────────────────────────────────

export async function OPTIONS() {
  return new Response(null, { status: 204, headers: CORS });
}

function requiresAuth(request: NextRequest): Response | null {
  const auth = request.headers.get("authorization") ?? "";
  if (auth.toLowerCase().startsWith("bearer ") && auth.length > 7) return null;

  // No valid token — trigger OAuth discovery per MCP 2025-03-26 spec.
  const origin = getBaseUrl(request);
  return new Response(null, {
    status: 401,
    headers: {
      ...CORS,
      "WWW-Authenticate": `Bearer resource_metadata="${origin}/.well-known/oauth-authorization-server"`,
    },
  });
}

export async function POST(request: NextRequest) {
  // Switched off in /admin: the endpoint disappears entirely.
  const flags = await getFeatureFlags();
  if (!flags.mcp) return new Response("Not found", { status: 404, headers: CORS });
  // Tools whose calculator is switched off are neither listed nor callable.
  const hidden = new Set<string>([...(flags.expansion ? [] : ["calculate_expansion"]), ...(flags.throughput ? [] : ["size_for_throughput"])]);

  const authChallenge = requiresAuth(request);
  if (authChallenge) return authChallenge;

  let body: {
    jsonrpc?: string;
    method?: string;
    params?: Record<string, unknown>;
    id?: string | number | null;
  };

  try {
    body = await request.json();
  } catch {
    return rpcErr(null, -32700, "Parse error");
  }

  const { method, params = {}, id = null } = body;

  if (body.jsonrpc !== "2.0" || typeof method !== "string") {
    return rpcErr(id, -32600, "Invalid Request");
  }

  // Lifecycle
  if (method === "initialize") {
    return ok(id, {
      protocolVersion: "2024-11-05",
      capabilities: { tools: {} },
      serverInfo: { name: "cloudian-sizing-tools", version: "1.0.0" },
    });
  }

  if (method === "ping") return ok(id, {});

  // Notifications — no response body needed
  if (method.startsWith("notifications/")) {
    return new Response(null, { status: 202, headers: CORS });
  }

  // Tool listing
  if (method === "tools/list") {
    return ok(id, { tools: TOOLS.filter((t) => !hidden.has(t.name)) });
  }

  // Tool calls
  if (method === "tools/call") {
    const { name, arguments: args = {} } = params as {
      name: string;
      arguments?: Record<string, unknown>;
    };
    if (typeof name === "string") await recordMcpCall(request.headers.get("authorization") ?? "", name.slice(0, 60));
    if (hidden.has(name)) return ok(id, errContent(`Unknown tool: ${name}`));

    const perfMode = await getPerfMode();
    try {
      let result: unknown;
      if (name === "calculate_capacity") {
        result = textContent(toolCalculateCapacity(args, perfMode));
      } else if (name === "list_policies") {
        result = textContent(toolListPolicies(args));
      } else if (name === "list_ec_schemes") {
        result = textContent(toolListEcSchemes(args));
      } else if (name === "calculate_expansion") {
        result = await toolCalculateExpansion(args, getBaseUrl(request), perfMode);
      } else if (name === "size_to_target") {
        result = toolSizeToTarget(args, getBaseUrl(request), perfMode);
      } else if (name === "size_for_throughput") {
        result = toolSizeForThroughput(args, getBaseUrl(request), perfMode);
      } else if (name === "estimate_throughput") {
        result = toolEstimateThroughput(args, perfMode);
      } else if (name === "get_saved_sizing") {
        result = await toolGetSavedSizing(args, perfMode);
      } else {
        return ok(id, errContent(`Unknown tool: ${name}`));
      }
      return ok(id, result);
    } catch (e) {
      return ok(id, errContent(e instanceof Error ? e.message : String(e)));
    }
  }

  return rpcErr(id, -32601, `Method not found: ${method}`);
}
