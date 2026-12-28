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

export function isExcludedRepo(fullName: string): boolean {
  return EXCLUDED_REPOS.has(fullName.trim().toLowerCase());
}
