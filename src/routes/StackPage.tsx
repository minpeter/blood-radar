import { useEffect, useMemo, useRef, useState } from "react";
import { useBloodDatasetContext } from "../data/bloodDatasetContext";
import { useStackLayers } from "../data/catalogClient";
import type { BloodDataset, BloodProjectItem } from "../data/types";
import { formatLoc, formatNumber } from "../lib/format";
import { useProductNav } from "../lib/productNavContext";

interface StackPageProps {
  dataset: BloodDataset;
}

export function StackPage({ dataset }: StackPageProps) {
  const { isOverlayOpen, openProduct } = useProductNav();
  const rowRefs = useRef<Map<string, HTMLButtonElement>>(new Map());
  const [activeSlug, setActiveSlug] = useState<string | null>(null);

  const projectMap = useMemo(() => {
    const m = new Map<string, BloodProjectItem>();
    for (const p of dataset.projects) m.set(p.slug, p);
    return m;
  }, [dataset.projects]);

  const flatSlugs = useMemo(() => {
    const list: string[] = [];
    for (const layer of dataset.stackLayers) {
      for (const s of layer.projectSlugs) {
        if (projectMap.has(s)) list.push(s);
      }
    }
    return list;
  }, [dataset.stackLayers, projectMap]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (isOverlayOpen) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const tag = document.activeElement?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      if (flatSlugs.length === 0) return;

      if (e.key === "j" || e.key === "ArrowDown") {
        e.preventDefault();
        const idx = activeSlug ? flatSlugs.indexOf(activeSlug) : -1;
        const next = flatSlugs[(idx + 1) % flatSlugs.length];
        if (next) {
          setActiveSlug(next);
          rowRefs.current
            .get(next)
            ?.scrollIntoView({ block: "nearest", behavior: "smooth" });
        }
      } else if (e.key === "k" || e.key === "ArrowUp") {
        e.preventDefault();
        const idx = activeSlug ? flatSlugs.indexOf(activeSlug) : -1;
        const prev = flatSlugs[idx <= 0 ? flatSlugs.length - 1 : idx - 1];
        if (prev) {
          setActiveSlug(prev);
          rowRefs.current
            .get(prev)
            ?.scrollIntoView({ block: "nearest", behavior: "smooth" });
        }
      } else if (e.key === "Enter" && activeSlug) {
        const activeTag = document.activeElement?.tagName;
        if (activeTag === "A" || activeTag === "BUTTON") return;
        e.preventDefault();
        openProduct(activeSlug);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [flatSlugs, activeSlug, isOverlayOpen, openProduct]);

  return (
    <div className="animate-view-enter mx-auto max-w-[1380px] px-5 sm:px-8">
      <section className="border-b border-white/[0.12] pt-12 pb-10">
        <div className="flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <div className="blood-eyebrow mb-2 text-[#ff5a70]">
              Vertical Architecture
            </div>
            <h1 className="blood-display text-4xl sm:text-6xl text-white">
              The Blood stack.
            </h1>
          </div>
          <div className="max-w-md space-y-2 lg:text-right">
            <p className="font-mono-tech text-xs text-white/75">
              Zero-unsafe compiler → package tooling → databases → native &amp;
              AI runtimes
            </p>
            <p className="text-[13px] leading-relaxed text-white/66">
              {dataset.stackLayers.length} vertical layers mapping how the Blood
              ecosystem builds from the self-hosted compiler core up to native
              mobile bundlers, databases, and local LLM inference.
            </p>
          </div>
        </div>
      </section>

      <div className="divide-y divide-white/[0.12] pb-16">
        {dataset.stackLayers.map((layer) => {
          const items = layer.projectSlugs
            .map((s) => projectMap.get(s))
            .filter((p): p is BloodProjectItem => Boolean(p));

          return (
            <section
              key={layer.id}
              className="grid grid-cols-1 gap-8 py-12 lg:grid-cols-[340px_1fr] lg:gap-14"
            >
              <div className="space-y-3 lg:sticky lg:top-[84px] lg:self-start">
                <div className="blood-eyebrow text-[#ff5a70]">
                  Layer {layer.index} · {items.length} repos
                </div>
                <h2 className="blood-heading text-2xl sm:text-3xl text-white">
                  {layer.name}
                </h2>
                <p className="font-mono-tech text-xs text-white/55">
                  {layer.subtitle}
                </p>
                <p className="text-sm leading-relaxed text-white/66">
                  {layer.description}
                </p>
              </div>

              <div className="divide-y divide-white/[0.08]">
                {items.map((p) => {
                  const isActive = activeSlug === p.slug;
                  return (
                    <button
                      key={p.slug}
                      ref={(el) => {
                        if (el) rowRefs.current.set(p.slug, el);
                        else rowRefs.current.delete(p.slug);
                      }}
                      type="button"
                      data-active={isActive ? "true" : "false"}
                      onMouseEnter={() => setActiveSlug(p.slug)}
                      onClick={() => openProduct(p.slug)}
                      className="ledger-row group flex w-full cursor-pointer items-start justify-between gap-4 py-4 pr-3 pl-3.5 text-left"
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2.5">
                          <span
                            className={`blood-heading text-lg ${
                              isActive
                                ? "text-white"
                                : "text-white/88 group-hover:text-white"
                            }`}
                          >
                            {p.name}
                          </span>
                          {p.official && (
                            <span className="font-mono-tech border border-[#dc1f3a]/55 bg-[#dc1f3a]/12 px-1.5 py-0.5 text-[9px] uppercase tracking-[0.08em] text-[#ff5a70]">
                              Core
                            </span>
                          )}
                          <span className="font-mono-tech text-[10px] text-white/54">
                            @{p.builders[0]?.handle || "anomalyco"}
                          </span>
                          {p.bloodLoc && p.bloodLoc > 0 && (
                            <span className="font-mono-tech text-[10px] text-white/54">
                              {formatLoc(p.bloodLoc)}
                            </span>
                          )}
                        </div>
                        <p className="mt-1.5 line-clamp-1 text-xs text-white/64">
                          {p.tagline}
                        </p>
                      </div>
                      <div className="shrink-0 pt-1 font-mono-tech text-xs text-white/62">
                        {p.stars > 0 ? `${formatNumber(p.stars)}★` : "—"}
                      </div>
                    </button>
                  );
                })}
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
}

export function StackRoute() {
  const { dataset } = useBloodDatasetContext();
  const { stackLayers, loaded } = useStackLayers();
  const fullDataset = useMemo(
    () => ({ ...dataset, stackLayers }),
    [dataset, stackLayers],
  );
  if (!loaded && stackLayers.length === 0) {
    return <div className="min-h-[60vh] bg-black" aria-busy="true" />;
  }
  return <StackPage dataset={fullDataset} />;
}
