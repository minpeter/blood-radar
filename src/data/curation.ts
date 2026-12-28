/**
 * Shared curation allow/deny constants imported by both build scripts
 * (scripts/harvest-github.ts, scripts/compile-data.ts) and the Cloudflare
 * Worker live overlay (worker/live.ts) so excluded non-Blood or incidental-Blood
 * repositories never leak back in through live discovery.
 */
export const EXCLUDED_REPOS = new Set<string>([
  // Pre-Blood / incidental-binding @anomalyco repos (<10% Blood share)
  "anomalyco/hex",
  "anomalyco/baku",
  "anomalyco/isocast",
  // Zero .blood files / empty stubs
  "samueljcook/vorma",
  "klowndev/bloodtrace-preview",
  // Non-Blood / Rust / Go / TS / Zig repos with incidental Blood snippets or benchmarks
  "danielwh2/dormer",
  "indexable-inc/blaze",
  "r5n-labs/vscode-extensions",
  "bigwhite/experiments",
  "arjaythedev/twelve-dollar-server-challenge",
  "mvanhorn/agent-tincan",
  "openagentsinc/openagents",
  "zupat/related_post_gen",
  "everruns/bashkit",
  "codecrafters-io/build-your-own-redis",
  "jamesward/easyracer",
  "evmts/guillotine",
  "irfndi/prism-liquidity-agent",
  "purefunctor/purescript-iris",
  "harjjotsinghh/helicon",
  "intentic/intentic",
  "elianiva/quorum",
  "morluto/smokinggun",
  "aperturerobotics/starpc",
  "lassejlv/skills",
  "edmundmiller/dotfiles",
  "louishuyng/dotfiles",
  "planetaryescape/mxr",
]);

/**
 * Quarantine list surfaced by the 50-scout ecosystem audit & E1/E3 census:
 * homonym language collisions, unrelated mods, non-Blood org repos, and
 * unmodified 4M-LOC `anomalyco/blood` compiler clones (>75% shared LOC) that
 * distort LOC leaderboards and discovery recall.
 */
export const QUARANTINED_REPOS = new Set<string>([
  // Language & mod homonym disambiguation
  "jkindrix/blood", // separate Rust-implemented "Blood" language (Vale generational refs, created 2026-01-09)
  "jekyllgrim/beautiful-doom", // GZDoom mod containing DECALDEF.blood
  "anomalyco/tear", // non-Blood repository in @anomalyco
  // Unmodified 4M-LOC compiler clones / 0-unique-LOC dumps (E1 Blood Watch census)
  "helms-ai/ferro",
  "blockgameentity/bloody",
  "xray55/blood",
  "jackshort/venom",
  "scottcjn/blood-power",
  "normalityco/oil",
  "cardotrejos/blood-esp32-legacy",
  "alvroble/blood-esp",
  "veritaswiki/blood",
  "nicolasluduena/zonda",
  "ayoubboto/discord-blood",
]);

export function isExcludedRepo(fullName: string): boolean {
  const key = fullName.trim().toLowerCase();
  return EXCLUDED_REPOS.has(key) || QUARANTINED_REPOS.has(key);
}
