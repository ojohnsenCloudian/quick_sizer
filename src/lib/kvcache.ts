// KV-cache S3 workload model: the S3 load a GPU inference deployment using KV-cache offload
// (LMCache) puts on the HyperStore S3 front end. Ported unchanged from the "KV-cache S3 workload
// explorer" (KV-cache sizer v2, 13 Dec 2026), fitted to the W-programme runs at the Boston lab:
// one six-GPU server (RTX PRO 6000), HyperStore 8.2.6.6, LMCache 0.5.5.

export const REF_SCORE = 3725;

const PAR = {
  a1: 4.089e-4,
  a2: 4.635e-9,
  i0: 0.04433,
  i1: 5.796e-7,
  h0: 0.3,
  R: { RDMA: 7.25, TCP: 1.0 },
  wsync: 0.574,
  fp8: 1.13,
} as const;

/** Batching gain against requests in flight per GPU (log-interpolated). */
const BN: [number, number][] = [
  [0.5, 1.0],
  [1, 1.775],
  [2, 2.959],
  [4, 4.145],
  [8, 4.198],
];

const TPF: Record<TensorParallel, number> = { 1: 0.836, 2: 1.0, 4: 0.757, 8: 0.757 };

export type ModelName = "Llama-3.3-70B" | "Qwen3-235B-A22B" | "Llama-3.1-405B";
export type Transport = "RDMA" | "TCP";
export type TensorParallel = 1 | 2 | 4 | 8;
export type ChunkSize = 64 | 128 | 256 | 512 | 1024;

interface ModelSpec {
  /** KV bytes per token per layer group, KiB (BF16). */
  B: number;
  /** Tensor parallelism the model was measured at. */
  tp: TensorParallel;
  ka: number;
  ki: number;
  k: number;
  /** KV-cache token capacity of the tested card, where measured. */
  kv?: number;
}

export const MODELS: Record<ModelName, ModelSpec> = {
  "Llama-3.3-70B": { B: 320, tp: 2, ka: 1, ki: 1, k: 1, kv: 367136 },
  "Qwen3-235B-A22B": { B: 188, tp: 4, ka: 1.517, ki: 1.011, k: 1.059 },
  "Llama-3.1-405B": { B: 504, tp: 4, ka: 8.654, ki: 2.101, k: 1, kv: 326672 },
};
export const MODEL_NAMES = Object.keys(MODELS) as ModelName[];

const S3: Record<Transport, { gf: number; gm: number; pf: number; pm: number; lf: number; cap: number }> = {
  RDMA: { gf: 4.4, gm: 0.827, pf: 8.8, pm: 3.868, lf: 1.9, cap: 31.0 },
  TCP: { gf: 0, gm: 2.59, pf: 0, pm: 8.76, lf: 3.2, cap: 9.7 },
};

/** Warm restore rate measured at Boston, GB/s per GPU. */
export const WARM_RESTORE: Record<Transport, number> = { RDMA: PAR.R.RDMA, TCP: PAR.R.TCP };

/** Highest per-GPU rates measured at Boston, GB/s. */
export const MEASURED_MAX = { read: 2.0, write: 0.46 };
export const MAX_IN_FLIGHT_PER_GPU = 16;

function bgain(n: number): number {
  const x = Math.min(Math.max(n, 0.5), 8);
  for (let j = 0; j < BN.length - 1; j++) {
    const [x0, y0] = BN[j];
    const [x1, y1] = BN[j + 1];
    if (x <= x1) return y0 + ((y1 - y0) * Math.log(x / x0)) / Math.log(x1 / x0);
  }
  return BN[BN.length - 1][1];
}

export interface KvInput {
  model: ModelName;
  gpus: number;
  /** MLPerf Llama 2 70B Offline, tokens/s for one GPU. */
  score: number;
  /** Restore rate from HyperStore, GB/s per GPU (recompute comparison only). */
  rr: number;
  /** Prompt length, tokens. */
  L: number;
  /** Output length, tokens. */
  out: number;
  /** Cache hit rate, %. */
  hit: number;
  /** Requests in flight per GPU. */
  n: number;
  tr: Transport;
  tp: TensorParallel;
  chunk: ChunkSize;
  fp8: boolean;
  sync: boolean;
}

export const BASELINE: KvInput = {
  model: "Llama-3.3-70B",
  gpus: 6,
  score: 3725,
  rr: 7.25,
  L: 32768,
  out: 256,
  hit: 80,
  n: 2,
  tr: "RDMA",
  tp: 2,
  chunk: 256,
  fp8: false,
  sync: false,
};

export const GPU_PRESETS: { name: string; score: number; note?: "tested" | "estimate" }[] = [
  { name: "RTX PRO 6000", score: 3725, note: "tested" },
  { name: "B200", score: 12650 },
  { name: "B300", score: 14150 },
  { name: "Rubin", score: 29000, note: "estimate" },
];

