import { useEffect, useMemo, useRef, useState } from "react";
import { LedgerHead, LedgerRow } from "../components/LedgerRow";
import { Masthead } from "../components/Masthead";
import { useBloodDatasetContext } from "../data/bloodDatasetContext";
import { useStackLayers } from "../data/catalogClient";
import type { BloodDataset, BloodProjectItem } from "../data/types";
import { useProductNav } from "../lib/productNavContext";

interface StackPageProps {
  dataset: BloodDataset;
}

const CAPABILITY_READINESS: Array<{
  domain: string;
  tier: "std/" | "pkg/" | "Community" | "Early";
  note: string;
}> = [
  { domain: "HTTP & TLS", tier: "pkg/", note: "pkg/http, pkg/tls, pkg/tls.io" },
  { domain: "Native Desktop UI", tier: "pkg/", note: "pkg/ui, pkg/ui.app (26+ repos)" },
  { domain: "SQLite & Storage", tier: "pkg/", note: "pkg/sql, pkg/sql.sqlite, BloodDB" },
  { domain: "TUI & CLI Tools", tier: "pkg/", note: "pkg/tui, pkg/fuzzy, pkg/walk" },
  { domain: "Testing & Verification", tier: "pkg/", note: "pkg/verify, property & model checks" },
  { domain: "WebAssembly (wasm32)", tier: "std/", note: "Zero-import native wasm32 target" },
  { domain: "C / Native FFI", tier: "std/", note: "Manifest-gated Ffi { symbols } blocks" },
  { domain: "AI & MCP Servers", tier: "pkg/", note: "pkg/mcp, pkg/gguf, llama.blood" },
  { domain: "Graphics & 2D/3D", tier: "Community", note: "raylib-blood, Basalt, Systole, bgpu" },
  { domain: "Mobile (iOS / Android)", tier: "Community", note: "Blood Native, Bloodpack, ObjC/JNI" },
  { domain: "Editors & LSP", tier: "Community", note: "tree-sitter-blood, blood-lsp, ij-blood" },
  { domain: "CI & Packaging", tier: "Community", note: "Thorn, setup-blood, devcontainer" },
];

