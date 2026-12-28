import { useEffect, useMemo, useRef, useState } from "react";
import { parseAsBoolean, parseAsString, useQueryState } from "nuqs";
import { useNavigate } from "@tanstack/react-router";
import { BuilderAvatar } from "../components/BuilderAvatar";
import { Masthead } from "../components/Masthead";
import { SearchField } from "../components/SearchField";
import { useBloodDatasetContext } from "../data/bloodDatasetContext";
import {
  coreDispatchCountByBuilder,
  hydrateBuildersWithExtra,
  useBuildersExtra,
} from "../data/catalogClient";
import type { BloodDataset, BloodProjectItem } from "../data/types";
import { formatLoc, formatNumber } from "../lib/format";
import { useProductNav } from "../lib/productNavContext";

interface TeamPageProps {
  dataset: BloodDataset;
  dispatchCountMap?: Map<string, number>;
}

// Placeholder copy from the harvester that says nothing about the person.
const GENERIC_ROLE = /^(blood )?ecosystem (builder( \(\d+ projects\))?|organization)$/i;
const GENERIC_BIO = /^shipping open-source projects in the blood ecosystem/i;

/** One descriptive line per builder: their own bio, else a non-generic role. */
function describeBuilder(role: string, bio: string): string | null {
  const ownBio = bio.trim();
  if (ownBio && !GENERIC_BIO.test(ownBio)) return ownBio;
  return GENERIC_ROLE.test(role.trim()) ? null : role;
}

