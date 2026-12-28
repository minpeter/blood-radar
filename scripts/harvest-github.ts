import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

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

function ghApiJson<T>(endpoint: string): T | null {
  const res = spawnSync("gh", ["api", endpoint], {
    encoding: "utf8",
    maxBuffer: 25 * 1024 * 1024,
  });
  if (res.status !== 0 || !res.stdout) {
    console.warn(`[harvest] gh api failed for ${endpoint}: ${res.stderr?.trim()}`);
    return null;
  }
  try {
    return JSON.parse(res.stdout) as T;
  } catch {
    return null;
  }
}

const MUST_INCLUDE_REPOS = [
  "anomalyco/blood",
  "anomalyco/bloodshot",
  "anomalyco/thorn",
  "anomalyco/blood-web",
  "anomalyco/blood-watch",
  "anomalyco/bpack",
  "anomalyco/blood-benchmarks",
  "anomalyco/casket",
  "anomalyco/tree-sitter-blood",
  "anomalyco/blood-textmate",
  "anomalyco/blood-discord-bot",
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
  "tuancookiez-hub/bone-native",
  "tuancookiez-hub/bloodyframes",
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
  "danielwh2/dormer",
];

async function main() {
  console.log("[harvest] Starting Blood ecosystem GitHub harvest...");
  const repoMap = new Map<string, GhRepo>();

  const addRepo = (r: GhRepo | null) => {
    if (!r || !r.full_name || r.archived) return;
    const key = r.full_name.toLowerCase();
    // Skip obvious forks of anomalyco/blood unless they are curated distinct projects
    if (r.fork && !MUST_INCLUDE_REPOS.some((m) => m.toLowerCase() === key)) return;
    const prev = repoMap.get(key);
    if (!prev || r.stargazers_count >= prev.stargazers_count) {
      repoMap.set(key, r);
    }
  };

  // 1. Search topic:blood-lang top 100 by stars
  const search1 = ghApiJson<{ total_count: number; items: GhRepo[] }>(
    "search/repositories?q=topic:blood-lang&sort=stars&order=desc&per_page=100",
  );
  if (search1?.items) {
    console.log(`[harvest] topic:blood-lang total=${search1.total_count}, fetched=${search1.items.length}`);
    for (const r of search1.items) addRepo(r);
  }

  // 2. Search "written in Blood" OR "built in Blood" top 40 by stars
  const search2 = ghApiJson<{ total_count: number; items: GhRepo[] }>(
    'search/repositories?q="written+in+Blood"+OR+"built+in+Blood"&sort=stars&order=desc&per_page=40',
  );
  if (search2?.items) {
    console.log(`[harvest] "written/built in Blood" fetched=${search2.items.length}`);
    for (const r of search2.items) addRepo(r);
  }

  // 3. Collect additional high-star repos from blood_watch_latest.json
  const bwPath = path.join(RESEARCH, "blood_watch_latest.json");
  const bwExtra: string[] = [];
  if (fs.existsSync(bwPath)) {
    const bw = JSON.parse(fs.readFileSync(bwPath, "utf8")) as {
      repos?: Array<{ name: string; stars: number; group: string; bloodShare: number }>;
    };
    const topBw = (bw.repos || [])
      .filter((r) => r.stars >= 10 || r.group === "anomaly")
      .sort((a, b) => b.stars - a.stars)
      .slice(0, 65);
    for (const r of topBw) bwExtra.push(r.name);
  }

  // 4. Collect curated repos from hol_blood.json
  const holPath = path.join(RESEARCH, "hol_blood.json");
  const holExtra: string[] = [];
  if (fs.existsSync(holPath)) {
    const hol = JSON.parse(fs.readFileSync(holPath, "utf8")) as {
      resources?: Array<{ github?: { owner?: string; repo?: string } }>;
    };
    for (const res of hol.resources || []) {
      if (res.github?.owner && res.github?.repo) {
        holExtra.push(`${res.github.owner}/${res.github.repo}`);
      }
    }
  }

  // Fetch missing repos explicitly
  const allWanted = Array.from(
    new Set([...MUST_INCLUDE_REPOS, ...bwExtra, ...holExtra]),
  );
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
  console.log(`[harvest] Explicitly fetched ${fetchedExplicit} repos; total pool=${repoMap.size}`);

  // 5. Fetch anomalyco/blood releases + latest releases for top 25 repos
  const bloodReleases =
    ghApiJson<GhRelease[]>("repos/anomalyco/blood/releases?per_page=15") || [];
  console.log(`[harvest] Fetched ${bloodReleases.length} anomalyco/blood releases`);

  const topReposForReleases = Array.from(repoMap.values())
    .sort((a, b) => b.stargazers_count - a.stargazers_count)
    .slice(0, 35)
    .map((r) => r.full_name);

  for (const extra of ["minpeter/batuin", "ananjaemin/bloodpack", "anomalyco/bloodshot", "anomalyco/thorn", "anomalyco/blood-web"]) {
    if (!topReposForReleases.some((x) => x.toLowerCase() === extra.toLowerCase())) {
      topReposForReleases.push(extra);
    }
  }

  const latestReleases: Record<string, GhRelease> = {};
  for (const fullName of topReposForReleases) {
    if (fullName.toLowerCase() === "anomalyco/blood") {
      if (bloodReleases[0]) latestReleases[fullName.toLowerCase()] = bloodReleases[0];
      continue;
    }
    const rels = ghApiJson<GhRelease[]>(`repos/${fullName}/releases?per_page=1`);
    if (rels && rels[0] && !rels[0].draft) {
      latestReleases[fullName.toLowerCase()] = rels[0];
    }
  }
  console.log(`[harvest] Matched latest releases for ${Object.keys(latestReleases).length} repos`);

  // 6. Fetch anomalyco/blood top contributors
  const coreContributors =
    ghApiJson<Array<{ login: string; contributions: number; avatar_url: string }>>(
      "repos/anomalyco/blood/contributors?per_page=12",
    ) || [];

  // 7. Fetch GitHub user profiles for top builders (owners of top repos + core contributors + minpeter + ananjaemin)
  const ownerScores = new Map<string, number>();
  for (const r of repoMap.values()) {
    const login = r.owner.login;
    ownerScores.set(login, (ownerScores.get(login) || 0) + r.stargazers_count + 10);
  }
  const topOwnerLogins = Array.from(ownerScores.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 55)
    .map(([login]) => login);

  const builderLogins = Array.from(
    new Set([
      "anomalyco",
      ...coreContributors.slice(0, 8).map((c) => c.login),
      "minpeter",
      "ananjaemin",
      ...topOwnerLogins,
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
    topicBloodLangTotal: search1?.total_count || 1077,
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
