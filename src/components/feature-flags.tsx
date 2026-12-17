"use client";

import { createContext, useContext } from "react";
import { DEFAULT_BETA, DEFAULT_FLAGS, isPathBeta, type BetaFlags, type FeatureFlags } from "@/lib/feature-list";
import { DEFAULT_PERF_MODE, type PerfMode } from "@/lib/performance";

interface AppSettings {
  flags: FeatureFlags;
  beta: BetaFlags;
  perfMode: PerfMode;
}

const SettingsContext = createContext<AppSettings>({ flags: DEFAULT_FLAGS, beta: DEFAULT_BETA, perfMode: DEFAULT_PERF_MODE });

/** Settings chosen in /admin, read per request in the root layout. */
export function FeatureFlagsProvider({ flags, beta, perfMode, children }: AppSettings & { children: React.ReactNode }) {
  return <SettingsContext.Provider value={{ flags, beta, perfMode }}>{children}</SettingsContext.Provider>;
}

/** Which calculators are marked as beta. */
export function useBeta(): BetaFlags {
  return useContext(SettingsContext).beta;
}

/** Whether the calculator behind a link is marked as beta. */
export function useIsBeta(): (href: string) => boolean {
  const beta = useBeta();
  return (href) => isPathBeta(beta, href);
}

/** Which calculators are switched on. */
export function useFeatures(): FeatureFlags {
  return useContext(SettingsContext).flags;
}

/** How throughput estimates are scaled. */
export function usePerfMode(): PerfMode {
  return useContext(SettingsContext).perfMode;
}
