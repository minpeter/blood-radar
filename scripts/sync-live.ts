import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const ROOT = process.cwd();
const RESEARCH = path.join(ROOT, "research");

const UPSTREAM_SNAPSHOTS: Array<{ name: string; url: string; file: string }> = [
  {
    name: "Blood Watch latest census",
    url: "https://raw.githubusercontent.com/anomalyco/blood-watch/main/data/latest.json",
    file: "blood_watch_latest.json",
  },
  {
    name: "HOL Awesome Blood JSON",
    url: "https://raw.githubusercontent.com/hashgraph-online/awesome-blood/main/blood.json",
    file: "hol_blood.json",
  },
  {
    name: "ExtraBinoss BLOOD_LOC.md",
    url: "https://raw.githubusercontent.com/ExtraBinoss/awesome-blood/main/BLOOD_LOC.md",
    file: "awesome_extrabinoss_loc.md",
  },
  {
    name: "ExtraBinoss README.md",
    url: "https://raw.githubusercontent.com/ExtraBinoss/awesome-blood/main/README.md",
    file: "awesome_extrabinoss_readme.md",
  },
];

async function refreshUpstreamSnapshots() {
  fs.mkdirSync(RESEARCH, { recursive: true });
  for (const snap of UPSTREAM_SNAPSHOTS) {
    try {
      const res = await fetch(snap.url, {
        headers: { "User-Agent": "blood-index-sync/1.0" },
        signal: AbortSignal.timeout(15000),
      });
      if (!res.ok) {
        console.warn(`[sync] Skipped ${snap.name}: HTTP ${res.status}`);
        continue;
      }
      const text = await res.text();
      if (snap.file.endsWith(".json")) {
        JSON.parse(text); // verify valid JSON before overwriting
      }
      if (text.trim().length > 100) {
        fs.writeFileSync(path.join(RESEARCH, snap.file), text);
        console.log(`[sync] Refreshed research/${snap.file} (${text.length} bytes)`);
      }
    } catch (err) {
      console.warn(
        `[sync] Kept existing research/${snap.file}: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  }
}

function runStep(label: string, args: string[]) {
  console.log(`[sync] ${label}...`);
  const res = spawnSync("bun", args, { stdio: "inherit", cwd: ROOT });
  if (res.status !== 0) {
    process.exit(res.status || 1);
  }
}

await refreshUpstreamSnapshots();
runStep("Harvesting latest Blood ecosystem GitHub data", [
  "run",
  "scripts/harvest-github.ts",
]);
runStep("Compiling generated.json & workerCatalog.json", [
  "run",
  "scripts/compile-data.ts",
]);
runStep("Regenerating 1200x630 PNG OG cards & icons", [
  "run",
  "scripts/generate-og.ts",
]);
console.log("[sync] Blood Index sync complete.");
