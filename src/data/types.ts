export type ProjectCategory =
  | "Official & Core"
  | "AI & Inference"
  | "Native & Mobile"
  | "CLI & Shell"
  | "Web & WASM"
  | "Systems & DB"
  | "Creative & Games"
  | "DevTools & Awesome";

export type ProjectStatus =
  | "official"
  | "breakout"
  | "active"
  | "new"
  | "experimental";

export interface BuilderCredit {
  handle: string;
  name: string;
  commits?: number;
}

export interface ProjectLiveOverlay {
  starDelta: number;
  forkDelta: number;
  hasNewRelease: boolean;
  liveRelease?: string | null;
  recentlyPushed: boolean;
  isNewlyDiscovered?: boolean;
}

export interface BloodProjectItem {
  slug: string;
  fullName: string;
  name: string;
  tagline: string;
  description: string;
  category: ProjectCategory;
  status: ProjectStatus;
  featured?: boolean;
  official?: boolean;
  stars: number;
  forks: number;
  bloodLoc: number | null;
  bloodFiles: number | null;
  bloodShare: number | null; // 0..1 ratio of .blood code
  language: string;
  license: string | null;
  latestRelease: string | null;
  pushedAt: string;
  createdAt: string;
  homepage: string | null;
  githubUrl: string;
  builders: BuilderCredit[];
  highlights: string[];
  topics: string[];
  stackLayer: string;
  targets: string[]; // e.g. ["Native", "WASM", "macOS", "Linux", "iOS/Android"]
  live?: ProjectLiveOverlay;
}

export interface BuilderProfile {
  handle: string;
  githubLogin: string;
  name: string;
  role: string;
  bio: string;
  avatar: string;
  followers: number | null;
  website: string | null;
  location: string | null;
  xUrl: string | null;
  githubUrl: string;
  projectSlugs: string[];
  totalStars: number;
  totalLoc: number;
  isOrg?: boolean;
}

export interface DispatchItem {
  id: string;
  date: string;
  kind: "release" | "launch" | "milestone" | "ecosystem";
  builderHandle: string;
  builderName: string;
  builderAvatar: string;
  projectSlug: string | null;
  projectName: string;
  tag?: string | null;
  summary: string;
  url: string;
}

export interface StackLayer {
  id: string;
  index: string;
  name: string;
  subtitle: string;
  description: string;
  projectSlugs: string[];
}

export interface ProjectDossierDep {
  name: string;
  source: "Blood" | "Git" | "Path" | "Workspace";
  url?: string | null;
}

export interface ProjectDossier {
  hasWorkspaceBlood?: boolean;
  hasPackageBlood?: boolean;
  hasPackageLock?: boolean;
  toolchain?: string | null;
  preSecurityHardening?: boolean;
  caps?: string[];
  ffiMode?: "pure" | "dep-ffi" | "direct-ffi";
  ffiSymbols?: number;
  ffiLibs?: string[];
  deps?: ProjectDossierDep[];
  bwLines?: number | null;
  bwUniqueLines?: number | null;
  bwSharedLines?: number | null;
  bwUniqueRatio?: number | null;
}

export type ProjectDossierMap = Record<string, ProjectDossier>;

export interface EcosystemPulse {
  capturedAt: string;
  awesomeSnapshotDate: string;
  totalTrackedRepos: number; // from ExtraBinoss / Blood Watch combined view
  bloodWatchRepos: number;
  bloodWatchOwners: number;
  bloodWatchUniqueFiles: number;
  bloodWatchUniqueLoc: number;
  bloodWatchGrossLoc?: number;
  bloodWatchSharedLoc?: number;
  bloodWatchPureUniqueLoc?: number;
  bloodWatchDate?: string;
  awesomeEntries: number;
  awesomeGrossLoc: number;
  awesomeFiles: number;
  topicBloodLangCount: number;
  coreStars: number;
  coreForks: number;
  coreLatestRelease: string;
  coreAreas: Array<{
    name: string;
    files: number;
    lines: number;
    codeLines: number;
  }>;
  repoCreation: Array<{
    date: string;
    created: number;
    cumulative: number;
    partial: boolean;
  }>;
  starHistory: Array<{
    at: string;
    stars: number;
  }>;
  topLocRepos: Array<{
    fullName: string;
    slug: string | null;
    loc: number;
    files: number;
    url: string;
    uniqueLoc?: number;
    sharedPct?: number;
  }>;
}

export interface BloodDataset {
  generatedAt: string;
  asOfDate: string;
  stats: {
    indexedProjects: number;
    officialProjects: number;
    communityProjects: number;
    ecosystemRepos: number;
    ecosystemLoc: number;
    totalIndexedStars: number;
    buildersCount: number;
    dispatchesCount: number;
  };
  pulse: EcosystemPulse;
  projects: BloodProjectItem[];
  builders: BuilderProfile[];
  dispatches: DispatchItem[];
  stackLayers: StackLayer[];
}

export interface LiveRepoSnapshot {
  fullName: string;
  name: string;
  owner: string;
  stars: number;
  forks: number;
  pushedAt: string;
  createdAt?: string;
  description?: string | null;
  language?: string | null;
  homepage?: string | null;
  htmlUrl: string;
  latestRelease?: string | null;
  latestReleaseAt?: string | null;
  topics?: string[];
  archived?: boolean;
}

export interface LiveSourceStatus {
  state: "ok" | "cached" | "degraded" | "skipped";
  checkedAt: string;
  note?: string;
  rateLimitRemaining?: number | null;
}

export interface LiveSnapshot {
  version: 1;
  syncedAt: string;
  baselineGeneratedAt: string;
  topicBloodLangTotal: number | null;
  repos: Record<string, LiveRepoSnapshot>;
  newRepos: LiveRepoSnapshot[];
  sources: {
    github: LiveSourceStatus;
  };
}

export interface WorkerCatalogProject {
  slug: string;
  fullName: string;
  name: string;
  tagline: string;
  category: ProjectCategory;
  status: ProjectStatus;
  official?: boolean;
  stars: number;
  forks: number;
  bloodLoc: number | null;
  language: string;
  latestRelease: string | null;
  pushedAt: string;
  githubUrl: string;
  homepage: string | null;
  builders: Array<{ handle: string; name: string }>;
  stackLayer: string;
}

export interface WorkerCatalogBuilder {
  handle: string;
  githubLogin: string;
  name: string;
  role: string;
  bio: string;
  avatar: string;
  projectSlugs: string[];
  totalStars: number;
  isOrg?: boolean;
}

export interface WorkerCatalog {
  generatedAt: string;
  asOfDate: string;
  stats: BloodDataset["stats"];
  projects: WorkerCatalogProject[];
  builders: WorkerCatalogBuilder[];
}
