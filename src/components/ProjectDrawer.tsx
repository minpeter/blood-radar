import { useEffect, useRef, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  ExternalLink,
  X,
} from "lucide-react";
import { useDispatches } from "../data/catalogClient";
import type {
  BloodProjectItem,
  BuilderProfile,
  DispatchItem,
} from "../data/types";
import {
  formatLoc,
  formatNumber,
  formatReleaseTag,
  formatShortDate,
  formatStatusLabel,
} from "../lib/format";
import { useFocusTrap } from "../lib/useFocusTrap";
import { BuilderAvatar } from "./BuilderAvatar";
import { InlineCodeText } from "./InlineCodeText";
import { SmoothImage } from "./SmoothImage";

interface ProjectDrawerProps {
  project: BloodProjectItem | null;
  allProjects: BloodProjectItem[];
  builderMap: Map<string, BuilderProfile>;
  dispatches?: DispatchItem[];
  isTopMost?: boolean;
  onSelectSlug: (slug: string) => void;
  onClose: () => void;
}

async function copyTextSafe(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fallback below
  }
  try {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.setAttribute("readonly", "");
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}

export function ProjectDrawer({
  project,
  allProjects,
  builderMap,
  dispatches,
  isTopMost = true,
  onSelectSlug,
  onClose,
}: ProjectDrawerProps) {
  const navigate = useNavigate();
  const drawerRef = useRef<HTMLElement | null>(null);
  const copyTimerRef = useRef<number | null>(null);
  const [renderedProject, setRenderedProject] =
    useState<BloodProjectItem | null>(project);
  const [visible, setVisible] = useState(false);
  const [copied, setCopied] = useState(false);
  const touchStart = useRef<{ x: number; y: number } | null>(null);
  const { dispatches: lazyDispatches } = useDispatches(
    Boolean(project) && !dispatches?.length,
  );
  const effectiveDispatches =
    dispatches && dispatches.length > 0 ? dispatches : lazyDispatches;

  useFocusTrap(drawerRef, Boolean(project && isTopMost));

  useEffect(() => {
    if (project) {
      setRenderedProject(project);
      setCopied(false);
      const raf = requestAnimationFrame(() => setVisible(true));
      return () => cancelAnimationFrame(raf);
    }
    setVisible(false);
    const timer = window.setTimeout(() => setRenderedProject(null), 240);
    return () => window.clearTimeout(timer);
  }, [project]);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) window.clearTimeout(copyTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (!project) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [project]);

  const currentIdx = renderedProject
    ? allProjects.findIndex((p) => p.slug === renderedProject.slug)
    : -1;
  const prevProject =
    currentIdx > 0
      ? allProjects[currentIdx - 1]
      : allProjects[allProjects.length - 1] || null;
  const nextProject =
    currentIdx >= 0 && currentIdx < allProjects.length - 1
      ? allProjects[currentIdx + 1]
      : allProjects[0] || null;

  useEffect(() => {
    if (!project || !isTopMost) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      } else if (e.key === "ArrowLeft" && prevProject) {
        e.preventDefault();
        onSelectSlug(prevProject.slug);
      } else if (e.key === "ArrowRight" && nextProject) {
        e.preventDefault();
        onSelectSlug(nextProject.slug);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [project, isTopMost, prevProject, nextProject, onSelectSlug, onClose]);

  if (!renderedProject) return null;

  const relatedDispatches = effectiveDispatches
    .filter((d) => d.projectSlug === renderedProject.slug)
    .slice(0, 6);

  const isLiveNew = Boolean(renderedProject.live?.isNewlyDiscovered);
  const encodedSlug = encodeURIComponent(renderedProject.slug);
  const platePrimarySrc = isLiveNew
    ? `/og/product/${encodedSlug}.svg`
    : `/og/product/${encodedSlug}.png`;
  const plateFallbackSrc = isLiveNew
    ? "/og/page/index.png"
    : `/og/product/${encodedSlug}.svg`;

  const handleCopyLink = async () => {
    const shareUrl = `${window.location.origin}/p/${encodedSlug}`;
    const ok = await copyTextSafe(shareUrl);
    if (!ok) return;
    setCopied(true);
    if (copyTimerRef.current) window.clearTimeout(copyTimerRef.current);
    copyTimerRef.current = window.setTimeout(() => {
      setCopied(false);
      copyTimerRef.current = null;
    }, 1800);
  };

  return (
    <div
      className={`fixed inset-0 z-50 flex justify-end transition-colors duration-240 ease-out ${
        visible
          ? "bg-black/75 backdrop-blur-[2px]"
          : "pointer-events-none bg-black/0"
      }`}
      onClick={onClose}
    >
      <aside
        ref={drawerRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label={renderedProject.name}
        onClick={(e) => e.stopPropagation()}
        onTouchStart={(e) => {
          const t = e.touches[0];
          if (t) touchStart.current = { x: t.clientX, y: t.clientY };
        }}
        onTouchEnd={(e) => {
          const start = touchStart.current;
          touchStart.current = null;
          const t = e.changedTouches[0];
          if (!start || !t) return;
          const dx = t.clientX - start.x;
          const dy = t.clientY - start.y;
          if (Math.abs(dx) > 68 && Math.abs(dx) > Math.abs(dy) * 1.4) {
            if (dx < 0 && nextProject) onSelectSlug(nextProject.slug);
            else if (dx > 0 && prevProject) onSelectSlug(prevProject.slug);
          }
        }}
        className={`flex h-full w-full max-w-2xl flex-col overflow-y-auto border-l border-white/[0.12] bg-[#060607] text-white transition-transform duration-240 ease-[cubic-bezier(0.16,1,0.3,1)] ${
          visible ? "translate-x-0" : "translate-x-full"
        }`}
      >
        {/* Sticky top bar */}
        <div className="sticky top-0 z-10 flex items-center justify-between gap-2 border-b border-white/[0.08] bg-[#060607]/95 px-4 py-2.5 backdrop-blur-md sm:px-6 sm:py-3.5">
          <div className="flex min-w-0 items-center gap-2 text-xs text-white/66">
            <span
              className={`blood-eyebrow truncate ${
                renderedProject.official ? "text-[#dc1f3a]" : "text-white/75"
              }`}
            >
              {renderedProject.category}
            </span>
            <span className="text-white/45">/</span>
            <span className="font-mono-tech shrink-0 text-[11px] text-white/62">
              {formatReleaseTag(renderedProject.latestRelease) ||
                formatShortDate(renderedProject.pushedAt)}
            </span>
          </div>

          <div className="flex shrink-0 items-center gap-1 sm:gap-2.5">
            {allProjects.length > 1 && prevProject && nextProject && (
              <div className="flex items-center gap-0.5 border-r border-white/[0.1] pr-1.5 sm:pr-3">
                <button
                  type="button"
                  onClick={() => onSelectSlug(prevProject.slug)}
                  aria-label={`Previous: ${prevProject.name}`}
                  title={`Previous (${prevProject.name}) · ←`}
                  className="flex h-10 w-10 sm:h-8 sm:w-8 cursor-pointer items-center justify-center text-white/66 transition-colors hover:bg-white/[0.06] hover:text-white"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
                {currentIdx >= 0 && (
                  <span className="hidden font-mono-tech text-[10px] text-white/58 sm:inline px-1">
                    {String(currentIdx + 1).padStart(2, "0")}/
                    {String(allProjects.length).padStart(2, "0")}
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => onSelectSlug(nextProject.slug)}
                  aria-label={`Next: ${nextProject.name}`}
                  title={`Next (${nextProject.name}) · →`}
                  className="flex h-10 w-10 sm:h-8 sm:w-8 cursor-pointer items-center justify-center text-white/66 transition-colors hover:bg-white/[0.06] hover:text-white"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>
            )}

            <button
              type="button"
              onClick={() => void handleCopyLink()}
              aria-label={copied ? "Link copied" : "Copy project permalink"}
              className="inline-flex min-h-[40px] min-w-[40px] sm:min-h-0 sm:min-w-0 cursor-pointer items-center justify-center gap-1.5 px-2 py-1 text-xs text-white/66 transition-colors hover:text-white"
            >
              {copied ? (
                <Check className="h-3.5 w-3.5 text-[#dc1f3a]" />
              ) : (
                <Copy className="h-3.5 w-3.5" />
              )}
              <span className="hidden sm:inline">
                {copied ? "Copied" : "Share"}
              </span>
            </button>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close project dossier"
              className="flex h-10 w-10 sm:h-8 sm:w-8 cursor-pointer items-center justify-center text-white/66 transition-colors hover:bg-white/[0.06] hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="space-y-8 p-5 pb-12 sm:p-8">
          {/* Title & Tagline */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono-tech text-xs text-white/58">
                {renderedProject.fullName}
              </span>
              <span
                className={`font-mono-tech border px-1.5 py-0.5 text-[10px] tracking-[0.1em] ${
                  renderedProject.official
                    ? "border-[#dc1f3a]/55 bg-[#dc1f3a]/12 text-[#ff5a70]"
                    : "border-white/[0.15] text-white/68"
                }`}
              >
                {formatStatusLabel(renderedProject.status)}
              </span>
              {renderedProject.live?.hasNewRelease && (
                <span className="font-mono-tech border border-[#dc1f3a]/55 bg-[#dc1f3a]/12 px-1.5 py-0.5 text-[10px] uppercase tracking-[0.1em] text-[#ff5a70]">
                  New release
                </span>
              )}
              {renderedProject.live?.recentlyPushed && (
                <span className="inline-flex items-center gap-1 font-mono-tech text-[10px] text-white/68">
                  <span className="h-1.5 w-1.5 rounded-full bg-[#dc1f3a]" />
                  active
                </span>
              )}
            </div>
            <h2 className="blood-display text-3xl sm:text-4xl text-white">
              {renderedProject.name}
            </h2>
            <p className="text-[15px] leading-relaxed text-white/72">
              {renderedProject.tagline}
            </p>
          </div>

          {/* Inline telemetry bar */}
          <div className="flex flex-wrap items-center gap-x-6 gap-y-2 border-y border-white/[0.08] py-3.5 font-mono-tech text-xs text-white/66">
            <span>
              <strong className="font-medium text-white">
                {formatNumber(renderedProject.stars)}
              </strong>{" "}
              stars
              {renderedProject.live && renderedProject.live.starDelta > 0 && (
                <span className="ml-1.5 text-[10px] text-[#ff5a70]">
                  +{formatNumber(renderedProject.live.starDelta)}
                </span>
              )}
            </span>
            {renderedProject.forks > 0 && (
              <span>
                <strong className="font-medium text-white">
                  {formatNumber(renderedProject.forks)}
                </strong>{" "}
                forks
              </span>
            )}
            {renderedProject.bloodLoc && renderedProject.bloodLoc > 0 && (
              <span>
                <strong className="font-medium text-[#ff5a70]">
                  {formatLoc(renderedProject.bloodLoc)}
                </strong>
                {renderedProject.bloodShare !== null && (
                  <span className="ml-1 text-white/55">
                    ({Math.round(renderedProject.bloodShare * 100)}% Blood)
                  </span>
                )}
              </span>
            )}
            {formatReleaseTag(renderedProject.latestRelease) && (
              <span>
                release{" "}
                <strong className="font-medium text-white">
                  {formatReleaseTag(renderedProject.latestRelease)}
                </strong>
              </span>
            )}
            <span>updated {formatShortDate(renderedProject.pushedAt)}</span>
          </div>

          {/* Action links */}
          <div className="flex flex-wrap items-center gap-6 text-[13px]">
            <a
              href={renderedProject.githubUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 border-b border-[#dc1f3a] pb-0.5 font-medium text-white transition-colors hover:text-[#ff5a70]"
            >
              GitHub repository
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
            {renderedProject.homepage && (
              <a
                href={renderedProject.homepage}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 border-b border-white/25 pb-0.5 text-white/78 transition-colors hover:border-white hover:text-white"
              >
                Live site / demo
                <ExternalLink className="h-3.5 w-3.5" />
              </a>
            )}
            <a
              href={platePrimarySrc}
              target="_blank"
              rel="noopener noreferrer"
              className="border-b border-white/20 pb-0.5 text-white/62 transition-colors hover:border-white hover:text-white"
            >
              {isLiveNew ? "OG card SVG" : "OG card PNG"}
            </a>
          </div>

          {/* Pre-rendered Dark-Deep Shareable Plate */}
          <div className="overflow-hidden border border-white/[0.1] bg-black aspect-[1200/630]">
            <SmoothImage
              src={platePrimarySrc}
              fallbackSrc={plateFallbackSrc}
              alt={`${renderedProject.name} telemetry card`}
              className="object-cover"
              loading="eager"
              keepPrevious
            />
          </div>

          {/* Targets & Topics */}
          {(renderedProject.targets.length > 0 ||
            renderedProject.topics.length > 0) && (
            <div className="flex flex-wrap items-center gap-2">
              {renderedProject.targets.map((t) => (
                <span
                  key={t}
                  className="font-mono-tech border border-white/[0.16] bg-white/[0.04] px-2 py-0.5 text-[10px] uppercase tracking-[0.08em] text-white/85"
                >
                  {t}
                </span>
              ))}
              {renderedProject.topics.map((topic) => (
                <span
                  key={topic}
                  className="font-mono-tech border border-white/[0.08] px-2 py-0.5 text-[10px] text-white/58"
                >
                  #{topic}
                </span>
              ))}
            </div>
          )}

          {/* Field notes */}
          {renderedProject.highlights.length > 0 && (
            <div className="space-y-3 border-t border-white/[0.08] pt-6">
              <h3 className="blood-eyebrow text-white/62">Field notes</h3>
              <ul className="space-y-2.5 text-sm leading-relaxed text-white/75">
                {renderedProject.highlights.map((h) => (
                  <li key={h} className="flex items-start gap-3">
                    <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-[#dc1f3a]" />
                    <InlineCodeText text={h} />
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* Builders */}
          {renderedProject.builders.length > 0 && (
            <div className="space-y-3 border-t border-white/[0.08] pt-6">
              <h3 className="blood-eyebrow text-white/62">Builders</h3>
              <div className="divide-y divide-white/[0.07]">
                {renderedProject.builders.map((b) => {
                  const prof = builderMap.get(b.handle.toLowerCase());
                  return (
                    <button
                      key={b.handle}
                      type="button"
                      onClick={() => {
                        navigate({
                          to: "/",
                          search: { builder: b.handle },
                        });
                      }}
                      className="group flex w-full cursor-pointer items-center justify-between gap-3 py-3 text-left transition-colors hover:text-white"
                    >
                      <div className="flex min-w-0 items-center gap-3">
                        <BuilderAvatar
                          src={prof?.avatar}
                          name={b.name}
                          handle={b.handle}
                          className="portrait-mono h-8 w-8"
                        />
                        <div className="min-w-0">
                          <div className="truncate text-sm text-white/90 group-hover:text-white">
                            {b.name}
                          </div>
                          <div className="truncate font-mono-tech text-[11px] text-white/62">
                            @{b.handle}
                          </div>
                        </div>
                      </div>
                      {b.commits && (
                        <span className="font-mono-tech shrink-0 text-[11px] text-white/62">
                          {b.commits.toLocaleString()} commits
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Related Releases / Dispatches */}
          {relatedDispatches.length > 0 && (
            <div className="space-y-3 border-t border-white/[0.08] pt-6">
              <h3 className="blood-eyebrow text-white/62">
                Dispatches ({relatedDispatches.length})
              </h3>
              <div className="divide-y divide-white/[0.07]">
                {relatedDispatches.map((d) => (
                  <a
                    key={d.id}
                    href={d.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="block py-3.5 transition-colors hover:text-white"
                  >
                    <div className="mb-1 flex items-center justify-between gap-2 font-mono-tech text-[11px] text-white/62">
                      <span className="truncate">
                        @{d.builderHandle}
                        {d.tag ? ` · ${d.tag}` : ""}
                      </span>
                      <span className="shrink-0 whitespace-nowrap">
                        {d.date}
                      </span>
                    </div>
                    <p className="text-sm leading-relaxed text-white/72">
                      {d.summary}
                    </p>
                  </a>
                ))}
              </div>
            </div>
          )}
        </div>
      </aside>
    </div>
  );
}
