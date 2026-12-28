import fs from "node:fs";
import path from "node:path";
import { encodeSplitClientCatalog } from "../src/data/compactTypes";
import { isExcludedRepo } from "../src/data/curation";
import type {
  BloodDataset,
  BloodProjectItem,
  BuilderCredit,
  BuilderProfile,
  DispatchItem,
  EcosystemPulse,
  ProjectCategory,
  ProjectDossier,
  ProjectDossierMap,
  ProjectStatus,
  StackLayer,
  WorkerCatalog,
} from "../src/data/types";

const ROOT = process.cwd();
const RESEARCH = path.join(ROOT, "research");
const OUT_GENERATED = path.join(ROOT, "src/data/generated.json");
const OUT_WORKER = path.join(ROOT, "src/data/workerCatalog.json");
const OUT_CLIENT_DIR = path.join(ROOT, "src/data/client");

interface HarvestedRepo {
  full_name: string;
  name: string;
  owner: { login: string; type?: string; avatar_url?: string };
  html_url: string;
  description: string | null;
  homepage: string | null;
  stargazers_count: number;
  forks_count: number;
  open_issues_count: number;
  language: string | null;
  topics?: string[];
  license?: { spdx_id?: string | null } | null;
  created_at: string;
  updated_at: string;
  pushed_at: string;
  archived: boolean;
  fork: boolean;
}

interface HarvestedRelease {
  tag_name: string;
  name: string | null;
  body: string | null;
  published_at: string;
  html_url: string;
}

interface HarvestedUser {
  login: string;
  name: string | null;
  bio: string | null;
  avatar_url: string;
  html_url: string;
  blog: string | null;
  location: string | null;
  twitter_username: string | null;
  followers: number;
  public_repos: number;
  type: string;
}

interface HarvestData {
  harvestedAt: string;
  topicBloodLangTotal: number;
  repos: HarvestedRepo[];
  bloodReleases: HarvestedRelease[];
  latestReleases: Record<string, HarvestedRelease>;
  coreContributors: Array<{ login: string; contributions: number; avatar_url: string }>;
  users: Record<string, HarvestedUser>;
}

interface BloodWatchData {
  date: string;
  capturedAt: string;
  totals: {
    repos: number;
    owners: number;
    files: number;
    lines: number;
    codeLines: number;
    grossLines?: number;
    grossFiles?: number;
    duplicateLines?: number;
    coreStars: number;
    coreForks: number;
  };
  core: {
    areas: Array<{ name: string; files: number; lines: number; codeLines: number }>;
    releases: Array<{ tag: string; at: string }>;
  };
  repoCreation: Array<{ date: string; created: number; cumulative: number; partial: boolean }>;
  starHistory: Array<{ at: string; stars: number }>;
  repos: Array<{
    name: string;
    group: string;
    files: number;
    lines: number;
    codeLines: number;
    uniqueLines?: number;
    sharedLines?: number;
    testLines?: number;
    bloodShare: number;
    stars: number;
    forks: number;
  }>;
}

interface RawManifestDossier {
  repo: string;
  hasWorkspaceBlood?: boolean;
  hasPackageBlood?: boolean;
  hasPackageLock?: boolean;
  toolchains?: string[];
  caps?: string[];
  directFfi?: boolean;
  depAllowFfi?: boolean;
  ffiSymbolCount?: number;
  ffiLibs?: string[];
  deps?: Array<{
    name: string | null;
    source: string | null;
    url?: string | null;
  }>;
}

interface CuratedOverride {
  slug?: string;
  name?: string;
  tagline?: string;
  category?: ProjectCategory;
  status?: ProjectStatus;
  featured?: boolean;
  stackLayer?: string;
  targets?: string[];
  highlights?: string[];
}

