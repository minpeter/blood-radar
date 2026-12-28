import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { isExcludedRepo } from "../src/data/curation";

const ROOT = process.cwd();
const RESEARCH = path.join(ROOT, "research");

interface GhRepo {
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
  default_branch?: string;
}

interface GhRelease {
  tag_name: string;
  name: string | null;
  body: string | null;
  published_at: string;
  html_url: string;
  prerelease?: boolean;
  draft?: boolean;
}

interface GhUser {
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

function sleepSync(ms: number): void {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    // short synchronous pause for retry backoff
  }
}

function ghApiJson<T>(endpoint: string, retries = 2): T | null {
  for (let attempt = 0; attempt <= retries; attempt++) {
    const res = spawnSync("gh", ["api", endpoint], {
      encoding: "utf8",
      maxBuffer: 25 * 1024 * 1024,
    });
    if (res.status === 0 && res.stdout) {
      try {
        return JSON.parse(res.stdout) as T;
      } catch {
        return null;
      }
    }
    const stderr = (res.stderr || "").trim();
    const isTransient =
      /502|503|504|timeout|secondary rate limit|EOF|connection reset/i.test(stderr);
    if (isTransient && attempt < retries) {
      sleepSync(600 * (attempt + 1));
      continue;
    }
    if (!/404/.test(stderr)) {
      console.warn(`[harvest] gh api failed for ${endpoint}: ${stderr}`);
    }
    return null;
  }
  return null;
}

const MUST_INCLUDE_REPOS = [
  // Official @anomalyco Blood repos
  "anomalyco/blood",
  "anomalyco/bloodshot",
  "anomalyco/thorn",
  "anomalyco/thorn-packages",
  "anomalyco/blood-web",
  "anomalyco/blood-watch",
  "anomalyco/bpack",
  "anomalyco/blood-benchmarks",
  "anomalyco/casket",
  "anomalyco/crypt",
  "anomalyco/thermite",
  "anomalyco/psychoscript",
  "anomalyco/tree-sitter-blood",
  "anomalyco/blood-textmate",
  "anomalyco/blood-discord-bot",
  // Curated & standout community repos
  "minpeter/batuin",
  "ananjaemin/bloodpack",
  "ananjaemin/vampyr",
  "ananjaemin/bloodless-shave",
  "hashgraph-online/awesome-blood",
  "hashgraph-online/blood-scanner",
  "ExtraBinoss/awesome-blood",
  "neiii/awesome-blood",
  "Ucok23/awesome-blood",
  "erkamyaman/blood-native",
  "Heman10x-NGU/llama.blood",
  "0xkernveil/BloodDB",
  "vixhal-baraiya/microgpt-blood",
  "orhun/batatui",
  "G-man3207/Hemoglobin",
  "BenGFly/retina",
  "ribelo/skybleed",
  "ribelo/argos",
  "tuancookiez-hub/bone-native",
  "tuancookiez-hub/bloodyframes",
  "tuancookiez-hub/bloodscreen",
  "erik-kroon/bloodstream",
  "robzilla1738/blood-transfusion",
  "robzilla1738/blood-computer-use",
  "baronunread/blood-oath",
  "grisetio/blood-nix",
  "fahmiirsyadk/devour",
  "ryuzcorp/blade",
  "tryalan-ai/bpip",
  "y0u-0/blood-supercluster",
  "Illyism/bloodtorrent",
  "haalp/paint2blood",
  "mattmartinez/Murmur",
  "luizsdev/BloodKit",
  "tunnckoCoreHQ/hyper-blood",
  "ilyasakin/blooddoom",
  "SuarezPM/bloodopolis",
  "caionunespn/bloodify",
  "saahiyo/BloodMesh",
  "louishuyng/muoi",
  "PranshuBasak/Traylit",
  "goamaan/Vein",
  // High-signal genuine Blood community repos surfaced in ecosystem audit
  "needle-tools/bloodwork",
  "Dafenxz0/blooddesk",
  "luisfelipeluis49/blood-pdf",
  "forktheseguys/blood-stt",
  "consolelabs/leech",
  "EkuboProtocol/indexer",
  "m7b-io/snav",
  "Traves-Theberge/llama.blood",
  "bentsignal/vial",
  "vjeux/stlaplus",
  "devteapot/bloody",
  "Artemis-Development-Group/slice",
  "luciaans/Bloodforge",
  "binoverfl0w/bludcord",
  "jackoregankenny/mitosis",
  "nodetool-ai/retake",
  "sylvanismm/bloody3d",
  "davidpdrsn/blood-launcher",
  "sdairs/bloodhouse",
  "isbkch/bloodtv",
  "nichochar/koma",
  "maria-rcks/clottr",
  "maria-rcks/b3code",
  "shanmukh05/BloodLFM",
  "regueiroangel/arteria",
  "oieduardorabelo/bloodgraph",
  "TryWorld2026/vein",
  "Siyfion/coagula",
  "pc-style/tsb",
  "dazacode/bloodcn",
  "voidfab/bloodmagic",
  "rvcas/spatter",
  "wired-layer-co-labs/uv-blood",
  // Tier-1 verified omissions surfaced in the 50-scout ecosystem sweep
  "context-dot-dev/blood-browser",
  "urosnikolic/bloodql",
  "mail-0/bloodui",
  "isthisben/clot",
  "pondpilot/flowscope",
  "butttons/dora",
  "porabuild/bloodheroui",
  "saboorsarem/blood-office",
  "backplaneworks/kicad-blood",
  "thimorrow/bloodwright",
  "awesamarth/bloodify",
  "arhen/pi-blood",
  "osfv/basalt",
  "lusor-ai/blood-phone",
  "samar-58/venule",
  "moizibnyousaf/marketing-cli",
  "gensprite-org/systole",
  "aahmed-se/hemera",
  "Zerya-Dev/papercut",
  "spinualexandru/raylib-blood-bindings",
  "gjmcclintock/buckdb",
  "rlweb/workers-blood",
  "s4wave/blood-webrtc",
  "sigmasd/blood-repl",
  "itsjkb/blood-rave",
  "ahmed-dev25/bloodmcp",
  "crbanman/bloodpod",
  "rezaularif/portpulse",
  "conikeec/blood-lsp",
  "0xHenrique/blood-mode",
  "legacycodehq/vscode-blood",
  "marcalexiei/setup-blood",
  "jzebedee/blood-devcontainer",
];

