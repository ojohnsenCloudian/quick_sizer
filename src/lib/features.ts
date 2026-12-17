import { cache } from "react";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { prisma } from "@/lib/db";
import { betaRowKey, DEFAULT_BETA, DEFAULT_FLAGS, type BetaFlags, type BetaKey, type FeatureFlags, type FeatureKey } from "@/lib/feature-list";
import { DEFAULT_PERF_MODE, type PerfMode } from "@/lib/performance";

/** Row key for the performance scaling switch: enabled = scale writes by the protection policy. */
const PERF_KEY = "perf_by_policy";

/** Every stored switch, read once per request and never at build time. */
const readRows = cache(async (): Promise<Map<string, boolean>> => {
  await connection();
  try {
    return new Map((await prisma.feature.findMany()).map((r) => [r.key, r.enabled]));
  } catch (e) {
    // A missing table (migration not yet run) falls back to the defaults rather than taking the site down.
    console.error("Feature flags unavailable, using defaults:", e);
    return new Map();
  }
});

/** Current on/off state of every switchable calculator. */
export async function getFeatureFlags(): Promise<FeatureFlags> {
  const rows = await readRows();
  const flags = { ...DEFAULT_FLAGS };
  for (const key of Object.keys(flags) as FeatureKey[]) {
    const v = rows.get(key);
    if (v !== undefined) flags[key] = v;
  }
  return flags;
}

/** Which calculators carry a "Beta" badge. */
export async function getBetaFlags(): Promise<BetaFlags> {
  const rows = await readRows();
  const beta = { ...DEFAULT_BETA };
  for (const key of Object.keys(beta) as BetaKey[]) {
    const v = rows.get(betaRowKey(key));
    if (v !== undefined) beta[key] = v;
  }
  return beta;
}

/** How throughput estimates are scaled: figures as measured, or writes divided by the policy's overhead. */
export async function getPerfMode(): Promise<PerfMode> {
  const v = (await readRows()).get(PERF_KEY);
  return v === undefined ? DEFAULT_PERF_MODE : v ? "policy" : "as-is";
}

export async function isFeatureEnabled(key: FeatureKey): Promise<boolean> {
  return (await getFeatureFlags())[key];
}

/** Use at the top of a route's layout or page: a switched-off calculator returns 404. */
export async function requireFeature(key: FeatureKey): Promise<void> {
  if (!(await isFeatureEnabled(key))) notFound();
}

async function setRow(key: string, enabled: boolean): Promise<void> {
  await prisma.feature.upsert({ where: { key }, create: { key, enabled }, update: { enabled } });
}

export async function setFeature(key: FeatureKey, enabled: boolean): Promise<void> {
  await setRow(key, enabled);
}

export async function setBeta(key: BetaKey, beta: boolean): Promise<void> {
  await setRow(betaRowKey(key), beta);
}

export async function setPerfMode(mode: PerfMode): Promise<void> {
  await setRow(PERF_KEY, mode === "policy");
}
