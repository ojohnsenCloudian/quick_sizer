"use client";

import { createContext, useContext } from "react";
import { DEFAULT_FLAGS, type FeatureFlags } from "@/lib/feature-list";

const FeatureFlagsContext = createContext<FeatureFlags>(DEFAULT_FLAGS);

export function FeatureFlagsProvider({ flags, children }: { flags: FeatureFlags; children: React.ReactNode }) {
  return <FeatureFlagsContext.Provider value={flags}>{children}</FeatureFlagsContext.Provider>;
}

/** Which calculators are switched on, as set in /admin. */
export function useFeatures(): FeatureFlags {
  return useContext(FeatureFlagsContext);
}
