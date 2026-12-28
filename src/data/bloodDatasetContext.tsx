import { createContext, useContext } from "react";
import type { BloodDataset, BuilderProfile, LiveSnapshot } from "./types";

export interface BloodDatasetContextValue {
  dataset: BloodDataset;
  builderMap: Map<string, BuilderProfile>;
  liveSnapshot: LiveSnapshot | null;
  liveChangeCount: number;
  isLiveSynced: boolean;
  isSyncing: boolean;
  syncedAt: string | null;
  syncedAgo: string | null;
}

const BloodDatasetContext = createContext<BloodDatasetContextValue | null>(
  null,
);

export const BloodDatasetProvider = BloodDatasetContext.Provider;

export function useBloodDatasetContext(): BloodDatasetContextValue {
  const ctx = useContext(BloodDatasetContext);
  if (!ctx) {
    throw new Error(
      "useBloodDatasetContext must be used within BloodDatasetProvider",
    );
  }
  return ctx;
}
