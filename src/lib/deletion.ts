// Deletion rate estimates: how fast HyperStore's background delete service can remove objects.
//
// Model:
// - A node removes about DEFAULT_FRAGMENT_RATE fragments per second when deletes run at 100% priority.
//   Lower priorities scale that linearly. At 100% the delete service uses up to about 45% of a node's hardware.
// - Objects larger than the HyperStore chunk size (10 MB by default) are stored as several chunks. Each chunk is
//   erasure coded into k+m fragments, or stored as one replica per copy, and every one of them must be deleted.
// All figures are estimates, not guarantees.

export const DEFAULT_FRAGMENT_RATE = 250; // fragment deletes per second per node at 100% priority
export const DEFAULT_CHUNK_MB = 10;
export const PRIORITIES = [0.1, 0.2, 0.5, 1] as const;
export const HW_SHARE_AT_FULL = 0.45;

export type ObjectUnit = "KB" | "MB" | "GB";
export type DataUnit = "TB" | "PB" | "TiB" | "PiB";
export type DeletionMode = "rate" | "nodes";
export type Protection = { kind: "ec"; k: number; m: number } | { kind: "rf"; copies: number };

const OBJ_BYTES: Record<ObjectUnit, number> = { KB: 1024, MB: 1024 ** 2, GB: 1024 ** 3 };
export const DATA_BYTES: Record<DataUnit, number> = { TB: 1e12, PB: 1e15, TiB: 1024 ** 4, PiB: 1024 ** 5 };

export function objectBytes(size: number, unit: ObjectUnit): number {
  return Math.max(0, size) * OBJ_BYTES[unit];
}

/** HyperStore chunks per object: large objects are split into chunks of chunkMB (at least one). */
export function chunksPerObject(objBytes: number, chunkMB = DEFAULT_CHUNK_MB): number {
  if (objBytes <= 0 || chunkMB <= 0) return 1;
  return Math.max(1, Math.ceil(objBytes / (chunkMB * 1024 ** 2) - 1e-9));
}

/** Fragments (EC) or replicas (RF) stored per chunk. */
export function piecesPerChunk(p: Protection): number {
  return p.kind === "ec" ? p.k + p.m : p.copies;
}

/** Fewest nodes the protection scheme can run on: one fragment or copy per node. */
export function minNodesFor(p: Protection): number {
  return piecesPerChunk(p);
}

/** Everything that has to be deleted, per object. */
export function fragmentsPerObject(objBytes: number, p: Protection, chunkMB = DEFAULT_CHUNK_MB): number {
  return chunksPerObject(objBytes, chunkMB) * piecesPerChunk(p);
}

/** Fragment deletes per hour for one node at a priority (0–1). */
export function nodeFragmentsPerHour(priority: number, rate = DEFAULT_FRAGMENT_RATE): number {
  return rate * priority * 3600;
}

export type Shape = { objBytes: number; protection: Protection; chunkMB?: number; rate?: number };

/** Objects a cluster can delete in a window. */
export function objectsDeletable(s: Shape, nodes: number, hours: number, priority: number): number {
  const per = fragmentsPerObject(s.objBytes, s.protection, s.chunkMB);
  return (nodeFragmentsPerHour(priority, s.rate) * Math.max(0, nodes) * Math.max(0, hours)) / per;
}

/** Nodes needed to delete a number of objects in a window, before rounding. */
export function nodesNeededExact(s: Shape, objects: number, hours: number, priority: number): number {
  if (hours <= 0 || priority <= 0) return Infinity;
  const fragments = Math.max(0, objects) * fragmentsPerObject(s.objBytes, s.protection, s.chunkMB);
  return fragments / (hours * nodeFragmentsPerHour(priority, s.rate));
}

export type NodesNeeded = { priority: number; exact: number; forSpeed: number; nodes: number; minNodes: number };

