# BLOOD INDEX

Live ecosystem radar, constellation graph, and telemetry index for the **Blood** programming language (`anomalyco/blood`, `blood-lang.org`). Modeled on `anomaly-radar` v1.1 with a pure `#000000` architectural ledger and surgical crimson (`#dc1f3a`) accents.

## Features

- **Curated Ledger & Inspection Plate (`/`, `/p/$slug`)**: 140 curated Blood repositories (17 official `@anomalyco` core repos + 123 community projects across AI, Native/Mobile, Systems/DB, CLI, Web/WASM, Games, and DevTools) paired with a sticky right-hand dark-deep telemetry plate and `Ledger | Table` toggle.
- **Releases & Changelog (`/feed`)**: Chronological stream of compiler releases (`v0.0.19`–`v0.0.25`), community launches, and ecosystem milestones filterable by kind, builder, and text.
- **Builders Directory (`/team`, `/team?builder=<handle>`)**: 117 builders and orgs with GitHub stars, Blood LOC totals, deep-link highlighting, and one-click index/graph filtering.
- **Ecosystem Pulse (`/pulse`)**: Pure-SVG growth charts for daily repo creation velocity, `anomalyco/blood` star curve (1 → 16.4K+), core compiler subsystem LOC breakdown, category distribution, and Top Blood LOC leaderboard (`3,672+` tracked repos / `109.25M` LOC).
- **The Blood Stack (`/stack`)**: 7 vertical layers from `01 Compiler & Language Core` up to `07 AI Inference, Agents & Creative`.
- **Builder × Project Constellation Graph (`/graph`)**: 60fps HiDPI HTML5 Canvas graph with `Constellation` and `Stack orbit` modes, hover/click isolation, node dragging, zoom/pan/pinch, and Inspector HUD.
- **Keyboard-First Navigation**: Global `⌘K` super-search with shorthand facets (`by:`, `cat:`, `target:`, `is:official`, `is:live`, `has:demo`), `g i`/`g f`/`g t`/`g p`/`g s`/`g g` route chords, `j`/`k`+`Enter`, `/`, `?`, and `←`/`→`/`Esc` in the project dossier drawer.
- **Auto-Sync & Dynamic OG Cards**: Cloudflare Worker (`worker/`) with 6-hour Cron (`0 */6 * * *`), optional `LIVE_KV` + Edge Cache API, `/api/live` & `/api/health`, pre-rendered 1200×630 PNG OG cards (`public/og/`), live `/og/*.svg`, and `HTMLRewriter` social meta injection.

## Commands

```bash
bun install
bun run dev           # Vite dev server
bun run harvest       # Refresh raw GitHub ecosystem JSON via gh/GitHub API
bun run compile-data  # Compile src/data/generated.json & workerCatalog.json
bun run generate-og   # Pre-render 1200x630 PNG OG cards via @resvg/resvg-js
bun run sync          # Re-harvest + compile + regenerate OG cards
bun test              # Run unit & worker tests
bun run build         # tsc -b && cf build
bun run deploy        # Deploy to Cloudflare Workers (blood.minpeter.com)
```
