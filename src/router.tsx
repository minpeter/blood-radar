import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { ArrowUp, X } from "lucide-react";
import {
  createRootRoute,
  createRoute,
  createRouter,
  lazyRouteComponent,
  Link,
  Outlet,
  useNavigate,
  useRouter,
  useRouterState,
} from "@tanstack/react-router";
import { NuqsAdapter } from "nuqs/adapters/tanstack-router";
import { useQueryStates } from "nuqs";
import { Footer } from "./components/Footer";
import { Navbar } from "./components/Navbar";
import { BloodDatasetProvider } from "./data/bloodDatasetContext";
import { useBloodDataset } from "./data/bloodQuery";
import {
  loadBuildersExtra,
  loadDispatches,
  loadPulseDetail,
  loadStackLayers,
} from "./data/catalogClient";
import type { BuilderProfile } from "./data/types";
import {
  canPopTrackedDrawerEntry,
  decideProductCloseMode,
  decideProductOpenMode,
} from "./lib/productHistory";
import {
  ProductNavProvider,
  safeDecodeURIComponent,
} from "./lib/productNavContext";
import { itemParser } from "./lib/urlState";

const loadProjectDrawer = () =>
  import("./components/ProjectDrawer").then((m) => ({
    default: m.ProjectDrawer,
  }));
const loadCommandPalette = () =>
  import("./components/CommandPalette").then((m) => ({
    default: m.CommandPalette,
  }));
const loadShortcutsModal = () =>
  import("./components/ShortcutsModal").then((m) => ({
    default: m.ShortcutsModal,
  }));

const ProjectDrawer = lazy(loadProjectDrawer);
const CommandPalette = lazy(loadCommandPalette);
const ShortcutsModal = lazy(loadShortcutsModal);

let drawerPreloaded = false;
function preloadProjectDrawer() {
  if (drawerPreloaded) return;
  drawerPreloaded = true;
  void loadProjectDrawer();
  void loadDispatches();
}

let palettePreloaded = false;
function preloadCommandPalette() {
  if (palettePreloaded) return;
  palettePreloaded = true;
  void loadCommandPalette();
  void loadDispatches();
  void loadBuildersExtra();
}

let shortcutsPreloaded = false;
function preloadShortcutsModal() {
  if (shortcutsPreloaded) return;
  shortcutsPreloaded = true;
  void loadShortcutsModal();
}

function isTypingTarget(el: Element | null): boolean {
  if (!el) return false;
  const tag = el.tagName;
  if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return true;
  if ((el as HTMLElement).isContentEditable) return true;
  return false;
}

function NotFoundView() {
  return (
    <div className="animate-view-enter mx-auto flex min-h-[60vh] max-w-[1380px] flex-col items-start justify-center px-5 py-20 sm:px-8">
      <div className="blood-eyebrow mb-3 text-[#ff5a70]">404 · Not Found</div>
      <h1 className="blood-display text-4xl text-white sm:text-6xl">
        Route not found.
      </h1>
      <p className="mt-4 max-w-md text-sm leading-relaxed text-white/66">
        That path does not exist in the Blood Index. Return to the curated
        ledger or explore the builder constellation graph.
      </p>
      <div className="mt-8 flex flex-wrap items-center gap-4 text-xs">
        <Link
          to="/"
          className="border border-[#dc1f3a] bg-[#dc1f3a] px-4 py-2.5 font-medium text-white transition-colors hover:bg-[#c51a33]"
        >
          Back to Index
        </Link>
        <Link
          to="/graph"
          className="border border-white/[0.16] px-4 py-2.5 text-white/75 transition-colors hover:border-white/40 hover:text-white"
        >
          Open Constellation Graph
        </Link>
      </div>
    </div>
  );
}

function RouteErrorView({ error }: { error: unknown }) {
  const message =
    error instanceof Error ? error.message : "An unexpected error occurred.";
  return (
    <div className="animate-view-enter mx-auto flex min-h-[60vh] max-w-[1380px] flex-col items-start justify-center px-5 py-20 sm:px-8">
      <div className="blood-eyebrow mb-3 text-[#ff5a70]">Runtime Error</div>
      <h1 className="blood-display text-4xl text-white sm:text-5xl">
        Something went wrong.
      </h1>
      <p className="mt-4 max-w-lg font-mono-tech text-xs leading-relaxed text-white/66">
        {message}
      </p>
      <div className="mt-8 flex flex-wrap items-center gap-4 text-xs">
        <button
          type="button"
          onClick={() => window.location.reload()}
          className="cursor-pointer border border-[#dc1f3a] bg-[#dc1f3a] px-4 py-2.5 font-medium text-white transition-colors hover:bg-[#c51a33]"
        >
          Reload page
        </button>
        <Link
          to="/"
          className="border border-white/[0.16] px-4 py-2.5 text-white/75 transition-colors hover:border-white/40 hover:text-white"
        >
          Back to Index
        </Link>
      </div>
    </div>
  );
}