export const RANGE = {
  gpus: { min: 1, max: 72, step: 1 },
  score: { min: 2000, max: 32000, step: 25 },
  L: { min: 4096, max: 131072, step: 1024 },
  out: { min: 16, max: 8192, step: 16 },
  hit: { min: 0, max: 100, step: 1 },
  n: { min: 0.5, max: 8, step: 0.5 },
  rr: { min: 0.1, max: 10, step: 0.05 },
} as const;

/** The workload for one setting. `R` overrides the restore rate (used for the recompute comparison only). */
export function kvWorkload(p: KvInput & { R?: number }) {
  const m = MODELS[p.model];
  const s = p.hit / 100;
  const { L, out, tp, gpus } = p;
  const g = p.score / REF_SCORE;
  const Bk = m.B * (p.fp8 ? 0.5 : 1);
  const obj = (p.chunk * Bk) / tp / 1024;
  const objs = Math.ceil(L / p.chunk) * tp;
  const gbr = (L * Bk * 1024) / 1e9;
  const a = m.ka * (PAR.a1 * L + PAR.a2 * L * L);
  const i = m.ki * (PAR.i0 + PAR.i1 * L);
  const R = p.R || PAR.R[p.tr];
  const load = s * (PAR.h0 + gbr / R);
  let cap: number | null = null;
  if (m.kv && tp === m.tp && !p.fp8) cap = Math.max(1, Math.floor(m.kv / (L + out))) / tp;
  const n = cap ? Math.min(p.n, cap) : p.n;
  const T = ((1 - s) * a + (out * i) / bgain(n)) / g + load / bgain(n) + (p.sync ? ((1 - s) * gbr) / PAR.wsync : 0);
  const eff = ((m.k * TPF[tp]) / TPF[m.tp]) * (p.fp8 ? PAR.fp8 : 1);
  const q = eff / T;
  const Q = q * gpus;
  const c = S3[p.tr];
  const get = Q * objs * s;
  const put = Q * objs * (1 - s);
  const head = get + Q * (1 - s) * Math.min(16, Math.ceil(+(L / p.chunk).toFixed(6))) * tp;
  const rd = Q * gbr * s;
  const wr = Q * gbr * (1 - s);
  const burst = rd > 0 ? Math.min(c.cap, 5 * gbr) : 0;
  const W = gpus / tp;
  const w1 = 1.5 * g * (p.fp8 ? 0.5 : 1);
  const wpk = wr > 0 ? Math.max(wr, Math.min(W * w1, wr + w1 * Math.sqrt(W))) : 0;
  const ifm = Math.min(MAX_IN_FLIGHT_PER_GPU * gpus, ((get * (c.gf + c.gm * obj) + put * (c.pf + c.pm * obj)) / 1000) * c.lf);
  const if99 = MAX_IN_FLIGHT_PER_GPU * gpus;
  const tRec = a / g / eff / tp;
  const tRes = (PAR.h0 + gbr / R) / eff / tp;
  const rBreak = a / g > PAR.h0 ? gbr / (a / g - PAR.h0) : Infinity;
  return { tRec, tRes, rBreak, cap, nUsed: n, g, q, Q, obj, objs, gbr, get, put, head, tot: get + put + head, rd, wr, burst, wpk, ifm, if99 };
}

export type KvWorkload = ReturnType<typeof kvWorkload>;

/** Settings outside what was measured at Boston; empty when the result is within the tested range. */
export function extrapolations(p: KvInput, r: KvWorkload): string[] {
  const m = MODELS[p.model];
  const ext: string[] = [];
  if (p.score !== REF_SCORE) ext.push("a GPU other than the RTX PRO 6000 (rate scaled by benchmark score)");
  if (p.gpus > 6) ext.push("more than six GPUs");
  if (p.out < 64 || p.out > 1024) ext.push("output length outside the 64 to 1,024 tokens tested");
  if (r.rd / p.gpus > MEASURED_MAX.read) ext.push("more than 2.0 GB/s read per GPU");
  if (r.ifm >= r.if99) ext.push("S3 requests in flight at the client limit of 16 per GPU, which would hold the GPUs back");
  if (r.wr / p.gpus > MEASURED_MAX.write) ext.push("more than 0.46 GB/s written per GPU");
  if (p.tp === 8) ext.push("TP8 (placeholder factor)");
  if (p.tp !== m.tp && p.model !== "Llama-3.3-70B") ext.push(`this model at TP${p.tp}`);
  if (p.fp8 && p.model !== "Llama-3.3-70B") ext.push("FP8 KV on this model");
  return ext;
}

// ── sweeps ──────────────────────────────────────────────────────────────────

export type SweepKey = "hit" | "L" | "out" | "n" | "gpus" | "score";

const nf = (v: number, d: number) => v.toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d });
export const kTok = (v: number) => (v % 1024 === 0 ? `${v / 1024}K` : `${nf(v / 1024, 1)}K`);