const CURATED_OVERRIDES: Record<string, CuratedOverride> = {
  "anomalyco/blood": {
    slug: "blood",
    name: "Blood",
    tagline:
      "Self-hosting systems language compiling to native code & WebAssembly with typed effects, ownership checks, and zero GC.",
    category: "Official & Core",
    status: "official",
    featured: true,
    stackLayer: "compiler",
    targets: ["Native", "WASM", "macOS", "Linux", "Windows"],
    highlights: [
      "Incremental `blood check` rechecks a 1-line edit across 3.6M lines in ~0.2s.",
      "Compile-time ownership without GC or lifetime annotations, plus typed `needs { ... }` effects.",
      "Ships batteries-included packages for native UI, SQLite, HTTP, property testing, and model checking.",
    ],
  },
  "anomalyco/bloodshot": {
    slug: "bloodshot",
    name: "Bloodshot",
    tagline: "Code-first film studio and programmable video compositor written in Blood.",
    category: "Official & Core",
    status: "official",
    featured: true,
    stackLayer: "creative",
    targets: ["Native", "macOS", "Linux"],
    highlights: [
      "First-party Anomaly programmable motion & video studio built directly on Blood.",
      "Combines deterministic frame rendering with code-driven timelines.",
    ],
  },
  "anomalyco/thorn": {
    slug: "thorn",
    name: "Thorn",
    tagline: "Package manager and build system with JavaScript recipes, written in Blood.",
    category: "Official & Core",
    status: "official",
    featured: true,
    stackLayer: "toolchain",
    targets: ["Native", "macOS", "Linux"],
    highlights: [
      "Anomaly's first-party build orchestrator and package manager implemented in Blood.",
    ],
  },
  "anomalyco/thorn-packages": {
    slug: "thorn-packages",
    name: "thorn-packages",
    tagline: "Official default package registry and recipe index for the Thorn package manager.",
    category: "Official & Core",
    status: "official",
    stackLayer: "toolchain",
    targets: ["Registry", "CLI"],
  },
  "anomalyco/blood-web": {
    slug: "blood-web",
    name: "blood-web",
    tagline: "Unified web framework for Blood supporting SSG, SSR, streaming, islands, live, and SPA.",
    category: "Official & Core",
    status: "official",
    featured: true,
    stackLayer: "web",
    targets: ["Native", "WASM", "Web"],
    highlights: [
      "Official full-stack web framework targeting both native Blood HTTP servers and browser WASM.",
    ],
  },
  "anomalyco/blood-watch": {
    slug: "blood-watch",
    name: "Blood Watch",
    tagline: "Official Blood GitHub census & deduplicated LOC tracker — collector, SSG, OG rasterizer & WASM client in pure Blood.",
    category: "Official & Core",
    status: "official",
    featured: true,
    stackLayer: "toolchain",
    targets: ["Native", "WASM", "Web"],
    highlights: [
      "Zero TypeScript or npm: pure Blood CLI, pure-Blood TrueType PNG OG generator, and zero-import wasm32 client.",
      "Tracks deduplicated `.blood` LOC across every public repository on GitHub.",
    ],
  },
  "anomalyco/bpack": {
    slug: "bpack",
    name: "bpack",
    tagline: "Rootless Linux OCI container image builder from Dockerfiles in Blood — no Docker or BuildKit daemon.",
    category: "Official & Core",
    status: "official",
    featured: true,
    stackLayer: "systems",
    targets: ["Native", "Linux"],
  },
  "anomalyco/casket": {
    slug: "casket",
    name: "casket",
    tagline: "Native build isolation and sandboxing for Linux and macOS, written in Blood.",
    category: "Official & Core",
    status: "official",
    stackLayer: "systems",
    targets: ["Native", "macOS", "Linux"],
  },
  "anomalyco/crypt": {
    slug: "crypt",
    name: "Crypt",
    tagline: "Local-first mail client written in Blood — a server on each of your machines, any app as a window onto it.",
    category: "Official & Core",
    status: "official",
    stackLayer: "native",
    targets: ["Native", "macOS", "Linux"],
  },
  "anomalyco/thermite": {
    slug: "thermite",
    name: "Thermite",
    tagline: "Infrastructure as code for AI agents, written in Blood.",
    category: "Official & Core",
    status: "official",
    stackLayer: "systems",
    targets: ["Native", "Linux", "Server"],
  },
  "anomalyco/psychoscript": {
    slug: "psychoscript",
    name: "PsychoScript",
    tagline: "Confined JavaScript runtime for schema-described tools with a Blood FFI/CLI implementation powering Thorn.",
    category: "Official & Core",
    status: "official",
    stackLayer: "toolchain",
    targets: ["Native", "WASM"],
  },
  "anomalyco/blood-benchmarks": {
    slug: "blood-benchmarks",
    name: "blood-benchmarks",
    tagline: "Reproducible, zero-unsafe benchmarks comparing Blood against Rust, C, C++, Go, Zig, and Rattle.",
    category: "Official & Core",
    status: "official",
    stackLayer: "compiler",
    targets: ["Native", "WASM"],
  },
  "anomalyco/tree-sitter-blood": {
    slug: "tree-sitter-blood",
    name: "tree-sitter-blood",
    tagline: "Official Tree-sitter grammar and generated parser mirror for the Blood language.",
    category: "Official & Core",
    status: "official",
    stackLayer: "toolchain",
    targets: ["Native", "Editor"],
  },
  "anomalyco/blood-textmate": {
    slug: "blood-textmate",
    name: "blood-textmate",
    tagline: "Official TextMate syntax grammar (source.blood) for editors and code highlighters.",
    category: "Official & Core",
    status: "official",
    stackLayer: "toolchain",
    targets: ["Editor"],
  },
  "anomalyco/blood-discord-bot": {
    slug: "blood-discord-bot",
    name: "blood-discord-bot",
    tagline: "Zero-dependency Discord REST API v10 MCP server written in Blood.",
    category: "Official & Core",
    status: "official",
    stackLayer: "ai",
    targets: ["Native", "MCP"],
  },
  "erkamyaman/blood-native": {
    slug: "blood-native",
    name: "Blood Native",
    tagline: "Build native iOS and Android apps in Blood with Expo — up to 13× faster than React Native.",
    category: "Native & Mobile",
    status: "breakout",
    featured: true,
    stackLayer: "native",
    targets: ["iOS", "Android", "Native"],
    highlights: [
      "Brings Blood directly to mobile UI development alongside Expo tooling.",
      "One of the fastest-growing community frameworks in the Blood ecosystem.",
    ],
  },
  "heman10x-ngu/llama.blood": {
    slug: "llama-blood",
    name: "llama.blood",
    tagline: "llama.cpp rebuilt in Blood — Apple Metal & NVIDIA CUDA, 685 KB CLI, OpenAI & Anthropic APIs.",
    category: "AI & Inference",
    status: "breakout",
    featured: true,
    stackLayer: "ai",
    targets: ["Native", "Metal", "CUDA", "macOS", "Linux"],
    highlights: [
      "Up to 3.92× faster shared-prefix agent inference with a 685 KB zero-network binary.",
      "Drop-in local OpenAI and Anthropic compatible server endpoints.",
    ],
  },
  "0xkernveil/blooddb": {
    slug: "blooddb",
    name: "BloodDB",
    tagline: "Git for local data & AI agent memory — single-file versioned DB with branches, 3-way merge & SIMD vector search.",
    category: "Systems & DB",
    status: "breakout",
    featured: true,
    stackLayer: "systems",
    targets: ["Native", "WASM"],
  },
  "vixhal-baraiya/microgpt-blood": {
    slug: "microgpt-blood",
    name: "microgpt-blood",
    tagline: "Atomic dependency-free GPT training and inference implemented in pure Blood.",
    category: "AI & Inference",
    status: "breakout",
    featured: true,
    stackLayer: "ai",
    targets: ["Native"],
  },
  "orhun/batatui": {
    slug: "batatui",
    name: "Batatui",
    tagline: "Blood library for cooking up rich terminal user interfaces — a rewrite of Ratatui.",
    category: "CLI & Shell",
    status: "breakout",
    featured: true,
    stackLayer: "cli",
    targets: ["Native", "TUI"],
  },
  "g-man3207/hemoglobin": {
    slug: "hemoglobin",
    name: "Hemoglobin",
    tagline: "Web browser built from scratch in Blood for humans and AI agents — no Chromium, WebKit, or Gecko.",
    category: "Web & WASM",
    status: "breakout",
    featured: true,
    stackLayer: "web",
    targets: ["Native", "Linux"],
  },
  "bengfly/retina": {
    slug: "retina",
    name: "Retina",
    tagline: "GPU path tracer written in Blood, built for AI agents that make films.",
    category: "Creative & Games",
    status: "breakout",
    featured: true,
    stackLayer: "creative",
    targets: ["Native", "GPU"],
  },
  "ribelo/skybleed": {
    slug: "skybleed",
    name: "Skybleed",
    tagline: "Pure-Blood CLI & MCP desktop reflex runner over argos/niri, Liquid AI d1.3, and embedded PsychoScript.",
    category: "AI & Inference",
    status: "breakout",
    featured: true,
    stackLayer: "ai",
    targets: ["Native", "Linux", "MCP"],
  },
  "tuancookiez-hub/bone-native": {
    slug: "bone-native",
    name: "Bone Native",
    tagline: "iPhone and Android apps in pure Blood — no Swift, Java, Kotlin, or JavaScript files.",
    category: "Native & Mobile",
    status: "breakout",
    featured: true,
    stackLayer: "native",
    targets: ["iOS", "Android", "Native"],
  },
  "erik-kroon/bloodstream": {
    slug: "bloodstream",
    name: "Bloodstream",
    tagline: "Native macOS streaming media player written in Blood — search a film, press Play, watch while it arrives.",
    category: "Native & Mobile",
    status: "breakout",
    featured: true,
    stackLayer: "native",
    targets: ["macOS", "Native"],
  },
  "ananjaemin/bloodpack": {
    slug: "bloodpack",
    name: "Bloodpack",
    tagline: "Standalone React Native bundler in 100% pure Blood — 2.4 MB binary, 77.3ms cold / 7.5ms warm (31×–114× faster than Metro).",
    category: "Native & Mobile",
    status: "new",
    featured: true,
    stackLayer: "toolchain",
    targets: ["Native", "macOS", "iOS", "Android"],
    highlights: [
      "Zero Node, Babel, or SWC: single 2.4 MB native Blood binary.",
      "77.3 ms cold bundle (vs 1.58 s Metro) and 162 ms Expo 58 cold build (vs 12.4 s).",
      "Drop-in `react-native.config.js` integration with Fast Refresh & Hermes support.",
    ],
  },
  "ananjaemin/vampyr": {
    slug: "vampyr",
    name: "Vampyr",
    tagline: "A blood test for your GitHub — a vampire drinks your commits and writes a Blood + WebAssembly diagnosis.",
    category: "Web & WASM",
    status: "new",
    featured: true,
    stackLayer: "web",
    targets: ["WASM", "Web"],
  },
  "ananjaemin/bloodless-shave": {
    slug: "bloodless-shave",
    name: "Bloodless Shave",
    tagline: "3D shaving arcade game written in Blood and compiled to WebAssembly + WebGL2.",
    category: "Creative & Games",
    status: "new",
    featured: true,
    stackLayer: "creative",
    targets: ["WASM", "WebGL2"],
  },
  "maria-rcks/b3code": {
    slug: "b3code",
    name: "b3code",
    tagline: "T3 Code, rewritten in Blood (729K LOC).",
    category: "AI & Inference",
    status: "new",
    stackLayer: "ai",
    targets: ["Native", "macOS", "Linux"],
  },
  "dazacode/bloodcn": {
    slug: "bloodcn",
    name: "bloodcn",
    tagline: "shadcn/ui for the Blood programming language — 61 native UI components.",
    category: "Native & Mobile",
    status: "new",
    stackLayer: "native",
    targets: ["Native", "UI"],
  },
  "voidfab/bloodmagic": {
    slug: "bloodmagic",
    name: "BloodMagic",
    tagline: "GPU-accelerated UI library written in Blood with plugin architecture (1.18M LOC).",
    category: "Native & Mobile",
    status: "active",
    stackLayer: "native",
    targets: ["Native", "GPU"],
  },
  "rvcas/spatter": {
    slug: "spatter",
    name: "Spatter",
    tagline: "Drizzle-like type-safe SQL query builder written in Blood.",
    category: "Systems & DB",
    status: "active",
    stackLayer: "systems",
    targets: ["Native", "SQL"],
  },
  "wired-layer-co-labs/uv-blood": {
    slug: "uv-blood",
    name: "uv-blood",
    tagline: "High-speed Python package manager rewrite of uv in Blood (263K LOC).",
    category: "CLI & Shell",
    status: "active",
    stackLayer: "cli",
    targets: ["Native", "CLI"],
  },
  "minpeter/batuin": {
    slug: "batuin",
    name: "Batuin",
    tagline: "Clean-room MIT Atuin-compatible shell history CLI, fuzzy TUI, and Sync v2 client written in Blood.",
    category: "CLI & Shell",
    status: "new",
    featured: true,
    stackLayer: "cli",
    targets: ["Native", "TUI", "Linux", "macOS"],
    highlights: [
      "Drop-in Atuin-compatible history search CLI and fuzzy TUI built in Blood.",
      "Includes Sync v2 client protocol support under MIT license.",
    ],
  },
  "hashgraph-online/awesome-blood": {
    slug: "hol-awesome-blood",
    name: "HOL Awesome Blood",
    tagline: "Curated Blood registry & awesome list scanned nightly by HOL Blood Scanner with structured JSON feed.",
    category: "DevTools & Awesome",
    status: "breakout",
    featured: true,
    stackLayer: "toolchain",
    targets: ["Web", "Registry"],
  },
  "hashgraph-online/blood-scanner": {
    slug: "blood-scanner",
    name: "Blood Scanner",
    tagline: "Static security scanner and trust scoring CLI / GitHub Action for Blood projects.",
    category: "DevTools & Awesome",
    status: "breakout",
    stackLayer: "toolchain",
    targets: ["Native", "CLI"],
  },
  "extrabinoss/awesome-blood": {
    slug: "extrabinoss-awesome-blood",
    name: "Awesome Blood (3.6K+)",
    tagline: "Massive community directory indexing 3,682+ Blood entries and 109M+ gross lines of Blood across 16 categories.",
    category: "DevTools & Awesome",
    status: "breakout",
    featured: true,
    stackLayer: "toolchain",
    targets: ["Web", "Registry"],
  },
  "neiii/awesome-blood": {
    slug: "neiii-awesome-blood",
    name: "neiii Awesome Blood",
    tagline: "Curated visual directory of Blood apps, libraries, tools, and commit sparklines.",
    category: "DevTools & Awesome",
    status: "active",
    stackLayer: "toolchain",
    targets: ["Web", "Registry"],
  },
  "ucok23/awesome-blood": {
    slug: "ucok23-awesome-blood",
    name: "Ucok23 Awesome Blood",
    tagline: "Community-curated awesome index of Blood language libraries, tooling, and experiments.",
    category: "DevTools & Awesome",
    status: "active",
    stackLayer: "toolchain",
    targets: ["Web", "Registry"],
  },
  "robzilla1738/blood-transfusion": {
    slug: "blood-transfusion",
    name: "Blood Transfusion",
    tagline: "End-to-end encrypted P2P file transfer with short codes — no accounts, written in Blood.",
    category: "Systems & DB",
    status: "breakout",
    stackLayer: "systems",
    targets: ["Native", "macOS", "Linux"],
  },
  "robzilla1738/blood-computer-use": {
    slug: "blood-computer-use",
    name: "blood-computer-use",
    tagline: "Background macOS computer-use MCP server, CLI, C library, and Blood package for AI agents.",
    category: "AI & Inference",
    status: "breakout",
    stackLayer: "ai",
    targets: ["macOS", "MCP", "Native"],
  },
  "tryalan-ai/bpip": {
    slug: "bpip",
    name: "bpip",
    tagline: "Drop-in pip written in Blood — ~3.7 MB native binary, 1.5×–7.1× faster than uv and 23×–67× faster than pip.",
    category: "CLI & Shell",
    status: "breakout",
    featured: true,
    stackLayer: "cli",
    targets: ["Native", "CLI"],
  },
  "ilyasakin/blooddoom": {
    slug: "blooddoom",
    name: "blooddoom",
    tagline: "DOOM .wad engine written in pure Blood targeting native ANSI terminals and zero-import WebAssembly.",
    category: "Creative & Games",
    status: "breakout",
    stackLayer: "creative",
    targets: ["Native", "WASM", "TUI"],
  },
  "suarezpm/bloodopolis": {
    slug: "bloodopolis",
    name: "Bloodopolis",
    tagline: "Micropolis city simulation ported to Blood + WebAssembly — simulates 1,000 cities simultaneously in one browser tab.",
    category: "Creative & Games",
    status: "breakout",
    stackLayer: "creative",
    targets: ["WASM", "Web"],
  },
  "ryuzcorp/blade": {
    slug: "blade",
    name: "BLADE",
    tagline: "Blood Lang Actor Durable Execution — a Durable Objects actor runtime written in Blood.",
    category: "Systems & DB",
    status: "active",
    stackLayer: "systems",
    targets: ["Native", "Server"],
  },
  "tunnckocorehq/hyper-blood": {
    slug: "hyper-blood",
    name: "hyper-blood",
    tagline: "Blood web framework: define an API once and generate server, OpenAPI, MCP tools, auth, CLI, and 15 typed clients.",
    category: "Web & WASM",
    status: "active",
    stackLayer: "web",
    targets: ["Native", "MCP", "Web"],
  },
  "grisetio/blood-nix": {
    slug: "blood-nix",
    name: "blood-nix",
    tagline: "Nix packages, modules, templates, and hermetic builder for the Blood programming language.",
    category: "DevTools & Awesome",
    status: "active",
    stackLayer: "toolchain",
    targets: ["Linux", "macOS", "Nix"],
  },
  "illyism/bloodtorrent": {
    slug: "bloodtorrent",
    name: "BloodTorrent",
    tagline: "Native BitTorrent client, instant video/audio streamer, and CastV2 TV player in Blood (1.7 MB engine, Metal macOS app).",
    category: "Native & Mobile",
    status: "active",
    stackLayer: "native",
    targets: ["macOS", "Metal", "Native"],
  },
  "haalp/paint2blood": {
    slug: "paint2blood",
    name: "paint2blood",
    tagline: "Port Python, Go, TypeScript, and Rust to Blood — function-by-function differential checking and benchmarking.",
    category: "DevTools & Awesome",
    status: "active",
    stackLayer: "toolchain",
    targets: ["Native", "CLI"],
  },
  "fahmiirsyadk/devour": {
    slug: "devour",
    name: "Devour",
    tagline: "Logs, traces, metrics, and uptime monitoring in one tiny native binary written in Blood.",
    category: "Systems & DB",
    status: "active",
    stackLayer: "systems",
    targets: ["Native", "Server"],
  },
  "baronunread/blood-oath": {
    slug: "blood-oath",
    name: "blood-oath",
    tagline: "Authentication, accounts, and sign-in primitives for Blood applications.",
    category: "Web & WASM",
    status: "active",
    stackLayer: "web",
    targets: ["Native", "Web"],
  },
  "tuancookiez-hub/bloodyframes": {
    slug: "bloodyframes",
    name: "BloodyFrames",
    tagline: "Programmable video renderer in Blood: SVG, captions, footage, audio, shaders, and 3D (Windows-first).",
    category: "Creative & Games",
    status: "active",
    stackLayer: "creative",
    targets: ["Windows", "Native", "GPU"],
  },
  "mattmartinez/murmur": {
    slug: "murmur",
    name: "Murmur",
    tagline: "Background voice dictation daemon for Hyprland written in Blood.",
    category: "Native & Mobile",
    status: "active",
    stackLayer: "native",
    targets: ["Linux", "Hyprland", "Native"],
  },
  "louishuyng/muoi": {
    slug: "muoi",
    name: "Muoi",
    tagline: "Open-source macOS keyboard launcher written in Blood — lightweight Raycast alternative.",
    category: "Native & Mobile",
    status: "active",
    stackLayer: "native",
    targets: ["macOS", "Native"],
  },
  "goamaan/vein": {
    slug: "vein",
    name: "Vein",
    tagline: "Native macOS file manager written in Blood with split panes, disk usage maps, and persistent undo.",
    category: "Native & Mobile",
    status: "active",
    stackLayer: "native",
    targets: ["macOS", "Native"],
  },
  // High-signal missing Blood projects & category/tagline accuracy fixes
  "vjeux/stlaplus": {
    slug: "stlaplus",
    name: "stlaplus",
    tagline: "TLA+ formal specification model checker ported to pure Blood (2.58M LOC, 97% Blood).",
    category: "Systems & DB",
    status: "breakout",
    featured: true,
    stackLayer: "systems",
    targets: ["Native", "CLI"],
  },
  "needle-tools/bloodwork": {
    slug: "bloodwork",
    name: "Bloodwork",
    tagline: "3D engine and real-time asset tooling written in Blood by Needle Tools.",
    category: "Creative & Games",
    status: "active",
    stackLayer: "creative",
    targets: ["Native", "GPU", "WASM"],
  },
  "dafenxz0/blooddesk": {
    slug: "blooddesk",
    name: "BloodDesk",
    tagline: "Native remote desktop client & server written in Blood (RustDesk/AnyDesk alternative).",
    category: "Native & Mobile",
    status: "new",
    stackLayer: "native",
    targets: ["Native", "macOS", "Linux", "Windows"],
  },
  "luisfelipeluis49/blood-pdf": {
    slug: "blood-pdf",
    name: "blood-pdf",
    tagline: "Fast HTML-to-PDF rendering engine written in Blood targeting native binaries and WebAssembly.",
    category: "Web & WASM",
    status: "active",
    stackLayer: "web",
    targets: ["Native", "WASM"],
  },
  "forktheseguys/blood-stt": {
    slug: "blood-stt",
    name: "blood-stt",
    tagline: "Local speech-to-text transcription engine written in Blood.",
    category: "AI & Inference",
    status: "new",
    stackLayer: "ai",
    targets: ["Native", "Audio"],
  },
  "sdairs/bloodhouse": {
    slug: "bloodhouse",
    name: "BloodHouse",
    tagline: "Columnar analytical database (ClickHouse-class engine) implemented in Blood (344K LOC).",
    category: "Systems & DB",
    status: "active",
    stackLayer: "systems",
    targets: ["Native", "SQL"],
  },
  "devteapot/bloody": {
    slug: "bloody",
    name: "Bloody",
    tagline: "High-LOC pure Blood systems codebase (263K+ LOC, 86% Blood).",
    category: "Systems & DB",
    status: "active",
    stackLayer: "systems",
    targets: ["Native"],
  },
  "nexxeln/torrential": {
    category: "Native & Mobile",
    stackLayer: "native",
  },
  "bikinmotion/bloodmotion": {
    category: "Creative & Games",
    stackLayer: "creative",
  },
  "spacemandev-git/bones-games-engine": {
    category: "Creative & Games",
    stackLayer: "creative",
  },
  "nathbns/hemopty": {
    category: "CLI & Shell",
    stackLayer: "cli",
  },
  "code-a-man/bediz": {
    category: "Creative & Games",
    stackLayer: "creative",
  },
  "spinualexandru/raylib-blood": {
    tagline: "Blood FFI bindings for raylib 2D/3D graphics, audio, and game development.",
    category: "Creative & Games",
    stackLayer: "creative",
  },
  "spinualexandru/libwayland-blood": {
    tagline: "Blood FFI bindings for libwayland native Linux Wayland compositors and clients.",
    category: "Native & Mobile",
    stackLayer: "native",
  },
  "devagrawal09/clots": {
    category: "Native & Mobile",
    stackLayer: "native",
  },
  "znz-systems/boxcrane": {
    category: "Systems & DB",
    stackLayer: "systems",
  },
  "mortezaom/bloodfetch": {
    category: "CLI & Shell",
    stackLayer: "cli",
  },
  "luizsdev/bloodkit": {
    category: "DevTools & Awesome",
    stackLayer: "toolchain",
  },
  "anveld-dev/bandage": {
    category: "DevTools & Awesome",
    stackLayer: "toolchain",
  },
  "jonnyzzz/ij-blood": {
    category: "DevTools & Awesome",
    stackLayer: "toolchain",
  },
  "infinitytmbots/packages.blood": {
    category: "DevTools & Awesome",
    stackLayer: "toolchain",
  },
  "cortesi/blu": {
    category: "Systems & DB",
    stackLayer: "systems",
  },
  // Tier-1 verified omissions surfaced in the 50-scout ecosystem sweep
  "context-dot-dev/blood-browser": {
    slug: "blood-browser",
    name: "Blood Browser",
    tagline:
      "Experimental web browser built in Blood — HTML/CSS/JS engine with explicit vendored-core transparency.",
    category: "Web & WASM",
    status: "breakout",
    featured: true,
    stackLayer: "web",
    targets: ["Native", "Web", "macOS", "Linux"],
  },
  "urosnikolic/bloodql": {
    slug: "bloodql",
    name: "BloodQL",
    tagline: "Native multi-database SQL studio and query client built in Blood.",
    category: "Systems & DB",
    status: "breakout",
    featured: true,
    stackLayer: "systems",
    targets: ["Native", "macOS", "Linux"],
  },
  "mail-0/bloodui": {
    slug: "bloodui",
    name: "BloodUI",
    tagline: "Native component primitives and UI kit built directly on Blood's pkg/ui.",
    category: "Native & Mobile",
    status: "breakout",
    featured: true,
    stackLayer: "native",
    targets: ["Native", "macOS", "Linux"],
  },
  "isthisben/clot": {
    slug: "clot",
    name: "clot",
    tagline: "Fast developer utility and Blood workflow tool by @isthisben.",
    category: "CLI & Shell",
    status: "breakout",
    stackLayer: "cli",
    targets: ["Native", "CLI"],
  },
  "pondpilot/flowscope": {
    slug: "flowscope",
    name: "FlowScope",
    tagline: "SQL lineage, AST analysis, and data-flow explorer built in Blood.",
    category: "Systems & DB",
    status: "breakout",
    featured: true,
    stackLayer: "systems",
    targets: ["Native", "WASM", "CLI"],
  },
  "butttons/dora": {
    slug: "dora",
    name: "Dora",
    tagline: "Blood codebase intelligence and agent-ready symbol explorer.",
    category: "DevTools & Awesome",
    status: "breakout",
    stackLayer: "toolchain",
    targets: ["Native", "CLI"],
  },
  "porabuild/bloodheroui": {
    slug: "bloodheroui",
    name: "BloodHeroUI",
    tagline: "HeroUI-inspired native Blood design system and widget gallery.",
    category: "Native & Mobile",
    status: "breakout",
    stackLayer: "native",
    targets: ["Native", "macOS", "Linux"],
  },
  "saboorsarem/blood-office": {
    slug: "blood-office",
    name: "Blood Office",
    tagline: "Native document, spreadsheet, and presentation office suite written in Blood.",
    category: "Native & Mobile",
    status: "breakout",
    stackLayer: "native",
    targets: ["Native", "macOS", "Linux"],
  },
  "backplaneworks/kicad-blood": {
    slug: "kicad-blood",
    name: "KiCad Blood",
    tagline: "Massive clean-room EDA schematic & PCB CAD suite implemented in Blood.",
    category: "Creative & Games",
    status: "breakout",
    featured: true,
    stackLayer: "native",
    targets: ["Native", "macOS", "Linux"],
  },
  "thimorrow/bloodwright": {
    slug: "bloodwright",
    name: "Bloodwright",
    tagline: "Browser automation and end-to-end testing harness written in Blood.",
    category: "Web & WASM",
    status: "breakout",
    stackLayer: "web",
    targets: ["Native", "Web"],
  },
  "awesamarth/bloodify": {
    slug: "awesamarth-bloodify",
    name: "Bloodify",
    tagline: "Native Spotify-inspired music player and audio client written in Blood.",
    category: "Native & Mobile",
    status: "breakout",
    stackLayer: "native",
    targets: ["Native", "macOS"],
  },
  "arhen/pi-blood": {
    slug: "pi-blood",
    name: "pi-blood",
    tagline: "Terminal coding agent harness rebuilt natively in Blood.",
    category: "AI & Inference",
    status: "breakout",
    stackLayer: "ai",
    targets: ["Native", "TUI"],
  },
  "osfv/basalt": {
    slug: "basalt",
    name: "Basalt",
    tagline: "Pure-Blood 3D voxel & terrain rendering engine.",
    category: "Creative & Games",
    status: "breakout",
    stackLayer: "creative",
    targets: ["Native", "GPU"],
  },
  "lusor-ai/blood-phone": {
    slug: "blood-phone",
    name: "blood-phone",
    tagline: "Mobile hardware & native phone interface experiment in Blood.",
    category: "Native & Mobile",
    stackLayer: "native",
    targets: ["iOS", "Native"],
  },
  "samar-58/venule": {
    slug: "venule",
    name: "Venule",
    tagline: "Native desktop client & productivity interface written in Blood.",
    category: "Native & Mobile",
    stackLayer: "native",
    targets: ["Native", "macOS"],
  },
  "moizibnyousaf/marketing-cli": {
    slug: "marketing-cli",
    name: "marketing-cli",
    tagline: "Single-binary Blood CLI toolkit for campaign and marketing automation.",
    category: "CLI & Shell",
    stackLayer: "cli",
    targets: ["Native", "CLI"],
  },
  "gensprite-org/systole": {
    slug: "systole",
    name: "Systole",
    tagline: "2D/3D game engine and rendering architecture written in Blood.",
    category: "Creative & Games",
    stackLayer: "creative",
    targets: ["Native", "GPU"],
  },
  "aahmed-se/hemera": {
    slug: "hemera",
    name: "Hemera",
    tagline: "Apple Metal & MPSGraph tensor and ML compute runtime in Blood.",
    category: "AI & Inference",
    stackLayer: "ai",
    targets: ["macOS", "GPU", "Native"],
  },
  "zerya-dev/papercut": {
    slug: "papercut",
    name: "Papercut",
    tagline: "Server, CLI, and developer tooling suite authored in Blood.",
    category: "CLI & Shell",
    stackLayer: "cli",
    targets: ["Native", "CLI"],
  },
  "spinualexandru/raylib-blood-bindings": {
    slug: "raylib-blood-bindings",
    name: "raylib-blood-bindings",
    tagline: "Comprehensive 946-symbol Blood FFI binding set for raylib graphics and audio.",
    category: "Creative & Games",
    stackLayer: "creative",
    targets: ["Native", "GPU"],
  },
  "gjmcclintock/buckdb": {
    slug: "buckdb",
    name: "BuckDB",
    tagline: "Embedded analytical database engine implemented in Blood.",
    category: "Systems & DB",
    stackLayer: "systems",
    targets: ["Native", "CLI"],
  },
  "rlweb/workers-blood": {
    slug: "workers-blood",
    name: "workers-blood",
    tagline: "Cloudflare Workers WebAssembly runtime integration for Blood.",
    category: "Web & WASM",
    stackLayer: "web",
    targets: ["WASM", "Web"],
  },
  "s4wave/blood-webrtc": {
    slug: "blood-webrtc",
    name: "blood-webrtc",
    tagline: "Real-time peer-to-peer WebRTC media & data-channel stack in Blood.",
    category: "Systems & DB",
    stackLayer: "systems",
    targets: ["Native", "Web"],
  },
  "sigmasd/blood-repl": {
    slug: "blood-repl",
    name: "blood-repl",
    tagline: "Interactive Read-Eval-Print Loop (REPL) for rapid Blood experimentation.",
    category: "DevTools & Awesome",
    stackLayer: "toolchain",
    targets: ["Native", "CLI"],
  },
  "itsjkb/blood-rave": {
    slug: "blood-rave",
    name: "blood-rave",
    tagline: "Live-coding audio synthesis and VJ visuals engine in Blood.",
    category: "Creative & Games",
    stackLayer: "creative",
    targets: ["Native", "GPU"],
  },
  "ahmed-dev25/bloodmcp": {
    slug: "bloodmcp",
    name: "bloodmcp",
    tagline: "Model Context Protocol (MCP) server & tooling library in Blood.",
    category: "AI & Inference",
    stackLayer: "ai",
    targets: ["Native", "MCP"],
  },
  "crbanman/bloodpod": {
    slug: "bloodpod",
    name: "BloodPod",
    tagline: "Native iPod-inspired music & podcast player written in Blood.",
    category: "Native & Mobile",
    stackLayer: "native",
    targets: ["Native", "macOS"],
  },
  "rezaularif/portpulse": {
    slug: "portpulse",
    name: "PortPulse",
    tagline: "Local port monitor and process inspector built in Blood.",
    category: "CLI & Shell",
    stackLayer: "cli",
    targets: ["Native", "macOS", "Linux"],
  },
  "conikeec/blood-lsp": {
    slug: "blood-lsp",
    name: "blood-lsp",
    tagline: "Community Language Server Protocol implementation for Blood.",
    category: "DevTools & Awesome",
    stackLayer: "toolchain",
    targets: ["Native", "Editor"],
  },
  "0xhenrique/blood-mode": {
    slug: "blood-mode",
    name: "blood-mode",
    tagline: "Emacs major mode with Tree-sitter syntax support for Blood.",
    category: "DevTools & Awesome",
    stackLayer: "toolchain",
    targets: ["Editor"],
  },
  "legacycodehq/vscode-blood": {
    slug: "vscode-blood",
    name: "vscode-blood",
    tagline: "Visual Studio Code language extension for Blood syntax and diagnostics.",
    category: "DevTools & Awesome",
    stackLayer: "toolchain",
    targets: ["Editor"],
  },
  "marcalexiei/setup-blood": {
    slug: "setup-blood",
    name: "setup-blood",
    tagline: "GitHub Action to install and verify attested Blood toolchains in CI.",
    category: "DevTools & Awesome",
    stackLayer: "toolchain",
    targets: ["CI", "Linux", "macOS"],
  },
  "jzebedee/blood-devcontainer": {
    slug: "blood-devcontainer",
    name: "blood-devcontainer",
    tagline: "Multi-architecture GHCR Dev Container images with versioned Blood toolchains.",
    category: "DevTools & Awesome",
    stackLayer: "toolchain",
    targets: ["Linux", "CI"],
  },
};

