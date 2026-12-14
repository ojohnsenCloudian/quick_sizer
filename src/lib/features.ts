import { cache } from "react";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { prisma } from "@/lib/db";
import { DEFAULT_FLAGS, type FeatureFlags, type FeatureKey } from "@/lib/feature-list";

/** Current on/off state of every switchable calculator. Read per request, never at build time. */
export const getFeatureFlags = cache(async (): Promise<FeatureFlags> => {
  await connection();
  const flags = { ...DEFAULT_FLAGS };
  try {
    for (const row of await prisma.feature.findMany()) {
      if (row.key in flags) flags[row.key as FeatureKey] = row.enabled;
    }
  } catch (e) {
    // A missing table (migration not yet run) falls back to the defaults rather than taking the site down.
    console.error("Feature flags unavailable, using defaults:", e);
  }
  return flags;
});

export async function isFeatureEnabled(key: FeatureKey): Promise<boolean> {
  return (await getFeatureFlags())[key];
}

/** Use at the top of a route's layout or page: a switched-off calculator returns 404. */
export async function requireFeature(key: FeatureKey): Promise<void> {
  if (!(await isFeatureEnabled(key))) notFound();
}

export async function setFeature(key: FeatureKey, enabled: boolean): Promise<void> {
  await prisma.feature.upsert({ where: { key }, create: { key, enabled }, update: { enabled } });
}
