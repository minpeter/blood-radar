import { useEffect, useSyncExternalStore } from "react";
import rawCore from "./client/core.json";
import {
  decodeCoreCatalog,
  decodeDispatches,
  hydrateBuildersWithExtra,
  type CompactBuildersExtraMap,
  type CompactCoreCatalog,
  type CompactDispatch,
} from "./compactTypes";
import type {
  BuilderProfile,
  DispatchItem,
  EcosystemPulse,
  ProjectDossierMap,
  StackLayer,
} from "./types";

const decodedCore = decodeCoreCatalog(rawCore as CompactCoreCatalog);

export const coreDataset = decodedCore.dataset;
export const coreDispatchCountByBuilder = decodedCore.dispatchCountByBuilder;
export const coreStackLayersCount = decodedCore.stackLayersCount;

const coreBuilderMap = new Map<string, BuilderProfile>();
for (const b of coreDataset.builders) {
  coreBuilderMap.set(b.handle.toLowerCase(), b);
}

function createLazySliceStore<T>(loader: () => Promise<T>) {
  let value: T | null = null;
  let promise: Promise<T> | null = null;
  const listeners = new Set<() => void>();

  const notify = () => {
    for (const listener of listeners) listener();
  };

  const load = (): Promise<T> => {
    if (value !== null) return Promise.resolve(value);
    if (!promise) {
      promise = loader()
        .then((res) => {
          value = res;
          notify();
          return res;
        })
        .catch((err) => {
          promise = null;
          throw err;
        });
    }
    return promise;
  };

  const subscribe = (listener: () => void) => {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  };

  const getSnapshot = () => value;

  return { load, subscribe, getSnapshot };
}

const dispatchesStore = createLazySliceStore<DispatchItem[]>(async () => {
  const mod = await import("./client/dispatches.json");
  return decodeDispatches(mod.default as CompactDispatch[], coreBuilderMap);
});

const buildersExtraStore = createLazySliceStore<CompactBuildersExtraMap>(
  async () => {
    const mod = await import("./client/builders-extra.json");
    return mod.default as CompactBuildersExtraMap;
  },
);

const pulseStore = createLazySliceStore<EcosystemPulse>(async () => {
  const mod = await import("./client/pulse.json");
  return mod.default as EcosystemPulse;
});

const stackStore = createLazySliceStore<StackLayer[]>(async () => {
  const mod = await import("./client/stack.json");
  return mod.default as StackLayer[];
});

const dossiersStore = createLazySliceStore<ProjectDossierMap>(async () => {
  const mod = await import("./client/dossiers.json");
  return mod.default as ProjectDossierMap;
});

export const loadDispatches = dispatchesStore.load;
export const loadBuildersExtra = buildersExtraStore.load;
export const loadPulseDetail = pulseStore.load;
export const loadStackLayers = stackStore.load;
export const loadDossiers = dossiersStore.load;

const EMPTY_DISPATCHES: DispatchItem[] = [];
const EMPTY_STACK: StackLayer[] = [];
const EMPTY_DOSSIERS: ProjectDossierMap = {};

export function useDispatches(enabled = true): {
  dispatches: DispatchItem[];
  loaded: boolean;
} {
  const data = useSyncExternalStore(
    dispatchesStore.subscribe,
    dispatchesStore.getSnapshot,
    dispatchesStore.getSnapshot,
  );
  useEffect(() => {
    if (enabled && data === null) {
      void dispatchesStore.load();
    }
  }, [enabled, data]);
  return {
    dispatches: data ?? EMPTY_DISPATCHES,
    loaded: data !== null,
  };
}

export function useBuildersExtra(enabled = true): {
  extra: CompactBuildersExtraMap | null;
  loaded: boolean;
} {
  const data = useSyncExternalStore(
    buildersExtraStore.subscribe,
    buildersExtraStore.getSnapshot,
    buildersExtraStore.getSnapshot,
  );
  useEffect(() => {
    if (enabled && data === null) {
      void buildersExtraStore.load();
    }
  }, [enabled, data]);
  return {
    extra: data,
    loaded: data !== null,
  };
}

export function usePulseDetail(enabled = true): {
  pulse: EcosystemPulse | null;
  loaded: boolean;
} {
  const data = useSyncExternalStore(
    pulseStore.subscribe,
    pulseStore.getSnapshot,
    pulseStore.getSnapshot,
  );
  useEffect(() => {
    if (enabled && data === null) {
      void pulseStore.load();
    }
  }, [enabled, data]);
  return {
    pulse: data,
    loaded: data !== null,
  };
}

export function useStackLayers(enabled = true): {
  stackLayers: StackLayer[];
  loaded: boolean;
} {
  const data = useSyncExternalStore(
    stackStore.subscribe,
    stackStore.getSnapshot,
    stackStore.getSnapshot,
  );
  useEffect(() => {
    if (enabled && data === null) {
      void stackStore.load();
    }
  }, [enabled, data]);
  return {
    stackLayers: data ?? EMPTY_STACK,
    loaded: data !== null,
  };
}

export function useDossiers(enabled = true): {
  dossiers: ProjectDossierMap;
  loaded: boolean;
} {
  const data = useSyncExternalStore(
    dossiersStore.subscribe,
    dossiersStore.getSnapshot,
    dossiersStore.getSnapshot,
  );
  useEffect(() => {
    if (enabled && data === null) {
      void dossiersStore.load();
    }
  }, [enabled, data]);
  return {
    dossiers: data ?? EMPTY_DOSSIERS,
    loaded: data !== null,
  };
}

export { hydrateBuildersWithExtra };