/** Whole nodes needed, and never fewer than the protection scheme needs. */
export function nodesNeeded(s: Shape, objects: number, hours: number, priority: number): NodesNeeded {
  const exact = nodesNeededExact(s, objects, hours, priority);
  const forSpeed = Number.isFinite(exact) ? Math.ceil(exact - 1e-9) : Infinity;
  const minNodes = minNodesFor(s.protection);
  return { priority, exact, forSpeed, nodes: Math.max(forSpeed, minNodes), minNodes };
}

/** Objects in an amount of data, rounded up. */
export function objectsInData(amount: number, unit: DataUnit, objBytes: number): number {
  if (objBytes <= 0 || amount <= 0) return 0;
  return Math.ceil((amount * DATA_BYTES[unit]) / objBytes - 1e-9);
}

export type Window = { hours: number; priority: number };
export type DayPlan = { windows: { window: Window; objects: number; bytes: number }[]; objects: number; bytes: number };

/** What a cluster deletes per day across its windows (e.g. outside and during the backup window). */
export function dailyDeletes(s: Shape, nodes: number, windows: Window[]): DayPlan {
  const rows = windows.map((w) => {
    const objects = Math.floor(objectsDeletable(s, nodes, w.hours, w.priority) + 1e-9);
    return { window: w, objects, bytes: objects * s.objBytes };
  });
  return {
    windows: rows,
    objects: rows.reduce((a, r) => a + r.objects, 0),
    bytes: rows.reduce((a, r) => a + r.bytes, 0),
  };
}

/** Fragment deletes per second the whole cluster must sustain. */
export function deletesPerSecond(s: Shape, objects: number, hours: number): number {
  if (hours <= 0) return Infinity;
  return (Math.max(0, objects) * fragmentsPerObject(s.objBytes, s.protection, s.chunkMB)) / (hours * 3600);
}

// ── page state and URL ──────────────────────────────────────────────────────

export type DeletionQuery = {
  mode: DeletionMode;
  objSize: number;
  objUnit: ObjectUnit;
  protection: "ec" | "rf";
  k: number;
  m: number;
  copies: number;
  // "rate": what N nodes can delete per day
  nodes: number;
  quietHours: number;
  quietPriority: number;
  busyHours: number;
  busyPriority: number;
  // "nodes": nodes needed to delete an amount in a window
  amountKind: "objects" | "data";
  objects: number;
  data: number;
  dataUnit: DataUnit;
  window: number;
  priority: number;
  // advanced
  chunkMB: number;
  rate: number;
};

export const DEFAULT_DELETION_QUERY: DeletionQuery = {
  mode: "rate",
  objSize: 64,
  objUnit: "MB",
  protection: "ec",
  k: 9,
  m: 3,
  copies: 3,
  nodes: 20,
  quietHours: 12,
  quietPriority: 1,
  busyHours: 12,
  busyPriority: 0.2,
  amountKind: "data",
  objects: 14_600_000,
  data: 100,
  dataUnit: "TB",
  window: 12,
  priority: 0.2,
  chunkMB: DEFAULT_CHUNK_MB,
  rate: DEFAULT_FRAGMENT_RATE,
};

export function shapeOf(q: DeletionQuery): Shape {
  return {
    objBytes: objectBytes(q.objSize, q.objUnit),
    protection: q.protection === "ec" ? { kind: "ec", k: q.k, m: q.m } : { kind: "rf", copies: q.copies },
    chunkMB: q.chunkMB,
    rate: q.rate,
  };
}

export function objectsToDelete(q: DeletionQuery): number {
  return q.amountKind === "objects" ? Math.max(0, Math.floor(q.objects)) : objectsInData(q.data, q.dataUnit, objectBytes(q.objSize, q.objUnit));
}

const KEYS: [keyof DeletionQuery, string][] = [
  ["mode", "mode"],
  ["objSize", "os"],
  ["objUnit", "ou"],
  ["protection", "p"],
  ["k", "k"],
  ["m", "m"],
  ["copies", "rf"],
  ["nodes", "n"],
  ["quietHours", "qh"],
  ["quietPriority", "qp"],
  ["busyHours", "bh"],
  ["busyPriority", "bp"],
  ["amountKind", "ak"],
  ["objects", "obj"],
  ["data", "d"],
  ["dataUnit", "du"],
  ["window", "w"],
  ["priority", "pr"],
  ["chunkMB", "cm"],
  ["rate", "r"],
];