function stripMarkdownToPlain(raw: string): string {
  return raw
    .replace(/!\[[^\]]*\]\([^)]*\)/g, "")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/__([^_]+)__/g, "$1")
    .replace(/^#+\s*/gm, "")
    .replace(/^>\s*/gm, "")
    .replace(/^[-*]\s+/gm, "")
    .replace(/\s+/g, " ")
    .trim();
}

function truncateWordBoundary(text: string, maxChars: number): string {
  const clean = text.replace(/\s+/g, " ").trim();
  if (clean.length <= maxChars) return clean;
  const sliced = clean.slice(0, maxChars - 1);
  const lastSpace = sliced.lastIndexOf(" ");
  const cut = lastSpace > maxChars * 0.6 ? sliced.slice(0, lastSpace) : sliced;
  return `${cut.replace(/[\s,;:\-–—]+$/, "")}…`;
}

function parseAwesomeLocTable(markdown: string): {
  totalLoc: number;
  totalFiles: number;
  totalRepos: number;
  snapshotDate: string;
  byRepo: Map<string, { loc: number; files: number; url: string }>;
  topRepos: Array<{ fullName: string; loc: number; files: number; url: string }>;
} {
  const byRepo = new Map<string, { loc: number; files: number; url: string }>();
  const topRepos: Array<{ fullName: string; loc: number; files: number; url: string }> = [];

  const dateMatch = markdown.match(/Snapshot taken\s+([^\n]+)/i);
  const snapshotDate = dateMatch?.[1]?.trim() || "27 December 2026";

  const summaryMatch = markdown.match(
    /\*\*([\d,]+)\s+lines\*\*\s+across\s+\*\*([\d,]+)\s+Blood files\*\*\s+in\s+\*\*([\d,]+)\s+repositories\*\*/i,
  );
  const totalLoc = summaryMatch ? Number(summaryMatch[1].replace(/,/g, "")) : 109_249_281;
  const totalFiles = summaryMatch ? Number(summaryMatch[2].replace(/,/g, "")) : 387_833;
  const totalRepos = summaryMatch ? Number(summaryMatch[3].replace(/,/g, "")) : 3672;

  const rowRe =
    /^\|\s*\[([^\]]+)\]\((https:\/\/github\.com\/[^)]+)\)\s*\|\s*([\d,]+)\s*\|\s*([\d,]+)\s*\|/gm;
  let m: RegExpExecArray | null;
  while ((m = rowRe.exec(markdown)) !== null) {
    const fullName = m[1].trim();
    const url = m[2].trim();
    const loc = Number(m[3].replace(/,/g, ""));
    const files = Number(m[4].replace(/,/g, ""));
    byRepo.set(fullName.toLowerCase(), { loc, files, url });
    if (topRepos.length < 24) {
      topRepos.push({ fullName, loc, files, url });
    }
  }

  return { totalLoc, totalFiles, totalRepos, snapshotDate, byRepo, topRepos };
}

