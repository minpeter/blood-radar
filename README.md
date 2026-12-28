# BLOOD INDEX

Live ecosystem radar, constellation graph, and telemetry index for the **Blood** programming language (`anomalyco/blood`, `blood-lang.org`). Built with a pure `#000000` architectural ledger and surgical crimson (`#dc1f3a`) accents, live at `https://blood.minpeter.com`.

## Features

- **Curated Ledger, Table & Lazy Dossier Plate (`/`, `/table`, `/p/$slug`)**: 170 verified Blood-native repositories (15 official `@anomalyco` core repos + 155 curated community projects across AI, Native/Mobile, Systems/DB, CLI, Web/WASM, Games, and DevTools) with a sticky telemetry plate, homonym/clone quarantine, and lazy-loaded **Manifest & Purity** dossiers (`workspace.blood`/`package.blood` toolchain pin, pre-`v0.0.23` 7-GHSA audit, FFI boundary posture, authority `caps`, unique vs. vendored LOC bar, and one-click `README badge` copy).
- **Releases & Changelog (`/feed`)**: Chronological stream of compiler releases, community launches, and ecosystem milestones filterable by kind, builder, and text.
- **Builders Directory (`/team`, `/team?builder=<handle>`)**: Full builder profiles with GitHub stars, Blood LOC totals, deep-link highlighting, and one-click index/releases/graph filtering.
- **Ecosystem Pulse (`/pulse`)**: Interactive SVG charts for daily repo creation velocity, live-synced `anomalyco/blood` star curve, **Ecosystem Code Purity** (unique original vs. shared/vendored LOC), purity-filtered Unique LOC leaderboard, and **Compiler Evolution & Security Hardening** ledger.
- **The Blood Stack (`/stack`)**: 12-domain **Ecosystem Capability Readiness** strip (`std/` · `pkg/` · `Community`) paired with 7 vertical layers from `01 Compiler & Language Core` up to `07 AI Inference, Agents & Creative`.
- **Constellation & Dependency Graph (`/graph`, `/graph?lens=deps`)**: 60fps HiDPI HTML5 Canvas graph with `Builders | Dependencies` lens toggle (real `package.blood` first-party `pkg/*` and `.Git` cross-repo hubs), `Constellation | Stack orbit` layouts, hover/tap isolation, node dragging, zoom/pan/pinch, and Inspector HUD.
- **Keyboard-First Navigation**: Global `⌘K` super-search with shorthand facets (`by:`, `cat:`, `target:`, `is:official`, `is:live`, `has:demo`), `g i`/`g f`/`g t`/`g p`/`g s`/`g g` route chords, `j`/`k`+`Enter`, `/`, `?`, and `←`/`→`/`Esc` in the project dossier drawer.
- **Auto-Sync, Syndication, Badges & Machine APIs**: Cloudflare Worker (`worker/`) with 6-hour Cron (`0 */6 * * *`), `LIVE_KV` + Edge Cache API + weak `ETag`/`304`, `/api/live`, `/api/health`, `/api/projects`, `/api/search`, `/api/projects/:slug` (with manifest dossier), `/api/builders`, `/feed.xml` (RSS 2.0), `/feed.json` (JSON Feed 1.1), `/sitemap.xml`, `/openapi.json`, `/llms.txt`, `/llms-full.txt`, `/.well-known/agent.json`, live SVG README badges (`/badge/ecosystem.svg`, `/badge/:owner/:repo.svg`), pre-rendered 1200×630 PNG OG cards (`public/og/`), live `/og/*.svg`, and `HTMLRewriter` social meta + JSON-LD + `<noscript>` injection.

## Commands

```bash
bun install
bun run dev           # Local dev server (cf dev)
bun run harvest       # Refresh raw GitHub ecosystem JSON via gh/GitHub API
bun run compile-data  # Compile src/data/generated.json & workerCatalog.json
bun run generate-og   # Pre-render 1200x630 PNG OG cards + icons via @resvg/resvg-js
bun run sync          # Refresh upstream snapshots + harvest + compile + regenerate OG cards
bun test              # Run unit & worker tests
bun run build         # tsc -b && cf build
bun run preview       # Serve built Cloudflare Worker locally (vite preview)
```
