import { spawnSync } from "node:child_process";

const ROOT = process.cwd();

function runStep(label: string, args: string[]) {
  console.log(`[sync] ${label}...`);
  const res = spawnSync("bun", args, { stdio: "inherit", cwd: ROOT });
  if (res.status !== 0) {
    process.exit(res.status || 1);
  }
}

runStep("Harvesting latest Blood ecosystem GitHub data", [
  "run",
  "scripts/harvest-github.ts",
]);
runStep("Compiling generated.json & workerCatalog.json", [
  "run",
  "scripts/compile-data.ts",
]);
runStep("Regenerating 1200x630 PNG OG cards", [
  "run",
  "scripts/generate-og.ts",
]);
console.log("[sync] Blood Index sync complete.");