export function TeamPage({ dataset, dispatchCountMap }: TeamPageProps) {
  const navigate = useNavigate();
  const { isOverlayOpen, openProduct } = useProductNav();
  const [focusedBuilder, setFocusedBuilder] = useQueryState(
    "builder",
    parseAsString,
  );
  const [searchQuery, setSearchQuery] = useQueryState(
    "q",
    parseAsString.withDefault(""),
  );
  const [multiOnly, setMultiOnly] = useQueryState(
    "multi",
    parseAsBoolean.withDefault(false),
  );

  const searchRef = useRef<HTMLInputElement | null>(null);
  const cardRefs = useRef<Map<string, HTMLElement>>(new Map());
  const [activeHandle, setActiveHandle] = useState<string | null>(
    focusedBuilder || null,
  );

  const projectMap = useMemo(() => {
    const m = new Map<string, BloodProjectItem>();
    for (const p of dataset.projects) m.set(p.slug, p);
    return m;
  }, [dataset.projects]);

  const dispatchCountByBuilder = useMemo(() => {
    if (dispatchCountMap) return dispatchCountMap;
    const m = new Map<string, number>();
    for (const d of dataset.dispatches) {
      const k = d.builderHandle.toLowerCase();
      m.set(k, (m.get(k) || 0) + 1);
    }
    return m;
  }, [dispatchCountMap, dataset.dispatches]);

  const visibleBuilders = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return dataset.builders.filter((b) => {
      if (multiOnly && b.projectSlugs.length < 2) return false;
      if (q) {
        const hay = [
          b.name,
          b.handle,
          b.role,
          b.bio,
          b.location || "",
          ...b.projectSlugs,
        ]
          .join(" ")
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [dataset.builders, searchQuery, multiOnly]);

  // Scroll to deep-linked ?builder=<handle>
  useEffect(() => {
    if (!focusedBuilder) return;
    const match = dataset.builders.find(
      (b) => b.handle.toLowerCase() === focusedBuilder.toLowerCase(),
    );
    if (match) {
      setActiveHandle(match.handle);
      requestAnimationFrame(() => {
        cardRefs.current.get(match.handle.toLowerCase())?.scrollIntoView({
          block: "center",
          behavior: "smooth",
        });
      });
    }
  }, [focusedBuilder, dataset.builders]);

  // `/`, `j`/`k`, `Enter` navigation across builder cards
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (isOverlayOpen) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const tag = document.activeElement?.tagName;
      const typing = tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT";
      if (e.key === "/" && !typing) {
        e.preventDefault();
        searchRef.current?.focus();
        return;
      }
      if (e.key === "Escape" && typing && searchQuery) {
        setSearchQuery("");
        return;
      }
      if (typing || visibleBuilders.length === 0) return;

      if (e.key === "j" || e.key === "ArrowDown") {
        e.preventDefault();
        const idx = visibleBuilders.findIndex(
          (b) => b.handle.toLowerCase() === activeHandle?.toLowerCase(),
        );
        const next = visibleBuilders[(idx + 1) % visibleBuilders.length];
        if (next) {
          setActiveHandle(next.handle);
          cardRefs.current
            .get(next.handle.toLowerCase())
            ?.scrollIntoView({ block: "nearest", behavior: "smooth" });
        }
      } else if (e.key === "k" || e.key === "ArrowUp") {
        e.preventDefault();
        const idx = visibleBuilders.findIndex(
          (b) => b.handle.toLowerCase() === activeHandle?.toLowerCase(),
        );
        const prev =
          visibleBuilders[idx <= 0 ? visibleBuilders.length - 1 : idx - 1];
        if (prev) {
          setActiveHandle(prev.handle);
          cardRefs.current
            .get(prev.handle.toLowerCase())
            ?.scrollIntoView({ block: "nearest", behavior: "smooth" });
        }
      } else if (e.key === "Enter" && activeHandle) {
        const activeTag = document.activeElement?.tagName;
        if (activeTag === "A" || activeTag === "BUTTON") return;
        e.preventDefault();
        navigate({ to: "/", search: { builder: activeHandle } });
      }
    };

    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [
    visibleBuilders,
    activeHandle,
    isOverlayOpen,
    navigate,
    searchQuery,
    setSearchQuery,
  ]);

  const hasFilters = Boolean(searchQuery.trim() || multiOnly || focusedBuilder);
  const resetFilters = () => {
    setSearchQuery("");
    setMultiOnly(false);
    setFocusedBuilder(null);
    setActiveHandle(null);
  };

  return (
    <div className="animate-view-enter mx-auto max-w-[1380px] px-5 sm:px-8">
      <Masthead title="The builders." lead="Ecosystem directory">
        {dataset.builders.length} core contributors, independent authors, and
        orgs shipping in Blood. Select any name to filter the index.
      </Masthead>

      <section className="grid items-center gap-x-12 border-y border-rule pt-2 pb-1 lg:grid-cols-[minmax(0,1.32fr)_minmax(min-content,1fr)] lg:py-0">
        <SearchField
          value={searchQuery}
          onChange={setSearchQuery}
          placeholder="Search by name, @handle, or project..."
          clearLabel="Clear builder search"
          inputRef={searchRef}
        />

        <div className="flex flex-wrap items-center gap-x-5">
          <button
            type="button"
            aria-pressed={multiOnly}
            onClick={() => setMultiOnly((v) => !v)}
            className="ctl"
          >
            Multi-project builders
          </button>
          {hasFilters && (
            <button
              type="button"
              onClick={resetFilters}
              className="ctl underline decoration-ink-3 underline-offset-4"
            >
              {focusedBuilder ? `Clear @${focusedBuilder}` : "Reset"}
            </button>
          )}
          <span className="ml-auto text-[13px] text-ink-3 tabular-nums">
            {visibleBuilders.length} shown
          </span>
        </div>
      </section>

      {visibleBuilders.length === 0 ? (
        <div className="py-24">
          <p className="blood-heading text-[24px] text-ink">
            No Blood builders match that filter.
          </p>
          <p className="mt-2 text-[15px] text-ink-2">
            Try clearing the search query or multi-project filter.
          </p>
          <button type="button" onClick={resetFilters} className="btn mt-6">
            Clear filters
          </button>
        </div>
      ) : (
        <section className="-mt-px grid grid-cols-1 gap-x-8 pb-20 md:grid-cols-2 lg:grid-cols-3 lg:gap-x-12">
          {visibleBuilders.map((b, idx) => {
            const isHighlighted =
              activeHandle?.toLowerCase() === b.handle.toLowerCase();
            const releases =
              dispatchCountByBuilder.get(b.handle.toLowerCase()) || 0;
            const about = describeBuilder(b.role, b.bio);
            const hidden = b.projectSlugs.length - 8;
            return (
              <article
                key={b.handle}
                ref={(el) => {
                  const k = b.handle.toLowerCase();
                  if (el) cardRefs.current.set(k, el);
                  else cardRefs.current.delete(k);
                }}
                className={`group relative flex flex-col border-t pt-5 pb-9 ${
                  isHighlighted ? "border-blood-lit" : "border-rule"
                }`}
              >
                {isHighlighted && (
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute -inset-x-3.5 top-0 bottom-4 -z-0 bg-blood/10"
                  />
                )}
                <div className="relative flex items-start gap-4">
                  <BuilderAvatar
                    src={b.avatar}
                    name={b.name}
                    handle={b.handle}
                    rounded="none"
                    loading={idx < 9 ? "eager" : "lazy"}
                    decoding={idx < 9 ? "sync" : "async"}
                    className="portrait-mono h-[88px] w-[88px] text-[20px]"
                    alt=""
                  />
                  <div className="min-w-0 flex-1">
                    <h2 className="blood-heading truncate text-[22px] text-ink">
                      {b.name}
                    </h2>
                    <a
                      href={b.githubUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="font-mono-tech -my-3.5 block truncate py-3.5 text-xs text-ink-3 transition-colors hover:text-blood-lit"
                    >
                      @{b.handle}
                    </a>
                    <p className="mt-3 flex flex-wrap gap-x-4 text-[13px] text-ink-2 tabular-nums">
                      <span>
                        {formatNumber(b.totalStars)}
                        <span className="star ml-0.5">★</span>
                      </span>
                      {b.totalLoc > 0 && <span>{formatLoc(b.totalLoc)}</span>}
                    </p>
                  </div>
                </div>

                {about && (
                  <p className="relative mt-4 line-clamp-3 text-[15px] leading-[1.5] text-ink-2">
                    {about}
                  </p>
                )}

                {b.projectSlugs.length > 0 && (
                  <div className="relative mt-3 flex flex-wrap gap-x-4 text-[15px] font-medium text-ink sm:pointer-fine:gap-y-1">
                    {b.projectSlugs.slice(0, 8).map((slug) => (
                      <button
                        key={slug}
                        type="button"
                        onClick={() => openProduct(slug)}
                        className="tap hover:text-blood-lit"
                      >
                        {projectMap.get(slug)?.name || slug}
                      </button>
                    ))}
                    {hidden > 0 && (
                      <button
                        type="button"
                        onClick={() =>
                          navigate({ to: "/", search: { builder: b.handle } })
                        }
                        className="tap font-normal text-ink-3 hover:text-ink"
                      >
                        {hidden} more
                      </button>
                    )}
                  </div>
                )}

                <div className="relative mt-auto flex flex-wrap items-center gap-x-4 pt-4 sm:gap-x-5 text-[13px] text-ink-3">
                  {b.projectSlugs.length > 0 && (
                    <button
                      type="button"
                      onClick={() =>
                        navigate({ to: "/", search: { builder: b.handle } })
                      }
                      className="tap text-ink-2 hover:text-ink"
                    >
                      Filter index ({b.projectSlugs.length})
                    </button>
                  )}
                  {releases > 0 && (
                    <button
                      type="button"
                      onClick={() =>
                        navigate({ to: "/feed", search: { builder: b.handle } })
                      }
                      className="tap hover:text-ink"
                    >
                      Releases ({releases})
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() =>
                      navigate({
                        to: "/graph",
                        search: { node: `b:${b.handle.toLowerCase()}` },
                      })
                    }
                    className="tap hover:text-ink"
                  >
                    Graph
                  </button>
                  <a
                    href={b.githubUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="tap hover:text-ink"
                  >
                    GitHub
                  </a>
                  {b.xUrl && (
                    <a
                      href={b.xUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="tap hover:text-ink"
                    >
                      X
                    </a>
                  )}
                </div>
              </article>
            );
          })}
        </section>
      )}
    </div>
  );
}

export function TeamRoute() {
  const { dataset } = useBloodDatasetContext();
  const { extra, loaded } = useBuildersExtra();
  const fullDataset = useMemo(
    () => ({
      ...dataset,
      builders: hydrateBuildersWithExtra(dataset.builders, extra),
    }),
    [dataset, extra],
  );
  if (!loaded && !extra) {
    return <div className="min-h-[60vh] bg-black" aria-busy="true" />;
  }
  return (
    <TeamPage
      dataset={fullDataset}
      dispatchCountMap={coreDispatchCountByBuilder}
    />
  );
}
