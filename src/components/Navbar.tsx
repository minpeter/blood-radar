import { useEffect, useState } from "react";
import { Link, useRouterState } from "@tanstack/react-router";
import { Search } from "lucide-react";

interface NavbarProps {
  totalProjects: number;
  totalDispatches: number;
  isLiveSynced?: boolean;
  syncedAgo?: string | null;
  onOpenCommand: () => void;
  onOpenShortcuts: () => void;
  onPreloadCommand?: () => void;
  onPreloadShortcuts?: () => void;
}

const NAV_LINKS = [
  { to: "/", label: "Index" },
  { to: "/feed", label: "Releases" },
  { to: "/team", label: "Builders" },
  { to: "/pulse", label: "Pulse" },
  { to: "/stack", label: "Stack" },
  { to: "/graph", label: "Graph" },
] as const;

export function Navbar({
  totalProjects,
  totalDispatches,
  isLiveSynced,
  syncedAgo,
  onOpenCommand,
  onOpenShortcuts,
  onPreloadCommand,
  onPreloadShortcuts,
}: NavbarProps) {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const [progress, setProgress] = useState(0);
  const [scrollY, setScrollY] = useState(0);

  const isIndex = pathname === "/" || pathname.startsWith("/p/");
  const scrolled = scrollY > 16;
  const showDesktopBrandMark = !isIndex || scrollY > 200;

  useEffect(() => {
    let rafId = 0;
    const update = () => {
      rafId = 0;
      const y = window.scrollY;
      const docHeight =
        document.documentElement.scrollHeight - window.innerHeight;
      setScrollY(y);
      setProgress(docHeight > 0 ? Math.min(1, Math.max(0, y / docHeight)) : 0);
    };
    const onScroll = () => {
      if (!rafId) rafId = requestAnimationFrame(update);
    };
    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [pathname]);

  const isActive = (to: string) =>
    to === "/" ? isIndex : pathname.startsWith(to);
  const counts: Record<string, number> = {
    "/": totalProjects,
    "/feed": totalDispatches,
  };

  return (
    <header
      className={`sticky top-0 z-40 border-b bg-black transition-colors duration-200 ${
        scrolled ? "border-rule" : "border-rule-2"
      }`}
    >
      <div className="mx-auto flex h-14 max-w-[1380px] items-center justify-between gap-3 px-5 sm:px-8 lg:grid lg:grid-cols-[1fr_auto_1fr]">
        {/* The hero carries the wordmark on Index; until it scrolls away the bar just names the site */}
        <Link
          to="/"
          aria-label="Blood Index Home"
          className="relative flex h-11 w-[132px] shrink-0 items-center no-underline"
        >
          <span
            aria-hidden="true"
            className={`absolute inset-y-0 left-0 hidden items-center text-[15px] font-semibold tracking-[-0.02em] whitespace-nowrap text-ink transition-opacity duration-200 sm:flex ${
              showDesktopBrandMark ? "opacity-0" : "opacity-100"
            }`}
          >
            Blood Index
          </span>
          <span
            className={`flex items-center gap-2 transition-opacity duration-200 ${
              showDesktopBrandMark ? "opacity-100" : "sm:opacity-0"
            }`}
          >
            <img
              src="/assets/brand/blood.svg"
              alt="Blood"
              width={1307}
              height={371}
              className="h-[22px] w-auto select-none"
            />
            <span className="text-[13px] font-medium text-ink-2">Index</span>
          </span>
        </Link>

        <nav
          aria-label="Primary"
          className="relative z-10 hidden h-full items-stretch gap-4 whitespace-nowrap sm:flex md:gap-5 lg:gap-6 xl:gap-8"
        >
          {NAV_LINKS.map((item) => {
            const active = isActive(item.to);
            return (
              <Link
                key={item.to}
                to={item.to}
                aria-current={active ? "page" : undefined}
                className={`relative flex items-center gap-1.5 text-sm transition-colors ${
                  active ? "font-medium text-ink" : "text-ink-2 hover:text-ink"
                }`}
              >
                {item.label}
                {counts[item.to] !== undefined && (
                  <span className="hidden text-xs font-normal text-ink-3 tabular-nums lg:inline">
                    {counts[item.to]}
                  </span>
                )}
                {active && (
                  <span className="absolute inset-x-0 -bottom-px h-0.5 bg-blood" />
                )}
              </Link>
            );
          })}
        </nav>

        <div className="flex shrink-0 items-center justify-end gap-4 text-[13px] text-ink-2">
          {isLiveSynced && syncedAgo && (
            <span
              title={`Live synced from GitHub (${syncedAgo})`}
              className={`hidden items-center gap-2 text-xs whitespace-nowrap text-ink-3 tabular-nums xl:inline-flex ${
                showDesktopBrandMark ? "" : "invisible"
              }`}
            >
              <span className="blood-pulse-dot h-1.5 w-1.5 rounded-full" />
              Live, {syncedAgo}
            </span>
          )}

          <div className="flex">
            <button
              type="button"
              onClick={onOpenCommand}
              onPointerEnter={onPreloadCommand}
              onFocus={onPreloadCommand}
              aria-label="Open command search (Command K)"
              className="inline-flex h-11 cursor-pointer items-center gap-2 border border-rule px-3 transition-colors hover:border-ink-3 hover:text-ink sm:pointer-fine:h-8"
            >
              <Search className="h-3.5 w-3.5" />
              <span className="sm:max-lg:hidden">Search</span>
              <kbd className="font-mono-tech hidden text-xs text-ink-3 sm:inline">
                ⌘K
              </kbd>
            </button>
            <button
              type="button"
              onClick={onOpenShortcuts}
              onPointerEnter={onPreloadShortcuts}
              onFocus={onPreloadShortcuts}
              aria-label="Keyboard shortcuts (?)"
              title="Keyboard shortcuts (?)"
              className="font-mono-tech -ml-px hidden w-9 cursor-pointer items-center justify-center border border-rule text-xs transition-colors hover:z-10 hover:border-ink-3 hover:text-ink md:inline-flex"
            >
              ?
            </button>
          </div>

          <a
            href="https://blood-lang.org"
            target="_blank"
            rel="noopener noreferrer"
            className="tap whitespace-nowrap hover:text-ink max-[385px]:hidden sm:max-[799px]:hidden"
          >
            blood-lang.org
          </a>
        </div>
      </div>

      <nav
        aria-label="Mobile Navigation"
        className="no-scrollbar relative z-10 flex justify-between gap-4 overflow-x-auto border-t border-rule-2 px-5 sm:hidden"
      >
        {NAV_LINKS.map((item) => {
          const active = isActive(item.to);
          return (
            <Link
              key={item.to}
              to={item.to}
              aria-current={active ? "page" : undefined}
              className={`relative flex h-11 shrink-0 items-center text-[13px] whitespace-nowrap ${
                active ? "font-medium text-ink" : "text-ink-2"
              }`}
            >
              {item.label}
              {active && (
                <span className="absolute inset-x-0 bottom-0 h-0.5 bg-blood" />
              )}
            </Link>
          );
        })}
      </nav>

      {/* Scroll position */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 -bottom-px h-px origin-left bg-ink-3 transition-opacity"
        style={{
          transform: `scaleX(${progress})`,
          opacity: scrolled ? 1 : 0,
        }}
      />
    </header>
  );
}
