"use client";

import { createContext, useContext } from "react";
import { DEFAULT_FLAGS, type FeatureFlags } from "@/lib/feature-list";
import { DEFAULT_PERF_MODE, type PerfMode } from "@/lib/performance";

interface AppSettings {
  flags: FeatureFlags;
  perfMode: PerfMode;
}

const SettingsContext = createContext<AppSettings>({ flags: DEFAULT_FLAGS, perfMode: DEFAULT_PERF_MODE });

/** Settings chosen in /admin, read per request in the root layout. */
export function FeatureFlagsProvider({ flags, perfMode, children }: AppSettings & { children: React.ReactNode }) {
  return <SettingsContext.Provider value={{ flags, perfMode }}>{children}</SettingsContext.Provider>;
}

/** Which calculators are switched on. */
export function useFeatures(): FeatureFlags {
  return useContext(SettingsContext).flags;
}

/** How throughput estimates are scaled. */
export function usePerfMode(): PerfMode {
  return useContext(SettingsContext).perfMode;
}