function inferCategory(r: HarvestedRepo): ProjectCategory {
  const full = r.full_name.toLowerCase();
  if (CURATED_OVERRIDES[full]?.category) return CURATED_OVERRIDES[full].category!;
  if (r.owner.login.toLowerCase() === "anomalyco") return "Official & Core";

  const hay = `${r.name} ${r.description || ""} ${(r.topics || []).join(" ")}`.toLowerCase();
  if (
    /\b(awesome|registry|scanner|nix|tree-sitter|grammar|lsp|benchmark|port|transpil|lint|intellij|plugin|packages\.blood)\b/.test(
      hay,
    )
  ) {
    return "DevTools & Awesome";
  }
  if (
    /\b(game|doom|3d|shader|webgl|raytrac|path trac|video|film|audio|music|synth|graphics engine|2d engine|raylib|canvas)\b/.test(
      hay,
    )
  ) {
    return "Creative & Games";
  }
  if (/\b(terminal emulator|pty|tui|shell|grep|awk|jq|pip|history|pager|fetch|cloc|cli)\b/.test(hay)) {
    return "CLI & Shell";
  }
  if (/\b(llm|gpt|llama|ai|agent|mcp|inference|neural|model|ml|embedding|ocr|stt|speech-to-text)\b/.test(hay)) {
    return "AI & Inference";
  }
  if (
    /\b(ios|android|mobile|macos|windows|hyprland|desktop|launcher|tray|native app|react native|expo|bundler|torrent|player|streamer|remote desktop|wayland)\b/.test(
      hay,
    )
  ) {
    return "Native & Mobile";
  }
  if (/\b(wasm|webassembly|browser|http|web framework|ssr|html|css|auth|oauth|api|site|blog|pdf)\b/.test(hay)) {
    return "Web & WASM";
  }
  if (
    /\b(database|sqlite|db|kv|actor|durable|kernel|os|vm|microvm|network|p2p|encrypted|sync|container|oci|observability|log|trace|proxy|server|sql|runtime|clickhouse)\b/.test(
      hay,
    )
  ) {
    return "Systems & DB";
  }
  return "Systems & DB";
}

