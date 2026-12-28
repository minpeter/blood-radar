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
  const showDesktopBrandMark = !isIndex || scrollY > 150;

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

  return (
    <header
      className={`sticky top-0 z-40 border-b transition-colors duration-200 ${
        scrolled
          ? "border-white/[0.11] bg-black/92 backdrop-blur-md"
          : "border-white/[0.06] bg-black/95"
      }`}
    >
      <div className="mx-auto flex h-13 max-w-[1380px] items-center justify-between gap-3 px-5 sm:h-14 sm:px-8 lg:grid lg:grid-cols-[1fr_auto_1fr] lg:gap-4">
        {/* Left: Always visible on mobile; scroll-choreographed on tablet/desktop */}
        <div className="flex shrink-0 items-center gap-3">
          <Link
            to="/"
            aria-label="Blood Index Home"
            className={`group inline-flex shrink-0 items-center gap-2 no-underline transition-all duration-200 ease-out ${
              showDesktopBrandMark
                ? "translate-y-0 opacity-95 hover:opacity-100"
                : "opacity-95 sm:pointer-events-none sm:-translate-y-1 sm:opacity-0"
            }`}
          >
            <img
              src="/assets/brand/blood.svg"
              alt="Blood"
              className="h-[18px] sm:h-[20px] w-auto select-none"
            />
            <span className="font-mono-tech text-[10px] tracking-[0.14em] uppercase text-white/55">
              Index
            </span>
          </Link>
        </div>

        {/* Center: Quiet plain-text navigation */}
        <nav
          aria-label="Primary"
          className="hidden sm:flex items-center gap-4 md:gap-5 lg:gap-7 whitespace-nowrap"
        >
          {NAV_LINKS.map((item) => {
            const active =
              item.to === "/"
                ? pathname === "/" || pathname.startsWith("/p/")
                : pathname.startsWith(item.to);
            return (
              <Link
                key={item.to}
                to={item.to}
                className={`py-1.5 text-[13px] transition-colors whitespace-nowrap ${
                  active
                    ? "font-medium text-white"
                    : "text-white/62 hover:text-white/88"
                }`}
              >
                <span>{item.label}</span>
                {item.to === "/" && (
                  <span className="hidden lg:inline font-mono-tech ml-1.5 text-[10px] text-white/55">
                    {totalProjects}
                  </span>
                )}
                {item.to === "/feed" && (
                  <span className="hidden lg:inline font-mono-tech ml-1.5 text-[10px] text-white/55">
                    {totalDispatches}
                  </span>
                )}
              </Link>
            );
          })}
        </nav>

        {/* Right: Live sync indicator + Cmd+K + shortcuts + blood-lang.org */}
        <div className="flex shrink-0 items-center justify-end gap-2.5 sm:gap-3 lg:gap-4 text-[12px] text-white/66">
          {isLiveSynced && syncedAgo && (
            <span
              title={`Live synced from GitHub (${syncedAgo})`}
              className="hidden xl:inline-flex items-center gap-1.5 whitespace-nowrap font-mono-tech text-[10px] text-white/62"
            >
              <span className="blood-pulse-dot h-1.5 w-1.5 rounded-full" />
              Live · {syncedAgo}
            </span>
          )}

          <button
            type="button"
            onClick={onOpenCommand}
            onPointerEnter={onPreloadCommand}
            onFocus={onPreloadCommand}
            aria-label="Open command search (Command K)"
            className="group inline-flex min-h-[36px] sm:min-h-0 shrink-0 cursor-pointer items-center gap-2 whitespace-nowrap border border-white/[0.12] bg-white/[0.02] px-2.5 py-1.5 sm:py-1 text-[11px] text-white/70 transition-colors hover:border-[#dc1f3a]/60 hover:bg-white/[0.05] hover:text-white"
          >
            <Search className="h-3.5 w-3.5 sm:h-3 sm:w-3 text-white/66 transition-colors group-hover:text-white/90" />
            <span className="sm:hidden">Search</span>
            <span className="hidden lg:inline">Jump</span>
            <kbd className="hidden sm:inline font-mono-tech text-[10px] text-white/62 group-hover:text-white/80">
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
            className="hidden sm:inline-flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center border border-white/[0.12] font-mono-tech text-[11px] text-white/62 transition-colors hover:border-[#dc1f3a]/60 hover:text-white"
          >
            ?
          </button>

          <a
            href="https://blood-lang.org"
            target="_blank"
            rel="noopener noreferrer"
            className="shrink-0 whitespace-nowrap transition-colors hover:text-[#dc1f3a]"
          >
            blood-lang.org
          </a>
        </div>
      </div>

      {/* Mobile horizontal plain-text nav */}
      <nav
        aria-label="Mobile Navigation"
        className="no-scrollbar flex sm:hidden overflow-x-auto border-t border-white/[0.06] px-5 gap-6"
      >
        {NAV_LINKS.map((item) => {
          const active =
            item.to === "/"
              ? pathname === "/" || pathname.startsWith("/p/")
              : pathname.startsWith(item.to);
          return (
            <Link
              key={item.to}
              to={item.to}
              className={`relative shrink-0 py-3 text-[12px] whitespace-nowrap transition-colors ${
                active ? "font-medium text-white" : "text-white/62"
              }`}
            >
              {item.label}
              {active && (
                <span className="absolute right-0 bottom-0 left-0 h-[1.5px] bg-[#dc1f3a]" />
              )}
            </Link>
          );
        })}
      </nav>

      {/* Scroll progress hairline with crimson edge */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute right-0 bottom-0 left-0 h-[1px] bg-transparent"
      >
        <div
          className="h-full origin-left bg-[#dc1f3a]/70 transition-[transform] duration-100 ease-out will-change-transform"
          style={{
            transform: `scaleX(${progress})`,
            opacity: scrolled ? 1 : 0,
          }}
        />
      </div>
    </header>
  );
}