function RootShell() {
  const router = useRouter();
  const navigate = useNavigate();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const bloodState = useBloodDataset();
  const { dataset, isLiveSynced, syncedAgo } = bloodState;
  const [{ item: selectedSlug, product: productQuerySlug }, setProductParams] =
    useQueryStates({
      item: itemParser,
      product: itemParser,
    });

  const pathProductSlug = useMemo(() => {
    const m = pathname.match(/^\/p\/([^/]+)$/i);
    return m?.[1] ? safeDecodeURIComponent(m[1]) : null;
  }, [pathname]);

  const effectiveSlug = selectedSlug || productQuerySlug || pathProductSlug;
  const pushedDrawerOriginRef = useRef<{
    index: number;
    pathname: string;
  } | null>(null);

  useEffect(() => {
    if (!effectiveSlug) {
      pushedDrawerOriginRef.current = null;
    }
  }, [effectiveSlug]);

  const openProduct = useCallback(
    (slug: string) => {
      const mode = decideProductOpenMode({
        slug,
        currentPathSlug: pathProductSlug,
        currentEffectiveSlug: effectiveSlug,
      });

      if (mode.kind === "path-replace") {
        navigate({
          to: "/p/$slug",
          params: { slug: mode.slug },
          search: (prev: Record<string, unknown>) => ({
            ...prev,
            item: undefined,
            product: undefined,
          }),
          replace: true,
        });
        return;
      }

      if (mode.kind === "query-push") {
        const currentIndex = router.history.location.state.__TSR_index ?? 0;
        pushedDrawerOriginRef.current = {
          index: currentIndex,
          pathname,
        };
        setProductParams(
          { item: mode.slug, product: null },
          { history: "push", scroll: false },
        );
        return;
      }

      setProductParams(
        { item: mode.slug, product: null },
        { history: "replace", scroll: false },
      );
    },
    [pathProductSlug, effectiveSlug, pathname, router, navigate, setProductParams],
  );

  const closeProduct = useCallback(() => {
    const origin = pushedDrawerOriginRef.current;
    const currentIndex = router.history.location.state.__TSR_index ?? null;
    const canPop = canPopTrackedDrawerEntry({
      pushedFromIndex: origin?.index ?? null,
      currentHistoryIndex: currentIndex,
      pushedPathname: origin?.pathname ?? null,
      currentPathname: pathname,
    });
    const mode = decideProductCloseMode({
      currentPathSlug: pathProductSlug,
      canPopDrawerHistory: canPop,
    });

    pushedDrawerOriginRef.current = null;

    if (mode.kind === "path-to-index") {
      navigate({
        to: "/",
        search: (prev: Record<string, unknown>) => ({
          ...prev,
          item: undefined,
          product: undefined,
        }),
        replace: true,
      });
      return;
    }

    if (mode.kind === "history-back") {
      router.history.back();
      return;
    }

    setProductParams(
      { item: null, product: null },
      { history: "replace", scroll: false },
    );
  }, [pathProductSlug, pathname, router, navigate, setProductParams]);

  const builderMap = useMemo(() => {
    const map = new Map<string, BuilderProfile>();
    for (const b of dataset.builders) {
      map.set(b.handle.toLowerCase(), b);
    }
    return map;
  }, [dataset.builders]);

  const datasetContextValue = useMemo(
    () => ({
      ...bloodState,
      builderMap,
    }),
    [bloodState, builderMap],
  );

  const selectedProject = useMemo(() => {
    if (!effectiveSlug) return null;
    const target = effectiveSlug.toLowerCase();
    return (
      dataset.projects.find((p) => p.slug.toLowerCase() === target) || null
    );
  }, [dataset.projects, effectiveSlug]);

  const missingProjectSlug =
    effectiveSlug && !selectedProject ? effectiveSlug : null;

  const [showTop, setShowTop] = useState(false);
  const [commandOpen, setCommandOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [drawerActivated, setDrawerActivated] = useState(Boolean(selectedProject));
  const [commandActivated, setCommandActivated] = useState(false);
  const [gChordActive, setGChordActive] = useState(false);
  const gChordTimerRef = useRef<number | null>(null);

  useEffect(() => {
    if (selectedProject && !drawerActivated) setDrawerActivated(true);
  }, [selectedProject, drawerActivated]);

  useEffect(() => {
    if (commandOpen && !commandActivated) setCommandActivated(true);
  }, [commandOpen, commandActivated]);

  useEffect(() => {
    const onScroll = () => setShowTop(window.scrollY > 720);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  // Global keyboard navigation: Cmd+K, ?, and g-chords (g i / g f / g t / g p / g s / g g)
  useEffect(() => {
    const clearChord = () => {
      if (gChordTimerRef.current) {
        window.clearTimeout(gChordTimerRef.current);
        gChordTimerRef.current = null;
      }
      setGChordActive(false);
    };

    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        clearChord();
        setShortcutsOpen(false);
        setCommandOpen((o) => !o);
        return;
      }

      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (isTypingTarget(document.activeElement)) return;
      if (commandOpen) return;

      if (e.key === "?") {
        e.preventDefault();
        clearChord();
        setShortcutsOpen((o) => !o);
        return;
      }

      if (shortcutsOpen || selectedProject) return;

      if (gChordTimerRef.current !== null) {
        const k = e.key.toLowerCase();
        const map: Record<
          string,
          "/" | "/feed" | "/team" | "/pulse" | "/stack" | "/graph"
        > = {
          i: "/",
          f: "/feed",
          t: "/team",
          p: "/pulse",
          s: "/stack",
          g: "/graph",
        };
        if (map[k]) {
          e.preventDefault();
          clearChord();
          pushedDrawerOriginRef.current = null;
          navigate({
            to: map[k],
            search: (prev: Record<string, unknown>) => ({
              ...prev,
              item: undefined,
              product: undefined,
            }),
          });
          return;
        }
        clearChord();
      }

      if (e.key === "g" && !e.shiftKey) {
        e.preventDefault();
        setGChordActive(true);
        gChordTimerRef.current = window.setTimeout(() => {
          gChordTimerRef.current = null;
          setGChordActive(false);
        }, 900);
      }
    };

    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      clearChord();
    };
  }, [commandOpen, shortcutsOpen, selectedProject, navigate]);

  const isOverlayOpen = Boolean(selectedProject || commandOpen || shortcutsOpen);
  const productNavValue = useMemo(
    () => ({
      effectiveSlug,
      isOverlayOpen,
      openProduct,
      closeProduct,
      preloadProduct: preloadProjectDrawer,
    }),
    [effectiveSlug, isOverlayOpen, openProduct, closeProduct],
  );

  return (
    <BloodDatasetProvider value={datasetContextValue}>
      <ProductNavProvider value={productNavValue}>
        <div className="flex min-h-screen flex-col bg-black text-white">
          <Navbar
            totalProjects={dataset.stats.indexedProjects}
            totalDispatches={dataset.stats.dispatchesCount}
            isLiveSynced={isLiveSynced}
            syncedAgo={syncedAgo}
            onOpenCommand={() => setCommandOpen(true)}
            onOpenShortcuts={() => setShortcutsOpen(true)}
            onPreloadCommand={preloadCommandPalette}
            onPreloadShortcuts={preloadShortcutsModal}
          />

          {missingProjectSlug && (
            <div
              role="status"
              className="border-b border-[#dc1f3a]/40 bg-[#dc1f3a]/[0.08]"
            >
              <div className="mx-auto flex max-w-[1380px] items-center justify-between gap-4 px-5 py-2.5 text-xs sm:px-8">
                <span className="font-mono-tech text-white/85">
                  Project{" "}
                  <strong className="text-[#ff5a70]">
                    /p/{missingProjectSlug}
                  </strong>{" "}
                  was not found in the indexed Blood catalog.
                </span>
                <button
                  type="button"
                  onClick={closeProduct}
                  aria-label="Dismiss missing project notice"
                  className="inline-flex shrink-0 cursor-pointer items-center gap-1 text-white/70 transition-colors hover:text-white"
                >
                  <span>Dismiss</span>
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          )}

          <main className="flex-1">
            <Outlet />
          </main>
          <Footer />

          {gChordActive && (
            <div
              aria-live="polite"
              className="fixed bottom-5 left-5 z-40 border border-[#dc1f3a]/55 bg-[#08080a]/95 px-3 py-2 font-mono-tech text-[11px] text-white/85 shadow-xl backdrop-blur-md sm:bottom-7 sm:left-7"
            >
              <span className="mr-2 border border-[#dc1f3a]/70 bg-[#dc1f3a]/15 px-1 py-0.5 text-[#ff5a70]">
                g
              </span>
              <span className="text-white/66">
                i Index · f Releases · t Builders · p Pulse · s Stack · g Graph
              </span>
            </div>
          )}

          <button
            type="button"
            onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}
            aria-label="Back to top"
            className={`fixed right-5 bottom-5 z-30 flex h-11 w-11 sm:h-9 sm:w-9 cursor-pointer items-center justify-center border border-white/[0.16] bg-black/85 text-white/65 backdrop-blur-md transition-all duration-200 hover:border-[#dc1f3a]/70 hover:text-white sm:right-7 sm:bottom-7 ${
              showTop && !selectedProject && !commandOpen && !shortcutsOpen
                ? "translate-y-0 opacity-100"
                : "pointer-events-none translate-y-2 opacity-0"
            }`}
          >
            <ArrowUp className="h-4 w-4 sm:h-3.5 sm:w-3.5" />
          </button>

          {drawerActivated && (
            <Suspense fallback={null}>
              <ProjectDrawer
                project={selectedProject}
                allProjects={dataset.projects}
                builderMap={builderMap}
                isTopMost={!commandOpen && !shortcutsOpen}
                onSelectSlug={openProduct}
                onClose={closeProduct}
              />
            </Suspense>
          )}
          {commandActivated && (
            <Suspense fallback={null}>
              <CommandPalette
                open={commandOpen}
                dataset={dataset}
                onSelectProject={openProduct}
                onClose={() => setCommandOpen(false)}
              />
            </Suspense>
          )}
          {shortcutsOpen && (
            <Suspense fallback={null}>
              <ShortcutsModal
                open={shortcutsOpen}
                isTopMost={!commandOpen}
                onClose={() => setShortcutsOpen(false)}
              />
            </Suspense>
          )}
        </div>
      </ProductNavProvider>
    </BloodDatasetProvider>
  );
}

