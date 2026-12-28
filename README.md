# BLOOD INDEX

Live ecosystem radar, constellation graph, and telemetry index for the **Blood** programming language (`anomalyco/blood`, `blood-lang.org`). Built with a pure `#000000` architectural ledger and surgical crimson (`#dc1f3a`) accents, served internally at `https://blood.minpeter.internal`.

## Features

- **Curated Ledger & Inspection Plate (`/`, `/p/$slug`)**: Verified Blood-native repositories (official `@anomalyco` core repos + curated community projects across AI, Native/Mobile, Systems/DB, CLI, Web/WASM, Games, and DevTools) paired with a sticky right-hand dark-deep telemetry plate and `Ledger | Table` toggle.
- **Releases & Changelog (`/feed`)**: Chronological stream of compiler releases, community launches, and ecosystem milestones filterable by kind, builder, and text.
- **Builders Directory (`/team`, `/team?builder=<handle>`)**: Full builder profiles with GitHub stars, Blood LOC totals, deep-link highlighting, and one-click index/releases/graph filtering.
- **Ecosystem Pulse (`/pulse`)**: Responsive interactive SVG charts for daily repo creation velocity, live-synced `anomalyco/blood` star curve, core compiler subsystem LOC breakdown, category distribution, and Top Blood LOC leaderboard.
- **The Blood Stack (`/stack`)**: 7 vertical layers from `01 Compiler & Language Core` up to `07 AI Inference, Agents & Creative`.
- **Builder × Project Constellation Graph (`/graph`)**: 60fps HiDPI HTML5 Canvas graph with `Constellation` and `Stack orbit` modes, hover/tap isolation, node dragging, zoom/pan/two-finger pinch, and Inspector HUD.
- **Keyboard-First Navigation**: Global `⌘K` super-search with shorthand facets (`by:`, `cat:`, `target:`, `is:official`, `is:live`, `has:demo`), `g i`/`g f`/`g t`/`g p`/`g s`/`g g` route chords, `j`/`k`+`Enter`, `/`, `?`, and `←`/`→`/`Esc` in the project dossier drawer.
- **Auto-Sync, Agent APIs & Dynamic OG Cards**: Cloudflare Worker (`worker/`) with 6-hour Cron (`0 */6 * * *`), optional `LIVE_KV` + Edge Cache API, `/api/live`, `/api/health`, `/api/projects`, `/api/builders`, `/llms.txt`, `/.well-known/agent.json`, pre-rendered 1200×630 PNG OG cards (`public/og/`), live `/og/*.svg`, and `HTMLRewriter` social meta injection.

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