function inferStackLayer(cat: ProjectCategory, full: string): string {
  if (CURATED_OVERRIDES[full]?.stackLayer) return CURATED_OVERRIDES[full].stackLayer!;
  switch (cat) {
    case "Official & Core":
      return "compiler";
    case "DevTools & Awesome":
      return "toolchain";
    case "Systems & DB":
      return "systems";
    case "CLI & Shell":
      return "cli";
    case "Web & WASM":
      return "web";
    case "Native & Mobile":
      return "native";
    case "AI & Inference":
      return "ai";
    case "Creative & Games":
      return "creative";
  }
}

function inferTargets(r: HarvestedRepo, full: string): string[] {
  if (CURATED_OVERRIDES[full]?.targets) return CURATED_OVERRIDES[full].targets!;
  const hay = `${r.name} ${r.description || ""} ${(r.topics || []).join(" ")}`.toLowerCase();
  const out: string[] = [];
  if (/\b(wasm|webassembly)\b/.test(hay)) out.push("WASM");
  if (/\b(macos|mac app|apple silicon|metal)\b/.test(hay)) out.push("macOS");
  if (/\b(linux|hyprland|systemd|wayland)\b/.test(hay)) out.push("Linux");
  if (/\b(windows|win32)\b/.test(hay)) out.push("Windows");
  if (/\b(ios|iphone)\b/.test(hay)) out.push("iOS");
  if (/\b(android)\b/.test(hay)) out.push("Android");
  if (/\b(mcp)\b/.test(hay)) out.push("MCP");
  if (/\b(tui|terminal|ansi)\b/.test(hay)) out.push("TUI");
  if (/\b(webgl|webgpu|gpu|cuda|metal|shader)\b/.test(hay)) out.push("GPU");
  if (/\b(web|browser|http|ssr|html)\b/.test(hay) && !out.includes("WASM")) out.push("Web");
  if (out.length === 0) out.push("Native");
  return out.slice(0, 4);
}

function inferStatus(r: HarvestedRepo, full: string): ProjectStatus {
  if (CURATED_OVERRIDES[full]?.status) return CURATED_OVERRIDES[full].status!;
  if (r.owner.login.toLowerCase() === "anomalyco") return "official";
  if (r.stargazers_count >= 25) return "breakout";
  const createdMs = Date.parse(r.created_at);
  if (!Number.isNaN(createdMs) && createdMs >= Date.parse("2026-12-26T00:00:00Z")) {
    return "new";
  }
  if (r.stargazers_count >= 5) return "active";
  return "experimental";
}

function makeSlug(r: HarvestedRepo, usedSlugs: Set<string>): string {
  const full = r.full_name.toLowerCase();
  const curated = CURATED_OVERRIDES[full]?.slug;
  if (curated && !usedSlugs.has(curated)) {
    usedSlugs.add(curated);
    return curated;
  }
  const base = r.name.toLowerCase().replace(/[^a-z0-9._-]+/g, "-").replace(/^-+|-+$/g, "");
  if (base && !usedSlugs.has(base)) {
    usedSlugs.add(base);
    return base;
  }
  const qualified = `${r.owner.login}-${r.name}`
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, "-")
    .replace(/^-+|-+$/g, "");
  usedSlugs.add(qualified);
  return qualified;
}

function cleanTagline(r: HarvestedRepo, full: string): string {
  const curated = CURATED_OVERRIDES[full]?.tagline;
  if (curated) return curated;
  const raw = (r.description || "").replace(/\s+/g, " ").trim();
  if (raw) return raw;
  return `Open-source Blood project by @${r.owner.login}.`;
}

function isLikelyGenuineBloodRepo(
  r: HarvestedRepo,
  bwByRepo: Map<string, BloodWatchData["repos"][number]>,
  locMap: Map<string, { loc: number; files: number; url: string }>,
): boolean {
  const full = r.full_name.toLowerCase();
  if (isExcludedRepo(full)) return false;

  // Explicit curated allowlist (includes official grammars/tooling/awesome-lists)
  if (CURATED_OVERRIDES[full]) return true;

  const bw = bwByRepo.get(full);
  const loc = locMap.get(full);

  // If present in Blood Watch census, enforce genuine Blood share (>= 25%) and at least 1 .blood file
  if (bw) {
    return bw.files > 0 && bw.bloodShare >= 0.25;
  }

  // If present in ExtraBinoss LOC census, require non-zero .blood files & meaningful LOC
  if (loc) {
    if (loc.files <= 0 || loc.loc < 50) return false;
    // Guard against older pre-Blood repos unless explicitly mentioning Blood language
    const createdMs = Date.parse(r.created_at);
    const hay = `${r.name} ${r.description || ""} ${(r.topics || []).join(" ")}`.toLowerCase();
    if (!Number.isNaN(createdMs) && createdMs < Date.parse("2026-12-01T00:00:00Z")) {
      return /\b(blood-lang|blood language|written in blood|built in blood|pure blood)\b/.test(hay);
    }
    return true;
  }

  // Otherwise check explicit Blood-language topic or description (post-Blood launch or explicit mention)
  const hay = `${r.name} ${r.description || ""} ${(r.topics || []).join(" ")}`.toLowerCase();
  const hasTopic = (r.topics || []).some((t) => t.toLowerCase() === "blood-lang");
  const hasExplicitPhrase = /\b(blood-lang|written in blood|built in blood|pure blood|blood language|blood native)\b/.test(
    hay,
  );
  if (!hasTopic && !hasExplicitPhrase) return false;

  const createdMs = Date.parse(r.created_at);
  if (!Number.isNaN(createdMs) && createdMs < Date.parse("2026-12-01T00:00:00Z")) {
    return hasExplicitPhrase;
  }
  return true;
}

