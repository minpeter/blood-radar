export type ProductOpenMode =
  | { kind: "path-replace"; slug: string }
  | { kind: "query-push"; slug: string }
  | { kind: "query-replace"; slug: string };

export type ProductCloseMode =
  | { kind: "path-to-index" }
  | { kind: "history-back" }
  | { kind: "query-replace" };

export function decideProductOpenMode(params: {
  slug: string;
  currentPathSlug: string | null;
  currentEffectiveSlug: string | null;
}): ProductOpenMode {
  if (params.currentPathSlug !== null) {
    return { kind: "path-replace", slug: params.slug };
  }
  if (params.currentEffectiveSlug === null) {
    return { kind: "query-push", slug: params.slug };
  }
  return { kind: "query-replace", slug: params.slug };
}

export function canPopTrackedDrawerEntry(params: {
  pushedFromIndex: number | null;
  currentHistoryIndex: number | null;
  pushedPathname: string | null;
  currentPathname: string;
}): boolean {
  if (params.pushedFromIndex === null || params.currentHistoryIndex === null) {
    return false;
  }
  if (params.pushedPathname !== params.currentPathname) {
    return false;
  }
  return params.currentHistoryIndex === params.pushedFromIndex + 1;
}

export function decideProductCloseMode(params: {
  currentPathSlug: string | null;
  canPopDrawerHistory: boolean;
}): ProductCloseMode {
  if (params.currentPathSlug !== null) {
    return { kind: "path-to-index" };
  }
  if (params.canPopDrawerHistory) {
    return { kind: "history-back" };
  }
  return { kind: "query-replace" };
}
