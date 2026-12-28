import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  ExternalLink,
  X,
} from "lucide-react";
import { useDispatches, useDossiers } from "../data/catalogClient";
import type {
  BloodProjectItem,
  BuilderProfile,
  DispatchItem,
} from "../data/types";
import {
  formatNumber,
  formatReleaseTag,
  formatShortDate,
  formatStatusLabel,
} from "../lib/format";
import { useFocusTrap } from "../lib/useFocusTrap";
import { BuilderAvatar } from "./BuilderAvatar";
import { InlineCodeText } from "./InlineCodeText";
import { ScaleStrip } from "./ScaleStrip";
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
  const [badgeCopied, setBadgeCopied] = useState(false);
  const badgeTimerRef = useRef<number | null>(null);
  const touchStart = useRef<{ x: number; y: number } | null>(null);
  const { dispatches: lazyDispatches } = useDispatches(
    Boolean(project) && !dispatches?.length,
  );
  const { dossiers } = useDossiers(Boolean(project));
  const effectiveDispatches =
    dispatches && dispatches.length > 0 ? dispatches : lazyDispatches;

  useFocusTrap(drawerRef, Boolean(project && isTopMost));

  useEffect(() => {
    if (project) {
      setRenderedProject(project);
      setCopied(false);
      setBadgeCopied(false);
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
      if (badgeTimerRef.current) window.clearTimeout(badgeTimerRef.current);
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

  const allLoc = useMemo(
    () => allProjects.map((p) => p.bloodLoc ?? 0),
    [allProjects],
  );
  const allStars = useMemo(() => allProjects.map((p) => p.stars), [allProjects]);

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

  const handleCopyBadge = async () => {
    const origin = window.location.origin;
    const badgeUrl = `${origin}/badge/${renderedProject.fullName}.svg`;
    const linkUrl = `${origin}/p/${encodedSlug}`;
    const md = `[![Blood Index](${badgeUrl})](${linkUrl})`;
    const ok = await copyTextSafe(md);
    if (!ok) return;
    setBadgeCopied(true);
    if (badgeTimerRef.current) window.clearTimeout(badgeTimerRef.current);
    badgeTimerRef.current = window.setTimeout(() => {
      setBadgeCopied(false);
      badgeTimerRef.current = null;
    }, 1800);
  };

  const dossier = dossiers[renderedProject.slug];
  const isCoreBlood = renderedProject.fullName.toLowerCase() === "anomalyco/blood";
  const purityOriginalPct =
    dossier?.bwUniqueRatio !== undefined && dossier.bwUniqueRatio !== null
      ? Math.round(dossier.bwUniqueRatio * 100)
      : null;
  const puritySharedPct =
    dossier?.bwLines && dossier.bwSharedLines
      ? Math.round((dossier.bwSharedLines / dossier.bwLines) * 100)
      : null;
  const manifestFilesLabel = [
    dossier?.hasWorkspaceBlood ? "workspace.blood" : null,
    dossier?.hasPackageBlood ? "package.blood" : null,
    dossier?.hasPackageLock ? "package.lock" : null,
  ]
    .filter(Boolean)
    .join(" · ");
  const hasDossierSpec = Boolean(
    dossier &&
      (dossier.bwLines ||
        dossier.toolchain ||
        dossier.caps?.length ||
        dossier.ffiMode ||
        dossier.deps?.length ||
        manifestFilesLabel),
  );

  const release = formatReleaseTag(renderedProject.latestRelease);
  const iconButton =
    "flex h-11 w-11 cursor-pointer items-center justify-center text-ink-2 transition-colors hover:bg-white/[0.08] hover:text-ink";

  return (
    <div
      className={`fixed inset-0 z-50 flex justify-end transition-colors duration-240 ease-out ${
        visible ? "bg-black/80" : "pointer-events-none bg-black/0"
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
        className={`flex h-full w-full max-w-[720px] flex-col overflow-y-auto border-rule bg-plate text-ink transition-transform duration-240 ease-[cubic-bezier(0.16,1,0.3,1)] sm:border-l ${
          visible ? "translate-x-0" : "translate-x-full"
        }`}
      >
        <div className="sticky top-0 z-10 flex h-14 shrink-0 items-center justify-between gap-3 border-b border-rule bg-plate pr-1.5 pl-5 sm:pr-4 sm:pl-10">
          <span
            className={`label truncate ${
              renderedProject.official ? "text-blood-lit" : "text-ink-2"
            }`}
          >
            {renderedProject.category}
          </span>

          <div className="flex shrink-0 items-center">
            {allProjects.length > 1 && prevProject && nextProject && (
              <>
                <button
                  type="button"
                  onClick={() => onSelectSlug(prevProject.slug)}
                  aria-label={`Previous: ${prevProject.name}`}
                  title={`Previous (${prevProject.name}) · ←`}
                  className={iconButton}
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
                {currentIdx >= 0 && (
                  <span className="hidden px-1 text-[13px] text-ink-3 tabular-nums sm:inline">
                    {currentIdx + 1} / {allProjects.length}
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => onSelectSlug(nextProject.slug)}
                  aria-label={`Next: ${nextProject.name}`}
                  title={`Next (${nextProject.name}) · →`}
                  className={iconButton}
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
              </>
            )}
            <button
              type="button"
              onClick={() => void handleCopyLink()}
              aria-label={copied ? "Link copied" : "Copy project permalink"}
              className={`${iconButton} gap-2 text-[13px] sm:w-auto sm:px-3`}
            >
              {copied ? (
                <Check className="h-4 w-4 text-blood-lit" />
              ) : (
                <Copy className="h-4 w-4" />
              )}
              <span className="hidden sm:inline">
                {copied ? "Copied" : "Share"}
              </span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close project dossier"
              className={iconButton}
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        <div className="px-5 pt-8 pb-16 sm:px-10 sm:pt-10">
          <p className="flex flex-wrap items-baseline gap-x-4 text-[13px] text-ink-3">
            <span className="font-mono-tech text-xs">
              {renderedProject.fullName}
            </span>
            {!renderedProject.official && (
              <span className="font-medium text-ink-2 capitalize">
                {formatStatusLabel(renderedProject.status).toLowerCase()}
              </span>
            )}
            {renderedProject.live?.hasNewRelease && (
              <span className="font-medium text-blood-lit">New release</span>
            )}
            {renderedProject.live?.recentlyPushed && (
              <span className="inline-flex items-center gap-1.5">
                <span className="h-1.5 w-1.5 rounded-full bg-blood" />
                Pushed recently
              </span>
            )}
          </p>
          <h2 className="blood-display mt-3 -ml-[0.04em] text-[clamp(2.5rem,11vw,4.25rem)] [overflow-wrap:anywhere] text-ink">
            {renderedProject.name}
          </h2>
          <p className="mt-5 max-w-[52ch] text-[17px] leading-[1.5] text-ink-2">
            {renderedProject.tagline}
          </p>

          <div className="mt-6 flex flex-wrap items-center gap-2.5">
            <a
              href={renderedProject.githubUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="btn btn-blood"
            >
              GitHub repository
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
            {renderedProject.homepage && (
              <a
                href={renderedProject.homepage}
                target="_blank"
                rel="noopener noreferrer"
                className="btn"
              >
                Live site / demo
                <ExternalLink className="h-3.5 w-3.5" />
              </a>
            )}
            <button
              type="button"
              onClick={() => void handleCopyBadge()}
              className="btn"
              title="Copy Markdown README badge"
            >
              {badgeCopied ? (
                <>
                  <Check className="h-3.5 w-3.5 text-blood-lit" />
                  Badge copied
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" />
                  README badge
                </>
              )}
            </button>
          </div>

          {isCoreBlood && (
            <p className="mt-5 border-l-2 border-blood pl-3 text-[13px] leading-[1.45] text-ink-3">
              Disambiguation: tracks Anomaly&apos;s Blood language (
              <span className="font-mono-tech text-xs text-ink-2">
                anomalyco/blood
              </span>
              , Dec 2026) — distinct from{" "}
              <span className="font-mono-tech text-xs">jkindrix/blood</span>{" "}
              (Rust/Vale).
            </p>
          )}

          <div className="mt-10 grid gap-x-10 gap-y-7 sm:grid-cols-2">
            <ScaleStrip
              label="Lines of Blood"
              values={allLoc}
              value={renderedProject.bloodLoc}
            />
            <ScaleStrip
              label="Stars"
              values={allStars}
              value={renderedProject.stars}
              delta={renderedProject.live?.starDelta}
            />
          </div>

          <dl className="mt-7 text-[13px] tabular-nums [&>div]:flex [&>div]:justify-between [&>div]:gap-6 [&>div]:border-t [&>div]:border-rule [&>div]:py-2.5 [&>div:last-child]:border-b [&_dd]:text-right [&_dt]:shrink-0 [&_dt]:text-ink-3">
            {release && (
              <div>
                <dt>Release</dt>
                <dd className="font-mono-tech text-xs leading-5">{release}</dd>
              </div>
            )}
            <div>
              <dt>Updated</dt>
              <dd>{formatShortDate(renderedProject.pushedAt)}</dd>
            </div>
            {renderedProject.forks > 0 && (
              <div>
                <dt>Forks</dt>
                <dd>{formatNumber(renderedProject.forks)}</dd>
              </div>
            )}
            {renderedProject.bloodShare !== null && (
              <div>
                <dt>Written in Blood</dt>
                <dd>{Math.round(renderedProject.bloodShare * 100)}%</dd>
              </div>
            )}
            {renderedProject.targets.length > 0 && (
              <div>
                <dt>Targets</dt>
                <dd>{renderedProject.targets.join(", ")}</dd>
              </div>
            )}
            {renderedProject.topics.length > 0 && (
              <div>
                <dt>Topics</dt>
                <dd className="text-ink-2 normal-nums">
                  {renderedProject.topics.map((t) => `#${t}`).join("  ")}
                </dd>
              </div>
            )}
          </dl>

          {hasDossierSpec && dossier && (
            <section className="mt-10">
              <div className="flex items-baseline justify-between gap-4">
                <h3 className="blood-heading text-[20px] text-ink">
                  Manifest &amp; purity
                </h3>
                {manifestFilesLabel && (
                  <span className="font-mono-tech truncate text-[11px] text-ink-3">
                    {manifestFilesLabel}
                  </span>
                )}
              </div>

              {dossier.bwLines &&
                dossier.bwUniqueLines !== undefined &&
                dossier.bwUniqueLines !== null &&
                purityOriginalPct !== null && (
                  <div className="mt-4">
                    <div className="flex items-baseline justify-between gap-4 text-[13px] tabular-nums">
                      <span className="text-ink-2">
                        {formatNumber(dossier.bwUniqueLines)} unique LOC
                      </span>
                      <span
                        className={
                          puritySharedPct && puritySharedPct >= 50
                            ? "font-medium text-blood-lit"
                            : "text-ink-3"
                        }
                      >
                        {purityOriginalPct}% original
                        {puritySharedPct && puritySharedPct > 0
                          ? ` · ${puritySharedPct}% shared/vendored`
                          : ""}
                      </span>
                    </div>
                    <div
                      aria-hidden="true"
                      className="mt-2 flex h-1.5 w-full overflow-hidden bg-white/[0.08]"
                    >
                      <span
                        className="h-full bg-blood"
                        style={{
                          width: `${Math.max(2, Math.min(100, purityOriginalPct))}%`,
                        }}
                      />
                    </div>
                  </div>
                )}

              <dl className="mt-4 text-[13px] tabular-nums [&>div]:flex [&>div]:justify-between [&>div]:gap-6 [&>div]:border-t [&>div]:border-rule [&>div]:py-2.5 [&>div:last-child]:border-b [&_dd]:text-right [&_dt]:shrink-0 [&_dt]:text-ink-3">
                {dossier.toolchain && (
                  <div>
                    <dt>Toolchain pin</dt>
                    <dd className="font-mono-tech text-xs leading-5">
                      <span>v{dossier.toolchain}</span>
                      {dossier.preSecurityHardening && (
                        <span className="ml-2 font-sans text-[12px] font-medium text-blood-lit">
                          pre-v0.0.23 (7 GHSAs fixed)
                        </span>
                      )}
                    </dd>
                  </div>
                )}
                {dossier.ffiMode && (
                  <div>
                    <dt>FFI boundary</dt>
                    <dd className="text-ink-2">
                      {dossier.ffiMode === "pure" ? (
                        <span className="text-ink">Pure Blood · 0 FFI</span>
                      ) : dossier.ffiMode === "dep-ffi" ? (
                        <span>First-party dep FFI</span>
                      ) : (
                        <span>
                          Direct FFI
                          {dossier.ffiSymbols
                            ? ` · ${dossier.ffiSymbols.toLocaleString()} symbols`
                            : ""}
                          {dossier.ffiLibs && dossier.ffiLibs.length > 0
                            ? ` (${dossier.ffiLibs.slice(0, 3).join(", ")}${dossier.ffiLibs.length > 3 ? ` +${dossier.ffiLibs.length - 3}` : ""})`
                            : ""}
                        </span>
                      )}
                    </dd>
                  </div>
                )}
                {dossier.caps && dossier.caps.length > 0 && (
                  <div>
                    <dt>Authority caps</dt>
                    <dd className="font-mono-tech text-xs leading-5 text-ink-2">
                      {dossier.caps.map((c) => `.${c}`).join("  ")}
                    </dd>
                  </div>
                )}
                {dossier.deps && dossier.deps.length > 0 && (
                  <div>
                    <dt>Manifest deps</dt>
                    <dd className="font-mono-tech text-xs leading-5 text-ink-2">
                      {dossier.deps
                        .slice(0, 8)
                        .map((d) =>
                          d.source === "Blood" ? `pkg/${d.name}` : d.name,
                        )
                        .join(" · ")}
                      {dossier.deps.length > 8
                        ? ` +${dossier.deps.length - 8}`
                        : ""}
                    </dd>
                  </div>
                )}
              </dl>
            </section>
          )}

          {renderedProject.highlights.length > 0 && (
            <section className="mt-10">
              <h3 className="blood-heading text-[20px] text-ink">Field notes</h3>
              <ul className="mt-3 space-y-3 text-[15px] leading-[1.55] text-ink-2">
                {renderedProject.highlights.map((h) => (
                  <li key={h}>
                    <InlineCodeText text={h} />
                  </li>
                ))}
              </ul>
            </section>
          )}

          {renderedProject.builders.length > 0 && (
            <section className="mt-10">
              <h3 className="blood-heading text-[20px] text-ink">Builders</h3>
              <div className="mt-3 border-t border-rule">
                {renderedProject.builders.map((b) => (
                  <button
                    key={b.handle}
                    type="button"
                    onClick={() => {
                      navigate({ to: "/", search: { builder: b.handle } });
                    }}
                    className="group flex w-full cursor-pointer items-center gap-3 border-b border-rule-2 py-2.5 text-left"
                  >
                    <BuilderAvatar
                      src={builderMap.get(b.handle.toLowerCase())?.avatar}
                      name={b.name}
                      handle={b.handle}
                      rounded="none"
                      className="portrait-mono h-10 w-10"
                      alt=""
                    />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[15px] font-medium text-ink transition-colors group-hover:text-blood-lit">
                        {b.name}
                      </span>
                      <span className="font-mono-tech block truncate text-xs text-ink-3">
                        @{b.handle}
                      </span>
                    </span>
                    {b.commits ? (
                      <span className="shrink-0 text-[13px] text-ink-3 tabular-nums">
                        {b.commits.toLocaleString()} commits
                      </span>
                    ) : null}
                  </button>
                ))}
              </div>
            </section>
          )}

          {relatedDispatches.length > 0 && (
            <section className="mt-10">
              <h3 className="blood-heading text-[20px] text-ink">
                Dispatches
                <span className="ml-2 font-normal text-ink-3 tabular-nums">
                  {relatedDispatches.length}
                </span>
              </h3>
              <div className="mt-3 border-t border-rule">
                {relatedDispatches.map((d) => (
                  <a
                    key={d.id}
                    href={d.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="group block border-b border-rule-2 py-3.5"
                  >
                    <span className="flex items-baseline justify-between gap-4 text-[13px] text-ink-3">
                      <span className="font-mono-tech truncate text-xs">
                        {d.tag ? `${d.tag} ` : ""}@{d.builderHandle}
                      </span>
                      <time dateTime={d.date} className="shrink-0">
                        {d.date}
                      </time>
                    </span>
                    <span className="mt-1 block text-[15px] leading-[1.5] text-ink-2 transition-colors group-hover:text-ink">
                      {d.summary}
                    </span>
                  </a>
                ))}
              </div>
            </section>
          )}

          {/* The shareable card, last: it restates the dossier for use elsewhere */}
          <section className="mt-10">
            <div className="flex items-baseline justify-between gap-4">
              <h3 className="blood-heading text-[20px] text-ink">Share card</h3>
              <a
                href={platePrimarySrc}
                target="_blank"
                rel="noopener noreferrer"
                className="tap text-[13px] text-ink-2 hover:text-ink"
              >
                {isLiveNew ? "OG card SVG" : "OG card PNG"}
                <ExternalLink className="h-3 w-3" />
              </a>
            </div>
            <div className="mt-3 aspect-[1200/630] overflow-hidden border border-rule bg-black">
              <SmoothImage
                src={platePrimarySrc}
                fallbackSrc={plateFallbackSrc}
                alt={`${renderedProject.name} telemetry card`}
                className="object-cover"
                loading="lazy"
                keepPrevious
              />
            </div>
          </section>
        </div>
      </aside>
    </div>
  );
}
