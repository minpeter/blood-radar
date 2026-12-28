import { useEffect, useMemo, useSyncExternalStore } from "react";
import { coreDataset } from "./catalogClient";
import type { LiveSnapshot } from "./types";
import { formatRelativeAge } from "../lib/format";
import { mergeLiveSnapshot } from "../lib/liveMerge";

const STALE_TIME_MS = 1000 * 60 * 5;

interface LiveStoreState {
  snapshot: LiveSnapshot | null;
  isSyncing: boolean;
  fetchedAt: number;
}

let state: LiveStoreState = {
  snapshot: null,
  isSyncing: false,
  fetchedAt: 0,
};

let inFlight: Promise<LiveSnapshot | null> | null = null;
const listeners = new Set<() => void>();

function emit() {
  for (const listener of listeners) listener();
}

function setState(patch: Partial<LiveStoreState>) {
  state = { ...state, ...patch };
  emit();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function getSnapshot() {
  return state;
}

async function fetchLiveSnapshot(): Promise<LiveSnapshot> {
  const res = await fetch("/api/live", {
    headers: { Accept: "application/json" },
  });
  if (!res.ok) {
    throw new Error(`/api/live ${res.status}`);
  }
  const contentType = res.headers.get("content-type") || "";
  if (!contentType.includes("application/json")) {
    throw new Error("Non-JSON /api/live response");
  }
  const data = (await res.json()) as LiveSnapshot;
  if (!data || data.version !== 1 || !data.repos) {
    throw new Error("Invalid live snapshot payload");
  }
  return data;
}

export function ensureLiveSnapshot(nowMs = Date.now()): Promise<LiveSnapshot | null> {
  if (state.fetchedAt > 0 && nowMs - state.fetchedAt < STALE_TIME_MS) {
    return Promise.resolve(state.snapshot);
  }
  if (inFlight) return inFlight;

  setState({ isSyncing: true });
  inFlight = fetchLiveSnapshot()
    .then((data) => {
      setState({
        snapshot: data,
        isSyncing: false,
        fetchedAt: Date.now(),
      });
      return data;
    })
    .catch(() => {
      setState({
        isSyncing: false,
        fetchedAt: Date.now(),
      });
      return state.snapshot;
    })
    .finally(() => {
      inFlight = null;
    });

  return inFlight;
}

export function resetLiveStoreForTest() {
  inFlight = null;
  state = {
    snapshot: null,
    isSyncing: false,
    fetchedAt: 0,
  };
  emit();
}

export function useBloodDataset() {
  const store = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);

  useEffect(() => {
    void ensureLiveSnapshot();
  }, []);

  const liveSnapshot = store.snapshot;

  const merged = useMemo(
    () => mergeLiveSnapshot(coreDataset, liveSnapshot),
    [liveSnapshot],
  );

  const syncedAt = liveSnapshot?.syncedAt || null;
  const syncedAgo = syncedAt ? formatRelativeAge(syncedAt) : null;

  return {
    dataset: merged.dataset,
    liveSnapshot,
    liveChangeCount: merged.liveChangeCount,
    isLiveSynced: Boolean(liveSnapshot),
    isSyncing: store.isSyncing,
    syncedAt,
    syncedAgo,
  };
}