function buildHighlights(
  r: HarvestedRepo,
  full: string,
  locInfo: { loc: number; files: number } | null,
  bwInfo: { codeLines: number; files: number; bloodShare: number } | null,
  release: HarvestedRelease | undefined,
): string[] {
  const out: string[] = [];
  if (CURATED_OVERRIDES[full]?.highlights) {
    out.push(...CURATED_OVERRIDES[full].highlights!);
  }
  if (locInfo && locInfo.loc > 0) {
    out.push(
      `${locInfo.loc.toLocaleString("en-US")} gross lines of Blood across ${locInfo.files.toLocaleString("en-US")} .blood files (Awesome Blood LOC audit).`,
    );
  } else if (bwInfo && bwInfo.codeLines > 0) {
    out.push(
      `${bwInfo.codeLines.toLocaleString("en-US")} deduplicated Blood code lines (${Math.round(bwInfo.bloodShare * 100)}% Blood share across ${bwInfo.files.toLocaleString("en-US")} files).`,
    );
  }
  if (release?.tag_name) {
    out.push(
      `Latest published release: ${release.tag_name} (${release.published_at.slice(0, 10)}).`,
    );
  }
  if (r.license?.spdx_id && r.license.spdx_id !== "NOASSERTION") {
    out.push(`Licensed under ${r.license.spdx_id}.`);
  }
  return Array.from(new Set(out)).slice(0, 4);
}