function RootLayout() {
  return (
    <NuqsAdapter>
      <RootShell />
    </NuqsAdapter>
  );
}

const rootRoute = createRootRoute({
  component: RootLayout,
  notFoundComponent: NotFoundView,
  errorComponent: RouteErrorView,
});

const IndexLazyComponent = lazyRouteComponent(
  () => import("./routes/IndexPage"),
  "IndexRoute",
);

const indexRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/",
  component: IndexLazyComponent,
});

const productDeepLinkRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/p/$slug",
  loader: async () => {
    await Promise.all([loadProjectDrawer(), loadDispatches()]);
  },
  component: IndexLazyComponent,
});

const feedRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/feed",
  loader: async () => {
    await loadDispatches();
  },
  component: lazyRouteComponent(() => import("./routes/FeedPage"), "FeedRoute"),
});

const teamRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/team",
  loader: async () => {
    await loadBuildersExtra();
  },
  component: lazyRouteComponent(() => import("./routes/TeamPage"), "TeamRoute"),
});

const pulseRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/pulse",
  loader: async () => {
    await loadPulseDetail();
  },
  component: lazyRouteComponent(
    () => import("./routes/PulsePage"),
    "PulseRoute",
  ),
});

const stackRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/stack",
  loader: async () => {
    await loadStackLayers();
  },
  component: lazyRouteComponent(
    () => import("./routes/StackPage"),
    "StackRoute",
  ),
});

const graphRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/graph",
  loader: async () => {
    await Promise.all([loadStackLayers(), loadBuildersExtra()]);
  },
  component: lazyRouteComponent(
    () => import("./routes/GraphPage"),
    "GraphRoute",
  ),
});

const routeTree = rootRoute.addChildren([
  indexRoute,
  productDeepLinkRoute,
  feedRoute,
  teamRoute,
  pulseRoute,
  stackRoute,
  graphRoute,
]);

export const router = createRouter({
  routeTree,
  defaultPreload: "intent",
  defaultPendingMs: 250,
  scrollRestoration: true,
  defaultNotFoundComponent: NotFoundView,
  defaultErrorComponent: RouteErrorView,
});

declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router;
  }
}
