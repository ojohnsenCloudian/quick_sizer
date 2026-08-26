import { type NextRequest } from "next/server";
import { getBaseUrl } from "@/lib/base-url";
import {
  calculate,
  availablePolicies,
  availableEcSchemes,
  formatBytes,
  POLICY_LABELS,
  type PolicyType,
  type DriveSizeUnit,
  type CalculatorInput,
} from "@/lib/calculator";
import { prisma } from "@/lib/db";
import { configToCalculatorInput } from "@/lib/config-mapping";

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
      "Returns raw capacity, post-policy capacity, and net writable capacity (after the 90% stop-write threshold).",
    inputSchema: {
      type: "object",
      required: ["nodes", "drivesPerNode", "driveSize", "policyType"],
      properties: {
        nodes: { type: "number", description: "Total storage nodes across all DCs" },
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
          enum: ["RF_1DC", "RF_2DC", "EC_1DC", "EC_REPLICATED_2DC", "EC_DISTRIBUTED_3DC"],
          description:
            "RF_1DC: N copies in 1 DC | RF_2DC: copies split across 2 DCs | " +
            "EC_1DC: erasure coding in 1 DC | EC_REPLICATED_2DC: full EC stripe in each of 2 DCs | " +
            "EC_DISTRIBUTED_3DC: fragments spread across 3 DCs",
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
      "List the Cloudian HyperStore data protection policies available for a given number of data centers and nodes.",
    inputSchema: {
      type: "object",
      required: ["dcCount"],
      properties: {
        dcCount: { type: "number", enum: [1, 2, 3], description: "Number of data centers" },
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
      "Returns efficiency, minimum nodes required, and fault tolerance for each scheme.",
    inputSchema: {
      type: "object",
      required: ["policyType", "nodes"],
      properties: {
        policyType: {
          type: "string",
          enum: ["EC_1DC", "EC_REPLICATED_2DC", "EC_DISTRIBUTED_3DC"],
        },
        nodes: { type: "number", description: "Total node count" },
      },
    },
  },
  {
    name: "get_saved_sizing",
    description:
      "Retrieve a previously saved Quick Sizer configuration by its 6-digit share or edit code. " +
      "Returns the hardware inputs, policy, calculated capacity, notes, and a direct link.",
    inputSchema: {
      type: "object",
      required: ["code"],
      properties: {
        code: { type: "string", description: "6-digit share code (read-only) or edit code" },
      },
    },
  },
];

// ── Tool implementations ────────────────────────────────────────────────────

function toolCalculateCapacity(args: Record<string, unknown>) {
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

  const r = calculate(input);
  const u = input.driveSizeUnit;

  return {
    policy: POLICY_LABELS[input.policyType],
    hardware: {
      nodes: input.nodes,
      drives_per_node: input.drivesPerNode,
      drive_size: `${input.driveSize} ${u}`,
    },
    result: {
      raw: formatBytes(r.rawBytes, u),
      after_policy: formatBytes(r.policyUsableBytes, u),
      net_usable: formatBytes(r.netUsableBytes, u),
      efficiency_pct: Math.round(r.efficiency * 1000) / 10,
      dc_count: r.dcCount,
      nodes_per_dc: r.nodesPerDc,
    },
    warnings: r.warnings,
  };
}

function toolListPolicies(args: Record<string, unknown>) {
  const dcCount = Number(args.dcCount) as 1 | 2 | 3;
  const nodes = Number(args.nodes ?? 100);
  return availablePolicies(dcCount, nodes).map((p) => ({
    type: p,
    label: POLICY_LABELS[p],
  }));
}

function toolListEcSchemes(args: Record<string, unknown>) {
  const policyType = args.policyType as PolicyType;
  const nodes = Number(args.nodes);
  return availableEcSchemes(policyType, nodes).map((s) => ({
    scheme: s.label,
    k: s.k,
    m: s.m,
    efficiency_pct: Math.round((s.k / (s.k + s.m)) * 1000) / 10,
    min_nodes: s.k + s.m,
    fault_tolerance: `any ${s.m} node failure${s.m !== 1 ? "s" : ""}`,
  }));
}

async function toolGetSavedSizing(args: Record<string, unknown>) {
  const code = String(args.code ?? "").replace(/\D/g, "").slice(0, 6);
  if (code.length !== 6) return errContent("Code must be exactly 6 digits.");

  const config = await prisma.config.findFirst({
    where: { OR: [{ shareCode: code }, { editCode: code }] },
    orderBy: { createdAt: "desc" },
  });
  if (!config) return errContent("No configuration found with that code.");

  const input = configToCalculatorInput(config);
  const r = calculate(input);
  const u = input.driveSizeUnit;

  return textContent({
    hardware: {
      nodes: config.nodes,
      drives_per_node: config.drivesPerNode,
      drive_size: `${config.driveSize} ${config.driveSizeUnit}`,
    },
    policy: POLICY_LABELS[config.policyType as PolicyType],
    result: {
      raw: formatBytes(r.rawBytes, u),
      net_usable: formatBytes(r.netUsableBytes, u),
      efficiency_pct: Math.round(r.efficiency * 1000) / 10,
    },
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
      serverInfo: { name: "quick-sizer", version: "1.0.0" },
    });
  }

  if (method === "ping") return ok(id, {});

  // Notifications — no response body needed
  if (method.startsWith("notifications/")) {
    return new Response(null, { status: 202, headers: CORS });
  }

  // Tool listing
  if (method === "tools/list") {
    return ok(id, { tools: TOOLS });
  }

  // Tool calls
  if (method === "tools/call") {
    const { name, arguments: args = {} } = params as {
      name: string;
      arguments?: Record<string, unknown>;
    };

    try {
      let result: unknown;
      if (name === "calculate_capacity") {
        result = textContent(toolCalculateCapacity(args));
      } else if (name === "list_policies") {
        result = textContent(toolListPolicies(args));
      } else if (name === "list_ec_schemes") {
        result = textContent(toolListEcSchemes(args));
      } else if (name === "get_saved_sizing") {
        result = await toolGetSavedSizing(args);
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