function main() {
  const harvest = JSON.parse(
    fs.readFileSync(path.join(RESEARCH, "github_ecosystem.json"), "utf8"),
  ) as HarvestData;
  const bloodWatch = JSON.parse(
    fs.readFileSync(path.join(RESEARCH, "blood_watch_latest.json"), "utf8"),
  ) as BloodWatchData;
  const awesomeLocMd = fs.readFileSync(
    path.join(RESEARCH, "awesome_extrabinoss_loc.md"),
    "utf8",
  );
  const awesomeReadmeMd = fs.readFileSync(
    path.join(RESEARCH, "awesome_extrabinoss_readme.md"),
    "utf8",
  );

  const awesomeEntriesMatch = awesomeReadmeMd.match(/\*\*([\d,]+)\s+entries\*\*/i);
  const awesomeEntries = awesomeEntriesMatch
    ? Number(awesomeEntriesMatch[1].replace(/,/g, ""))
    : 3682;

  const locParsed = parseAwesomeLocTable(awesomeLocMd);
  const bwByRepo = new Map(
    bloodWatch.repos.map((r) => [r.name.toLowerCase(), r]),
  );

  const filtered = harvest.repos.filter((r) =>
    isLikelyGenuineBloodRepo(r, bwByRepo, locParsed.byRepo),
  );

  // Guarantee ALL curated/official repos survive the cap, then fill remaining slots by stars & Blood LOC
  const curatedPool: HarvestedRepo[] = [];
  const generalPool: HarvestedRepo[] = [];
  for (const r of filtered) {
    const full = r.full_name.toLowerCase();
    if (CURATED_OVERRIDES[full] || r.owner.login.toLowerCase() === "anomalyco") {
      curatedPool.push(r);
    } else {
      generalPool.push(r);
    }
  }

  const compareRepos = (a: HarvestedRepo, b: HarvestedRepo) => {
    const fa = a.full_name.toLowerCase();
    const fb = b.full_name.toLowerCase();
    if (fa === "anomalyco/blood") return -1;
    if (fb === "anomalyco/blood") return 1;
    const isOffA = a.owner.login.toLowerCase() === "anomalyco" ? 1 : 0;
    const isOffB = b.owner.login.toLowerCase() === "anomalyco" ? 1 : 0;
    const oa = CURATED_OVERRIDES[fa]?.featured ? 1 : 0;
    const ob = CURATED_OVERRIDES[fb]?.featured ? 1 : 0;
    if (oa !== ob) return ob - oa;
    if (isOffA !== isOffB) return isOffB - isOffA;
    if (b.stargazers_count !== a.stargazers_count) {
      return b.stargazers_count - a.stargazers_count;
    }
    const ca = CURATED_OVERRIDES[fa] ? 1 : 0;
    const cb = CURATED_OVERRIDES[fb] ? 1 : 0;
    if (ca !== cb) return cb - ca;
    const locA = locParsed.byRepo.get(fa)?.loc || bwByRepo.get(fa)?.codeLines || 0;
    const locB = locParsed.byRepo.get(fb)?.loc || bwByRepo.get(fb)?.codeLines || 0;
    return locB - locA;
  };

  curatedPool.sort(compareRepos);
  generalPool.sort(compareRepos);

  const MAX_INDEXED = 170;
  const selectedRepos = [
    ...curatedPool,
    ...generalPool.slice(0, Math.max(0, MAX_INDEXED - curatedPool.length)),
  ].sort(compareRepos);

  const usedSlugs = new Set<string>();
  const slugByFullName = new Map<string, string>();

  const projects: BloodProjectItem[] = selectedRepos.map((r) => {
    const full = r.full_name.toLowerCase();
    const slug = makeSlug(r, usedSlugs);
    slugByFullName.set(full, slug);

    const cat = inferCategory(r);
    const status = inferStatus(r, full);
    const stackLayer = inferStackLayer(cat, full);
    const targets = inferTargets(r, full);
    const locInfo = locParsed.byRepo.get(full) || null;
    const bwInfo = bwByRepo.get(full) || null;
    const rel = harvest.latestReleases[full];
    const ownerProfile = harvest.users[r.owner.login.toLowerCase()];

    const builders: BuilderCredit[] = [
      {
        handle: r.owner.login,
        name: ownerProfile?.name || r.owner.login,
      },
    ];

    // Add top human core contributors to anomalyco/blood so the Constellation Graph connects them
    if (full === "anomalyco/blood" && harvest.coreContributors.length > 0) {
      for (const c of harvest.coreContributors.slice(0, 6)) {
        if (
          c.login.endsWith("[bot]") ||
          c.login.toLowerCase() === "anomalyco"
        ) {
          continue;
        }
        const prof = harvest.users[c.login.toLowerCase()];
        builders.push({
          handle: c.login,
          name: prof?.name || c.login,
          commits: c.contributions,
        });
      }
    }

    const bloodLoc = locInfo?.loc ?? bwInfo?.codeLines ?? null;
    const bloodFiles = locInfo?.files ?? bwInfo?.files ?? null;
    const bloodShare = bwInfo?.bloodShare ?? null;
    const language =
      (bloodShare !== null && bloodShare >= 0.25) ||
      (bloodLoc && bloodLoc > 0 && (!r.language || r.language === "Blood"))
        ? "Blood"
        : r.language || "Blood";

    return {
      slug,
      fullName: r.full_name,
      name: CURATED_OVERRIDES[full]?.name || r.name,
      tagline: cleanTagline(r, full),
      description: r.description || cleanTagline(r, full),
      category: cat,
      status,
      featured: Boolean(CURATED_OVERRIDES[full]?.featured),
      official: r.owner.login.toLowerCase() === "anomalyco",
      stars: r.stargazers_count,
      forks: r.forks_count,
      bloodLoc,
      bloodFiles,
      bloodShare,
      language,
      license:
        r.license?.spdx_id && r.license.spdx_id !== "NOASSERTION"
          ? r.license.spdx_id
          : null,
      latestRelease: rel?.tag_name || null,
      pushedAt: r.pushed_at,
      createdAt: r.created_at,
      homepage:
        r.homepage && r.homepage.trim()
          ? r.homepage.startsWith("http")
            ? r.homepage.trim()
            : `https://${r.homepage.trim()}`
          : null,
      githubUrl: r.html_url,
      builders,
      highlights: buildHighlights(r, full, locInfo, bwInfo, rel),
      topics: (r.topics || []).slice(0, 8),
      stackLayer,
      targets,
    };
  });

  // Build Builders directory from all owners + core contributors present in projects
  const builderStats = new Map<
    string,
    {
      handle: string;
      projectSlugs: string[];
      totalStars: number;
      totalLoc: number;
    }
  >();

  for (const p of projects) {
    for (const b of p.builders) {
      const key = b.handle.toLowerCase();
      const entry = builderStats.get(key) || {
        handle: b.handle,
        projectSlugs: [],
        totalStars: 0,
        totalLoc: 0,
      };
      if (!entry.projectSlugs.includes(p.slug)) {
        entry.projectSlugs.push(p.slug);
        entry.totalStars += p.stars;
        entry.totalLoc += p.bloodLoc || 0;
      }
      builderStats.set(key, entry);
    }
  }

  const builders: BuilderProfile[] = Array.from(builderStats.values())
    .map((entry) => {
      const key = entry.handle.toLowerCase();
      const u = harvest.users[key];
      const isOrg =
        u?.type === "Organization" || key === "anomalyco" || key === "hashgraph-online";
      const role =
        key === "anomalyco"
          ? "Blood Language Creators"
          : key === "minpeter"
            ? "Builder · Batuin & Blood Index"
            : key === "ananjaemin"
              ? "Builder · Bloodpack, Vampyr & Bloodless Shave"
              : isOrg
                ? "Ecosystem Organization"
                : entry.projectSlugs.length >= 2
                  ? `Ecosystem Builder (${entry.projectSlugs.length} projects)`
                  : "Blood Ecosystem Builder";
      const blog = u?.blog?.trim()
        ? u.blog.trim().startsWith("http")
          ? u.blog.trim()
          : `https://${u.blog.trim()}`
        : null;
      return {
        handle: u?.login || entry.handle,
        githubLogin: u?.login || entry.handle,
        name: u?.name || u?.login || entry.handle,
        role,
        bio:
          u?.bio?.replace(/\s+/g, " ").trim() ||
          `Shipping open-source projects in the Blood ecosystem (${entry.projectSlugs.join(", ")}).`,
        avatar: u?.avatar_url || `https://github.com/${entry.handle}.png?size=160`,
        followers: typeof u?.followers === "number" ? u.followers : null,
        website: blog,
        location: u?.location || null,
        xUrl: u?.twitter_username
          ? `https://x.com/${u.twitter_username.replace(/^@/, "")}`
          : null,
        githubUrl: u?.html_url || `https://github.com/${entry.handle}`,
        projectSlugs: entry.projectSlugs,
        totalStars: entry.totalStars,
        totalLoc: entry.totalLoc,
        isOrg,
      };
    })
    .sort((a, b) => {
      if (a.handle.toLowerCase() === "anomalyco") return -1;
      if (b.handle.toLowerCase() === "anomalyco") return 1;
      return (
        b.totalStars - a.totalStars ||
        b.projectSlugs.length - a.projectSlugs.length ||
        a.name.localeCompare(b.name)
      );
    });

  // Build chronological Field Dispatches (official compiler releases + notable community releases & drops)
  const dispatches: DispatchItem[] = [];
  const anomalyAvatar =
    harvest.users["anomalyco"]?.avatar_url ||
    "https://github.com/anomalyco.png?size=128";

  for (const rel of harvest.bloodReleases) {
    const cleanLines = (rel.body || "")
      .split(/\r?\n/)
      .map((l) => stripMarkdownToPlain(l))
      .filter(
        (l) =>
          l.length > 14 &&
          !/^(early pre-alpha|full changelog|install|checksums|sha256|assets)/i.test(l) &&
          !l.startsWith("http"),
      )
      .slice(0, 2)
      .join(" — ");
    dispatches.push({
      id: `blood-rel-${rel.tag_name}`,
      date: (rel.published_at || "").slice(0, 10) || "2026-12-27",
      kind: "release",
      builderHandle: "anomalyco",
      builderName: "Anomaly",
      builderAvatar: anomalyAvatar,
      projectSlug: "blood",
      projectName: `Blood ${rel.tag_name}`,
      tag: rel.tag_name,
      summary:
        truncateWordBoundary(cleanLines, 220) ||
        `Official Blood compiler & toolchain pre-alpha release ${rel.tag_name}.`,
      url: rel.html_url,
    });
  }

  // Add latest releases from other indexed projects
  for (const p of projects) {
    if (p.slug === "blood") continue;
    const rel = harvest.latestReleases[p.fullName.toLowerCase()];
    const lead = p.builders[0];
    const prof = builders.find(
      (b) => b.handle.toLowerCase() === lead.handle.toLowerCase(),
    );
    if (rel) {
      dispatches.push({
        id: `rel-${p.slug}-${rel.tag_name}`,
        date: (rel.published_at || p.pushedAt).slice(0, 10),
        kind: "release",
        builderHandle: lead.handle,
        builderName: prof?.name || lead.name,
        builderAvatar:
          prof?.avatar || `https://github.com/${lead.handle}.png?size=128`,
        projectSlug: p.slug,
        projectName: p.name,
        tag: rel.tag_name,
        summary: truncateWordBoundary(
          `${p.name} shipped ${rel.tag_name} — ${stripMarkdownToPlain(p.tagline)}`,
          220,
        ),
        url: rel.html_url || p.githubUrl,
      });
    } else if (p.featured || p.official || p.stars >= 20) {
      dispatches.push({
        id: `launch-${p.slug}`,
        date: p.createdAt.slice(0, 10),
        kind: p.official ? "milestone" : "launch",
        builderHandle: lead.handle,
        builderName: prof?.name || lead.name,
        builderAvatar:
          prof?.avatar || `https://github.com/${lead.handle}.png?size=128`,
        projectSlug: p.slug,
        projectName: p.name,
        tag: p.bloodLoc ? `${Math.round(p.bloodLoc / 1000)}K LOC` : null,
        summary: truncateWordBoundary(stripMarkdownToPlain(p.tagline), 220),
        url: p.githubUrl,
      });
    }
  }

  // Add ecosystem milestones
  dispatches.push(
    {
      id: "milestone-109m-loc",
      date: "2026-12-27",
      kind: "ecosystem",
      builderHandle: "ExtraBinoss",
      builderName: "Awesome Blood Census",
      builderAvatar:
        harvest.users["extrabinoss"]?.avatar_url ||
        "https://github.com/ExtraBinoss.png?size=128",
      projectSlug: "extrabinoss-awesome-blood",
      projectName: `${(locParsed.totalLoc / 1_000_000).toFixed(1)}M Lines of Blood`,
      tag: `${locParsed.totalRepos.toLocaleString("en-US")} repos`,
      summary: `Public Blood repositories crossed ${(locParsed.totalLoc / 1_000_000).toFixed(1)}M gross lines across ${locParsed.totalFiles.toLocaleString("en-US")} .blood files in ${locParsed.totalRepos.toLocaleString("en-US")} repositories.`,
      url: "https://github.com/ExtraBinoss/awesome-blood/blob/main/BLOOD_LOC.md",
    },
    {
      id: "milestone-blood-watch",
      date: bloodWatch.date,
      kind: "ecosystem",
      builderHandle: "anomalyco",
      builderName: "Blood Watch",
      builderAvatar: anomalyAvatar,
      projectSlug: "blood-watch",
      projectName: "Deduplicated Blood Census",
      tag: `${bloodWatch.totals.repos.toLocaleString("en-US")} repos`,
      summary: `Anomaly's pure-Blood census tracked ${bloodWatch.totals.repos.toLocaleString("en-US")} public repos from ${bloodWatch.totals.owners.toLocaleString("en-US")} owners with ${(bloodWatch.totals.codeLines / 1_000_000).toFixed(1)}M deduplicated code lines.`,
      url: "https://github.com/anomalyco/blood-watch",
    },
  );

  dispatches.sort((a, b) => b.date.localeCompare(a.date) || a.id.localeCompare(b.id));

  // Build 7 Stack Layers (Blood Vertical Stack)
  const LAYER_DEFS: Array<{
    id: string;
    index: string;
    name: string;
    subtitle: string;
    description: string;
  }> = [
    {
      id: "compiler",
      index: "01",
      name: "Compiler & Language Core",
      subtitle: "Self-hosting compiler, stdlib, verification & benchmarks",
      description:
        "The zero-GC, typed-effects, ownership-checked Blood compiler, standard library, and reproducible cross-language benchmark suites.",
    },
    {
      id: "toolchain",
      index: "02",
      name: "Toolchain, Scanners & Registries",
      subtitle: "Package managers, bundlers, Nix, Tree-sitter & awesome indexes",
      description:
        "Build systems, security scanners, React Native bundlers, grammar definitions, and community registries powering daily Blood development.",
    },
    {
      id: "systems",
      index: "03",
      name: "Systems, Databases & Infra",
      subtitle: "Versioned DBs, Durable Objects, OCI builders & sandboxes",
      description:
        "Single-file SIMD vector databases, actor runtimes, rootless container builders, build sandboxes, and zero-dependency observability daemons.",
    },
    {
      id: "cli",
      index: "04",
      name: "CLI & Terminal Ecosystem",
      subtitle: "Drop-in replacements, fuzzy TUIs & Ratatui-class libraries",
      description:
        "Millisecond native binaries replacing legacy Python/Rust/C shell tools — package installers, shell history TUIs, and terminal UI frameworks.",
    },
    {
      id: "web",
      index: "05",
      name: "Web, Browsers & WebAssembly",
      subtitle: "Zero-import WASM apps, web frameworks & clean-room browsers",
      description:
        "From Anomaly's official blood-web framework and from-scratch browsers to tiny freestanding WebAssembly interactive apps.",
    },
    {
      id: "native",
      index: "06",
      name: "Native Desktop & Mobile",
      subtitle: "iOS, Android, macOS Metal & Hyprland apps in Blood",
      description:
        "Electron-free native applications across Apple Silicon, Linux, Windows, iOS, and Android — launchers, streamers, and native mobile bridges.",
    },
    {
      id: "ai",
      index: "07",
      name: "AI Inference, Agents & Creative",
      subtitle: "Metal/CUDA LLMs, MCP servers, path tracers & film engines",
      description:
        "Local LLM inference engines, agent computer-use harnesses, programmable film studios, GPU path tracers, and WASM 3D games.",
    },
  ];

  const stackLayers: StackLayer[] = LAYER_DEFS.map((def) => {
    const slugs = projects
      .filter((p) => {
        if (def.id === "ai") {
          return p.stackLayer === "ai" || p.stackLayer === "creative";
        }
        return p.stackLayer === def.id;
      })
      .map((p) => p.slug);
    return {
      ...def,
      projectSlugs: slugs,
    };
  });

  const computeBwUnique = (r: BloodWatchData["repos"][number]) =>
    typeof r.uniqueLines === "number"
      ? r.uniqueLines
      : Math.max(
          0,
          (r.lines || 0) -
            (r.sharedLines || 0) -
            ((r as { vendorLines?: number }).vendorLines || 0) -
            ((r as { generatedLines?: number }).generatedLines || 0),
        );

  const coreRepo = harvest.repos.find(
    (r) => r.full_name.toLowerCase() === "anomalyco/blood",
  );
  const bwGrossLines =
    bloodWatch.totals.grossLines ||
    bloodWatch.repos.reduce((sum, r) => sum + (r.lines || 0), 0);
  const bwSharedLines = bloodWatch.repos.reduce(
    (sum, r) => sum + (r.sharedLines || 0),
    0,
  );
  const bwPureUniqueLines = bloodWatch.repos.reduce(
    (sum, r) => sum + computeBwUnique(r),
    0,
  );

  // Build purity-filtered Top-LOC leaderboard (excludes unmodified >50%-shared compiler clones)
  const cleanTopLocRepos = bloodWatch.repos
    .filter((r) => {
      const key = r.name.toLowerCase();
      if (isExcludedRepo(key)) return false;
      if (key === "anomalyco/blood") return true;
      const lines = r.lines || 0;
      const unique = computeBwUnique(r);
      if (lines <= 0) return false;
      const uniqueRatio = unique / lines;
      return uniqueRatio >= 0.5 && unique >= 50_000;
    })
    .sort((a, b) => {
      const ua = a.name.toLowerCase() === "anomalyco/blood" ? a.lines : computeBwUnique(a);
      const ub = b.name.toLowerCase() === "anomalyco/blood" ? b.lines : computeBwUnique(b);
      return ub - ua;
    })
    .slice(0, 18)
    .map((r) => {
      const isCore = r.name.toLowerCase() === "anomalyco/blood";
      const lines = r.lines || 0;
      const uniqueLoc = isCore ? lines : computeBwUnique(r);
      const sharedPct =
        !isCore && lines > 0 && r.sharedLines
          ? Number(((r.sharedLines / lines) * 100).toFixed(1))
          : 0;
      return {
        fullName: r.name,
        slug: slugByFullName.get(r.name.toLowerCase()) || null,
        loc: uniqueLoc,
        files: r.files,
        url: `https://github.com/${r.name}`,
        uniqueLoc,
        sharedPct,
      };
    });

  const pulse: EcosystemPulse = {
    capturedAt: harvest.harvestedAt,
    awesomeSnapshotDate: bloodWatch.date || locParsed.snapshotDate,
    totalTrackedRepos: Math.max(locParsed.totalRepos, bloodWatch.totals.repos),
    bloodWatchRepos: bloodWatch.totals.repos,
    bloodWatchOwners: bloodWatch.totals.owners,
    bloodWatchUniqueFiles: bloodWatch.totals.files,
    bloodWatchUniqueLoc: bloodWatch.totals.lines || bloodWatch.totals.codeLines,
    bloodWatchGrossLoc: bwGrossLines,
    bloodWatchSharedLoc: bwSharedLines,
    bloodWatchPureUniqueLoc: bwPureUniqueLines,
    bloodWatchDate: bloodWatch.date,
    awesomeEntries,
    awesomeGrossLoc: Math.max(locParsed.totalLoc, bwGrossLines),
    awesomeFiles: Math.max(locParsed.totalFiles, bloodWatch.totals.grossFiles || bloodWatch.totals.files),
    topicBloodLangCount: harvest.topicBloodLangTotal,
    coreStars: coreRepo?.stargazers_count || bloodWatch.totals.coreStars,
    coreForks: coreRepo?.forks_count || bloodWatch.totals.coreForks,
    coreLatestRelease: harvest.bloodReleases[0]?.tag_name || "v0.0.25",
    coreAreas: bloodWatch.core.areas,
    repoCreation: bloodWatch.repoCreation,
    starHistory: [
      ...bloodWatch.starHistory,
      ...(coreRepo
        ? [{ at: harvest.harvestedAt, stars: coreRepo.stargazers_count }]
        : []),
    ],
    topLocRepos:
      cleanTopLocRepos.length >= 12
        ? cleanTopLocRepos
        : locParsed.topRepos.slice(0, 18).map((r) => ({
            fullName: r.fullName,
            slug: slugByFullName.get(r.fullName.toLowerCase()) || null,
            loc: r.loc,
            files: r.files,
            url: r.url,
          })),
  };

  const generatedAt = new Date().toISOString();
  const dataset: BloodDataset = {
    generatedAt,
    asOfDate: generatedAt.slice(0, 10),
    stats: {
      indexedProjects: projects.length,
      officialProjects: projects.filter((p) => p.official).length,
      communityProjects: projects.filter((p) => !p.official).length,
      ecosystemRepos: pulse.totalTrackedRepos,
      ecosystemLoc: pulse.awesomeGrossLoc,
      totalIndexedStars: projects.reduce((sum, p) => sum + p.stars, 0),
      buildersCount: builders.length,
      dispatchesCount: dispatches.length,
    },
    pulse,
    projects,
    builders,
    dispatches,
    stackLayers,
  };

  const workerCatalog: WorkerCatalog = {
    generatedAt,
    asOfDate: dataset.asOfDate,
    stats: dataset.stats,
    projects: projects.map((p) => ({
      slug: p.slug,
      fullName: p.fullName,
      name: p.name,
      tagline: p.tagline,
      category: p.category,
      status: p.status,
      official: p.official,
      stars: p.stars,
      forks: p.forks,
      bloodLoc: p.bloodLoc,
      language: p.language,
      latestRelease: p.latestRelease,
      pushedAt: p.pushedAt,
      githubUrl: p.githubUrl,
      homepage: p.homepage,
      builders: p.builders.map((b) => ({ handle: b.handle, name: b.name })),
      stackLayer: p.stackLayer,
    })),
    builders: builders.map((b) => ({
      handle: b.handle,
      githubLogin: b.githubLogin,
      name: b.name,
      role: b.role,
      bio: b.bio,
      avatar: b.avatar,
      projectSlugs: b.projectSlugs,
      totalStars: b.totalStars,
      isOrg: b.isOrg,
    })),
  };

  fs.mkdirSync(path.dirname(OUT_GENERATED), { recursive: true });
  fs.mkdirSync(OUT_CLIENT_DIR, { recursive: true });
  fs.writeFileSync(OUT_GENERATED, JSON.stringify(dataset, null, 2));
  fs.writeFileSync(OUT_WORKER, JSON.stringify(workerCatalog, null, 2));

  const split = encodeSplitClientCatalog(dataset);
  fs.writeFileSync(
    path.join(OUT_CLIENT_DIR, "core.json"),
    JSON.stringify(split.core),
  );
  fs.writeFileSync(
    path.join(OUT_CLIENT_DIR, "builders-extra.json"),
    JSON.stringify(split.buildersExtra),
  );
  fs.writeFileSync(
    path.join(OUT_CLIENT_DIR, "dispatches.json"),
    JSON.stringify(split.dispatches),
  );
  fs.writeFileSync(
    path.join(OUT_CLIENT_DIR, "pulse.json"),
    JSON.stringify(split.pulse),
  );
  fs.writeFileSync(
    path.join(OUT_CLIENT_DIR, "stack.json"),
    JSON.stringify(split.stack),
  );

  // Build strictly-lazy project dossier map (manifest authority, toolchain pin, purity, real deps)
  const manifestPath = path.join(RESEARCH, "manifest_dossiers.json");
  const rawManifests: RawManifestDossier[] = fs.existsSync(manifestPath)
    ? JSON.parse(fs.readFileSync(manifestPath, "utf8"))
    : [];
  const manifestByRepo = new Map<string, RawManifestDossier>(
    rawManifests.map((m) => [m.repo.toLowerCase(), m]),
  );

  const dossiers: ProjectDossierMap = {};
  for (const p of projects) {
    const key = p.fullName.toLowerCase();
    const m = manifestByRepo.get(key);
    const bw = bwByRepo.get(key);
    const entry: ProjectDossier = {};
    if (m) {
      if (m.hasWorkspaceBlood) entry.hasWorkspaceBlood = true;
      if (m.hasPackageBlood) entry.hasPackageBlood = true;
      if (m.hasPackageLock) entry.hasPackageLock = true;
      const tc = m.toolchains?.[0] || null;
      if (tc) {
        entry.toolchain = tc;
        const verMatch = tc.match(/0\.0\.(\d+)/);
        if (verMatch && Number(verMatch[1]) <= 22) {
          entry.preSecurityHardening = true;
        }
      }
      if (m.caps && m.caps.length > 0) entry.caps = m.caps;
      if (m.hasWorkspaceBlood || m.hasPackageBlood) {
        entry.ffiMode = m.directFfi
          ? "direct-ffi"
          : m.depAllowFfi
            ? "dep-ffi"
            : "pure";
        if (m.ffiSymbolCount && m.ffiSymbolCount > 0) {
          entry.ffiSymbols = m.ffiSymbolCount;
        }
        if (m.ffiLibs && m.ffiLibs.length > 0) {
          entry.ffiLibs = m.ffiLibs.slice(0, 8);
        }
      }
      if (m.deps && m.deps.length > 0) {
        const seen = new Set<string>();
        const compactDeps: NonNullable<ProjectDossier["deps"]> = [];
        for (const d of m.deps) {
          if (!d.name) continue;
          const src =
            d.source === "Blood" ||
            d.source === "Git" ||
            d.source === "Path" ||
            d.source === "Workspace"
              ? d.source
              : "Workspace";
          if (src !== "Blood" && src !== "Git") continue;
          const dk = `${src}:${d.name}:${d.url || ""}`;
          if (seen.has(dk)) continue;
          seen.add(dk);
          compactDeps.push({
            name: d.name,
            source: src,
            ...(d.url ? { url: d.url } : {}),
          });
        }
        if (compactDeps.length > 0) entry.deps = compactDeps.slice(0, 18);
      }
    }
    if (bw && bw.lines > 0) {
      const isCore = key === "anomalyco/blood";
      const uniqueLines = isCore ? bw.lines : computeBwUnique(bw);
      const sharedLines = isCore ? 0 : (bw.sharedLines || 0);
      entry.bwLines = bw.lines;
      entry.bwUniqueLines = uniqueLines;
      if (sharedLines > 0) entry.bwSharedLines = sharedLines;
      entry.bwUniqueRatio = Number((uniqueLines / bw.lines).toFixed(4));
    }
    if (Object.keys(entry).length > 0) {
      dossiers[p.slug] = entry;
    }
  }
  fs.writeFileSync(
    path.join(OUT_CLIENT_DIR, "dossiers.json"),
    JSON.stringify(dossiers),
  );

  console.log(
    `[compile] Compiled ${projects.length} projects (${dataset.stats.officialProjects} official, ${dataset.stats.communityProjects} community), ${builders.length} builders, ${dispatches.length} dispatches, ${Object.keys(dossiers).length} dossiers.`,
  );
  console.log(
    `[compile] Ecosystem totals: ${pulse.totalTrackedRepos.toLocaleString()} repos, ${(pulse.awesomeGrossLoc / 1_000_000).toFixed(2)}M LOC, ${pulse.coreStars.toLocaleString()} core stars.`,
  );
}

main();