export const SWEEPS: Record<SweepKey, { label: string; name: string; min: number; max: number; n: number; fmt: (v: number) => string }> = {
  hit: { label: "Hit rate", name: "cache hit rate", min: 0, max: 100, n: 51, fmt: (v) => `${Math.round(v)}%` },
  L: { label: "Prompt length", name: "prompt length", min: 4096, max: 131072, n: 63, fmt: (v) => kTok(Math.round(v)) },
  out: { label: "Output length", name: "output length", min: 16, max: 8192, n: 65, fmt: (v) => nf(Math.round(v), 0) },
  n: { label: "In flight", name: "requests in flight per GPU", min: 0.5, max: 8, n: 31, fmt: (v) => nf(v, v % 1 ? 1 : 0) },
  gpus: { label: "GPUs", name: "number of GPUs", min: 1, max: 72, n: 72, fmt: (v) => nf(Math.round(v), 0) },
  score: { label: "GPU score", name: "GPU benchmark score", min: 2000, max: 32000, n: 76, fmt: (v) => nf(Math.round(v), 0) },
};

/** The workload across one input, everything else held. `marker` is the point nearest the current setting. */
export function sweep(p: KvInput, key: SweepKey) {
  const cfg = SWEEPS[key];
  const points: { x: number; label: string; r: KvWorkload }[] = [];
  for (let j = 0; j < cfg.n; j++) {
    let x = cfg.min + ((cfg.max - cfg.min) * j) / (cfg.n - 1);
    if (key === "gpus" || key === "hit") x = Math.round(x);
    if (key === "L") x = Math.round(x / 1024) * 1024;
    if (key === "out") x = Math.round(x / 16) * 16 || 16;
    points.push({ x, label: cfg.fmt(x), r: kvWorkload({ ...p, [key]: x }) });
  }
  const cur = p[key];
  let marker = 0;
  points.forEach((pt, j) => {
    if (Math.abs(pt.x - cur) < Math.abs(points[marker].x - cur)) marker = j;
  });
  return { points, marker };
}

/** Restore and recompute time across prompt length, at the chosen restore rate. */
export function restoreSweep(p: KvInput) {
  const points: { L: number; tRec: number; tRes: number }[] = [];
  for (let L = 4096; L <= 131072; L += 2048) {
    const o = kvWorkload({ ...p, L, R: p.rr });
    points.push({ L, tRec: o.tRec, tRes: o.tRes });
  }
  let marker = 0;
  points.forEach((pt, j) => {
    if (Math.abs(pt.L - p.L) < Math.abs(points[marker].L - p.L)) marker = j;
  });
  return { points, marker };
}

// ── shareable URL state ─────────────────────────────────────────────────────

export type KvView = "load" | "whatif" | "recompute" | "figures";
const VIEW_KEYS: KvView[] = ["load", "whatif", "recompute", "figures"];

const clampTo = (v: number, r: { min: number; max: number }) => Math.min(r.max, Math.max(r.min, v));

export function inputToSearch(p: KvInput, sweepKey: SweepKey, view: KvView = "load"): string {
  const q = new URLSearchParams();
  const d = BASELINE;
  if (p.model !== d.model) q.set("model", p.model);
  (["gpus", "score", "rr", "L", "out", "hit", "n", "tp", "chunk"] as const).forEach((k) => {
    if (p[k] !== d[k]) q.set(k, String(p[k]));
  });
  if (p.tr !== d.tr) q.set("tr", p.tr);
  if (p.fp8) q.set("fp8", "1");
  if (p.sync) q.set("sync", "1");
  if (sweepKey !== "hit") q.set("sweep", sweepKey);
  if (view !== "load") q.set("view", view);
  return q.toString();
}

type Params = { [key: string]: string | string[] | undefined };

export function inputFromParams(sp: Params): { input: KvInput; sweep: SweepKey; view: KvView } {
  const get = (k: string) => {
    const v = sp[k];
    return Array.isArray(v) ? v[0] : v;
  };
  const num = (k: keyof typeof RANGE) => {
    const n = Number(get(k));
    return Number.isFinite(n) && get(k) != null ? clampTo(n, RANGE[k]) : BASELINE[k];
  };
  const model = MODEL_NAMES.includes(get("model") as ModelName) ? (get("model") as ModelName) : BASELINE.model;
  const tpRaw = Number(get("tp"));
  const tp = ([1, 2, 4, 8] as const).find((v) => v === tpRaw) ?? MODELS[model].tp;
  const chunkRaw = Number(get("chunk"));
  const chunk = ([64, 128, 256, 512, 1024] as const).find((v) => v === chunkRaw) ?? BASELINE.chunk;
  const tr: Transport = get("tr") === "TCP" ? "TCP" : "RDMA";
  const sweepKey = (Object.keys(SWEEPS) as SweepKey[]).find((k) => k === get("sweep")) ?? "hit";
  const view = VIEW_KEYS.find((k) => k === get("view")) ?? "load";
  return {
    input: {
      model,
      gpus: Math.round(num("gpus")),
      score: num("score"),
      rr: get("rr") != null ? num("rr") : WARM_RESTORE[tr],
      L: num("L"),
      out: num("out"),
      hit: Math.round(num("hit")),
      n: num("n"),
      tr,
      tp,
      chunk,
      fp8: get("fp8") === "1",
      sync: get("sync") === "1",
    },
    sweep: sweepKey,
    view,
  };
}