/** Only the values that differ from the defaults, so links stay short. */
export function deletionQueryToSearch(q: DeletionQuery): string {
  const p = new URLSearchParams();
  for (const [key, param] of KEYS) if (q[key] !== DEFAULT_DELETION_QUERY[key]) p.set(param, String(q[key]));
  return p.toString();
}

type Params = { [key: string]: string | string[] | undefined };

export function deletionQueryFromParams(sp: Params): DeletionQuery {
  const q = { ...DEFAULT_DELETION_QUERY };
  const get = (name: string) => {
    const v = sp[name];
    return typeof v === "string" ? v : undefined;
  };
  const num = (name: string, min: number, max: number, int = false): number | undefined => {
    const raw = get(name);
    if (raw === undefined) return undefined;
    const n = Number(raw);
    if (!Number.isFinite(n) || n < min || n > max) return undefined;
    return int ? Math.floor(n) : n;
  };
  const pick = <T extends string>(name: string, allowed: readonly T[]): T | undefined => {
    const v = get(name);
    return allowed.includes(v as T) ? (v as T) : undefined;
  };
  const prio = (name: string) => {
    const v = num(name, 0.01, 1);
    return v === undefined ? undefined : v;
  };

  q.mode = pick("mode", ["rate", "nodes"] as const) ?? q.mode;
  q.objSize = num("os", 0, 1e9) ?? q.objSize;
  q.objUnit = pick("ou", ["KB", "MB", "GB"] as const) ?? q.objUnit;
  q.protection = pick("p", ["ec", "rf"] as const) ?? q.protection;
  q.k = num("k", 1, 32, true) ?? q.k;
  q.m = num("m", 1, 16, true) ?? q.m;
  q.copies = num("rf", 1, 8, true) ?? q.copies;
  q.nodes = num("n", 0, 10_000, true) ?? q.nodes;
  q.quietHours = num("qh", 0, 24) ?? q.quietHours;
  q.quietPriority = prio("qp") ?? q.quietPriority;
  q.busyHours = num("bh", 0, 24) ?? q.busyHours;
  q.busyPriority = prio("bp") ?? q.busyPriority;
  q.amountKind = pick("ak", ["objects", "data"] as const) ?? q.amountKind;
  q.objects = num("obj", 0, 1e15, true) ?? q.objects;
  q.data = num("d", 0, 1e9) ?? q.data;
  q.dataUnit = pick("du", ["TB", "PB", "TiB", "PiB"] as const) ?? q.dataUnit;
  q.window = num("w", 0.1, 24 * 365) ?? q.window;
  q.priority = prio("pr") ?? q.priority;
  q.chunkMB = num("cm", 0.1, 1024) ?? q.chunkMB;
  q.rate = num("r", 1, 100_000) ?? q.rate;
  return q;
}

// ── words ───────────────────────────────────────────────────────────────────

export function pct(p: number): string {
  return `${Math.round(p * 100)}%`;
}

/** 1,234,567 → "1.23 million"; small numbers stay whole. */
export function countWords(n: number): string {
  if (!Number.isFinite(n)) return "∞";
  const abs = Math.abs(n);
  const short = (v: number) => (v >= 100 ? Math.round(v).toString() : v >= 10 ? v.toFixed(1) : v.toFixed(2)).replace(/\.0+$|(\.\d*?)0+$/, "$1");
  if (abs >= 1e12) return `${short(n / 1e12)} trillion`;
  if (abs >= 1e9) return `${short(n / 1e9)} billion`;
  if (abs >= 1e6) return `${short(n / 1e6)} million`;
  return Math.round(n).toLocaleString("en-US");
}

export function protectionLabel(p: Protection): string {
  return p.kind === "ec" ? `erasure coding ${p.k}+${p.m}` : `${p.copies} ${p.copies === 1 ? "copy" : "copies"}`;
}