export function StackPage({ dataset }: StackPageProps) {
  const { isOverlayOpen, openProduct } = useProductNav();
  const rowRefs = useRef<Map<string, HTMLButtonElement>>(new Map());
  const [activeSlug, setActiveSlug] = useState<string | null>(null);

  const projectMap = useMemo(() => {
    const m = new Map<string, BloodProjectItem>();
    for (const p of dataset.projects) m.set(p.slug, p);
    return m;
  }, [dataset.projects]);

  const layers = useMemo(
    () =>
      dataset.stackLayers.map((layer) => ({
        ...layer,
        items: layer.projectSlugs
          .map((s) => projectMap.get(s))
          .filter((p): p is BloodProjectItem => Boolean(p)),
      })),
    [dataset.stackLayers, projectMap],
  );
  const largest = Math.max(1, ...layers.map((l) => l.items.length));
  const sectionRefs = useRef<Map<string, HTMLElement>>(new Map());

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
      <Masthead
        title="The Blood stack."
        lead={"Zero-unsafe compiler\u00a0→ package tooling\u00a0→ databases\u00a0→ native\u00a0& AI\u00a0runtimes"}
      >
        {dataset.stackLayers.length} vertical layers mapping how the Blood
        ecosystem builds from the self-hosted compiler core up to native mobile
        bundlers, databases, and local LLM inference.
      </Masthead>

      {/* Empirical Capability Readiness Strip ("Are We Blood Yet?") */}
      <section className="mb-12 border-t border-rule pt-6">
        <div className="flex flex-wrap items-baseline justify-between gap-4">
          <h2 className="blood-heading text-[20px] text-ink">
            Ecosystem capability readiness
          </h2>
          <span className="font-mono-tech text-xs text-ink-3">
            std/ · first-party pkg/ · community
          </span>
        </div>
        <div className="mt-4 grid grid-cols-1 gap-x-8 border-t border-rule sm:grid-cols-2 lg:grid-cols-3">
          {CAPABILITY_READINESS.map((item) => (
            <div
              key={item.domain}
              className="flex items-baseline justify-between gap-4 border-b border-rule-2 py-2.5 text-[13px]"
            >
              <div className="min-w-0">
                <div className="font-medium text-ink">{item.domain}</div>
                <div className="truncate text-[12px] text-ink-3">
                  {item.note}
                </div>
              </div>
              <span
                className={`font-mono-tech shrink-0 text-[11px] font-medium ${
                  item.tier === "std/" || item.tier === "pkg/"
                    ? "text-blood-lit"
                    : "text-ink-2"
                }`}
              >
                {item.tier}
              </span>
            </div>
          ))}
        </div>
      </section>

      {/* Section of the stack: one stratum per layer, depth drawn by repo count */}
      <nav aria-label="Stack layers" className="border-t border-rule">
        {layers.map((layer) => (
          <button
            key={layer.id}
            type="button"
            onClick={() =>
              sectionRefs.current
                .get(layer.id)
                ?.scrollIntoView({ block: "start", behavior: "smooth" })
            }
            className="group grid w-full cursor-pointer grid-cols-[2rem_minmax(0,1fr)_2rem] items-center gap-x-4 border-b border-rule-2 py-2.5 text-left max-sm:min-h-11 md:grid-cols-[2rem_minmax(0,18rem)_minmax(0,1fr)_2rem]"
          >
            <span className="text-[13px] font-medium text-blood-lit tabular-nums">
              {layer.index}
            </span>
            <span className="truncate text-[15px] font-medium text-ink">
              {layer.name}
            </span>
            <span aria-hidden="true" className="hidden h-3 md:block">
              <span
                className={`block h-full transition-colors group-hover:bg-blood-lit ${
                  layer.index === "01" ? "bg-blood" : "bg-ink-2"
                }`}
                style={{ width: `${(layer.items.length / largest) * 100}%` }}
              />
            </span>
            <span className="text-right text-[13px] text-ink-2 tabular-nums">
              {layer.items.length}
            </span>
          </button>
        ))}
      </nav>

      <div className="pb-10">
        {layers.map((layer) => (
          <section
            key={layer.id}
            ref={(el) => {
              if (el) sectionRefs.current.set(layer.id, el);
              else sectionRefs.current.delete(layer.id);
            }}
            className="grid scroll-mt-14 grid-cols-1 gap-x-16 gap-y-6 pt-20 lg:grid-cols-[320px_minmax(0,1fr)]"
          >
            <header className="lg:sticky lg:top-20 lg:self-start">
              <div className="blood-display -ml-[0.03em] text-[60px] text-blood tabular-nums lg:text-[96px]">
                {layer.index}
              </div>
              <h2 className="blood-heading mt-4 text-[26px] text-ink">
                {layer.name}
              </h2>
              <p className="mt-2 text-[15px] leading-[1.45] text-ink-2">
                {layer.description}
              </p>
              <p className="mt-3 text-[13px] leading-[1.45] text-ink-3">
                {layer.subtitle}. {layer.items.length} repos.
              </p>
            </header>

            <div>
              <LedgerHead />
              <div className="border-t border-rule lg:border-t-0">
                {layer.items.map((p) => (
                  <LedgerRow
                    key={p.slug}
                    project={p}
                    active={activeSlug === p.slug}
                    ref={(el) => {
                      if (el) rowRefs.current.set(p.slug, el);
                      else rowRefs.current.delete(p.slug);
                    }}
                    onMouseEnter={() => setActiveSlug(p.slug)}
                    onClick={() => openProduct(p.slug)}
                  />
                ))}
              </div>
            </div>
          </section>
        ))}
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