async function main() {
  console.log("[harvest] Starting Blood ecosystem GitHub harvest...");
  const repoMap = new Map<string, GhRepo>();
  const mustSet = new Set(MUST_INCLUDE_REPOS.map((m) => m.toLowerCase()));

  const addRepo = (r: GhRepo | null) => {
    if (!r || !r.full_name || r.archived) return;
    const key = r.full_name.toLowerCase();
    if (isExcludedRepo(key)) return;
    if (r.fork && !mustSet.has(key)) return;
    const prev = repoMap.get(key);
    if (!prev || r.stargazers_count >= prev.stargazers_count) {
      repoMap.set(key, r);
    }
  };

  // 1. Search topic:blood-lang pages 1-2 (top 200 by stars)
  let topicBloodLangTotal = 1080;
  for (const page of [1, 2]) {
    const search = ghApiJson<{ total_count: number; items: GhRepo[] }>(
      `search/repositories?q=topic:blood-lang&sort=stars&order=desc&per_page=100&page=${page}`,
    );
    if (search?.items) {
      if (page === 1 && typeof search.total_count === "number") {
        topicBloodLangTotal = search.total_count;
      }
      console.log(
        `[harvest] topic:blood-lang page=${page} total=${search.total_count}, fetched=${search.items.length}`,
      );
      for (const r of search.items) addRepo(r);
      if (search.items.length < 100) break;
    }
  }

  // 2. Search "written in Blood" OR "built in Blood" top 100 by stars
  const search2 = ghApiJson<{ total_count: number; items: GhRepo[] }>(
    'search/repositories?q="written+in+Blood"+OR+"built+in+Blood"&sort=stars&order=desc&per_page=100&page=1',
  );
  if (search2?.items) {
    console.log(
      `[harvest] "written/built in Blood" total=${search2.total_count}, fetched=${search2.items.length}`,
    );
    for (const r of search2.items) addRepo(r);
  }

  // 3. Query /orgs/anomalyco/repos (pages 1-2) to keep official Blood repos current
  for (const page of [1, 2]) {
    const orgRepos = ghApiJson<GhRepo[]>(
      `orgs/anomalyco/repos?per_page=100&sort=pushed&direction=desc&page=${page}`,
    );
    if (!orgRepos || orgRepos.length === 0) break;
    for (const r of orgRepos) {
      const key = r.full_name.toLowerCase();
      if (isExcludedRepo(key)) continue;
      if (
        mustSet.has(key) ||
        /\bblood\b|thorn/i.test(`${r.name} ${r.description || ""}`)
      ) {
        addRepo(r);
      }
    }
    if (orgRepos.length < 100) break;
  }

  // 4. Collect additional genuine Blood repos from blood_watch_latest.json (bloodShare >= 0.25)
  const bwPath = path.join(RESEARCH, "blood_watch_latest.json");
  const bwExtra: string[] = [];
  if (fs.existsSync(bwPath)) {
    const bw = JSON.parse(fs.readFileSync(bwPath, "utf8")) as {
      repos?: Array<{
        name: string;
        stars: number;
        group: string;
        bloodShare: number;
        files: number;
      }>;
    };
    const topBw = (bw.repos || [])
      .filter(
        (r) =>
          !isExcludedRepo(r.name) &&
          r.files > 0 &&
          r.bloodShare >= 0.25 &&
          (r.stars >= 8 || r.group === "anomaly"),
      )
      .sort((a, b) => b.stars - a.stars)
      .slice(0, 80);
    for (const r of topBw) bwExtra.push(r.name);
  }

  // 5. Collect curated repos from hol_blood.json
  const holPath = path.join(RESEARCH, "hol_blood.json");
  const holExtra: string[] = [];
  if (fs.existsSync(holPath)) {
    const hol = JSON.parse(fs.readFileSync(holPath, "utf8")) as {
      resources?: Array<{ github?: { owner?: string; repo?: string } }>;
    };
    for (const res of hol.resources || []) {
      if (res.github?.owner && res.github?.repo) {
        const fn = `${res.github.owner}/${res.github.repo}`;
        if (!isExcludedRepo(fn)) holExtra.push(fn);
      }
    }
  }

  // Fetch missing wanted repos explicitly
  const allWanted = Array.from(
    new Set([...MUST_INCLUDE_REPOS, ...bwExtra, ...holExtra]),
  ).filter((fn) => !isExcludedRepo(fn));

  let fetchedExplicit = 0;
  for (const fullName of allWanted) {
    const key = fullName.toLowerCase();
    if (repoMap.has(key)) continue;
    const r = ghApiJson<GhRepo>(`repos/${fullName}`);
    if (r) {
      addRepo(r);
      fetchedExplicit++;
    }
  }
  console.log(
    `[harvest] Explicitly fetched ${fetchedExplicit} repos; total pool=${repoMap.size}`,
  );

  // 6. Fetch anomalyco/blood releases + latest releases for ALL curated + top 120 repos
  const bloodReleases =
    ghApiJson<GhRelease[]>("repos/anomalyco/blood/releases?per_page=15") || [];
  console.log(
    `[harvest] Fetched ${bloodReleases.length} anomalyco/blood releases`,
  );

  const releaseTargets = Array.from(
    new Set([
      ...MUST_INCLUDE_REPOS,
      ...Array.from(repoMap.values())
        .sort((a, b) => b.stargazers_count - a.stargazers_count)
        .slice(0, 120)
        .map((r) => r.full_name),
    ]),
  ).filter((fn) => !isExcludedRepo(fn));

  const latestReleases: Record<string, GhRelease> = {};
  for (const fullName of releaseTargets) {
    const key = fullName.toLowerCase();
    if (key === "anomalyco/blood") {
      if (bloodReleases[0]) latestReleases[key] = bloodReleases[0];
      continue;
    }
    const rels = ghApiJson<GhRelease[]>(`repos/${fullName}/releases?per_page=1`);
    if (rels && rels[0] && !rels[0].draft) {
      latestReleases[key] = rels[0];
    }
  }
  console.log(
    `[harvest] Matched latest releases for ${Object.keys(latestReleases).length} repos`,
  );

  // 7. Fetch anomalyco/blood top contributors
  const coreContributors =
    ghApiJson<
      Array<{ login: string; contributions: number; avatar_url: string }>
    >("repos/anomalyco/blood/contributors?per_page=12") || [];

  // 8. Fetch GitHub user profiles for ALL candidate owners + core contributors (no 55-builder cap)
  const prioritizedRepos = Array.from(repoMap.values())
    .sort((a, b) => {
      const ma = mustSet.has(a.full_name.toLowerCase()) ? 1 : 0;
      const mb = mustSet.has(b.full_name.toLowerCase()) ? 1 : 0;
      if (ma !== mb) return mb - ma;
      return b.stargazers_count - a.stargazers_count;
    })
    .slice(0, 180);

  const builderLogins = Array.from(
    new Set([
      "anomalyco",
      ...coreContributors.slice(0, 8).map((c) => c.login),
      "minpeter",
      "ananjaemin",
      ...prioritizedRepos.map((r) => r.owner.login),
    ]),
  );

  const users: Record<string, GhUser> = {};
  for (const login of builderLogins) {
    if (login.endsWith("[bot]")) continue;
    const u = ghApiJson<GhUser>(`users/${login}`);
    if (u) users[login.toLowerCase()] = u;
  }
  console.log(`[harvest] Fetched ${Object.keys(users).length} builder profiles`);

  const output = {
    harvestedAt: new Date().toISOString(),
    topicBloodLangTotal,
    repos: Array.from(repoMap.values()).sort(
      (a, b) => b.stargazers_count - a.stargazers_count,
    ),
    bloodReleases,
    latestReleases,
    coreContributors,
    users,
  };

  fs.writeFileSync(
    path.join(RESEARCH, "github_ecosystem.json"),
    JSON.stringify(output, null, 2),
  );
  console.log(
    `[harvest] Wrote research/github_ecosystem.json (${output.repos.length} repos, ${Object.keys(users).length} profiles)`,
  );
}

main().catch((err) => {
  console.error("[harvest] Fatal error:", err);
  process.exit(1);
});
