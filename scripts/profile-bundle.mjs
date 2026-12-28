import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";

const ROOT = path.resolve(import.meta.dirname, "..");
const ASSETS_DIR = path.join(ROOT, ".cloudflare/output/v1/workers/default/assets");
const CHUNKS_DIR = path.join(ASSETS_DIR, "chunks");
const HTML_PATH = path.join(ASSETS_DIR, "index.html");
const WORKER_PATH = path.join(ROOT, ".cloudflare/output/v1/workers/default/bundle/index.js");

const BUDGETS = {
  eagerJsGzBytes: 145 * 1024, // baseline was 203.4 kB gz
  entryIndexGzBytes: 15 * 1024, // baseline was 40.6 kB gz
  coreDataGzBytes: 28 * 1024, // baseline blood-catalog was 51.6 kB gz
  cssGzBytes: 12 * 1024, // baseline was 9.8 kB gz
  minJsChunkRawBytes: 500, // prevent sub-500B micro-chunk waterfalls
  forbiddenEagerChunks: [
    "PulsePage",
    "GraphPage",
    "ConstellationGraph",
    "TeamPage",
    "FeedPage",
    "StackPage",
    "ProjectDrawer",
    "CommandPalette",
    "ShortcutsModal",
    "ProjectTable",
    "vendor-tanstack-table",
    "vendor-tanstack-query",
    "blood-data-dispatches",
    "blood-data-builders",
    "blood-data-pulse",
    "blood-data-stack",
    "blood-data-dossiers",
  ],
};

function fmtKb(bytes) {
  return `${(bytes / 1024).toFixed(2)} kB`;
}

function main() {
  if (!fs.existsSync(CHUNKS_DIR) || !fs.existsSync(HTML_PATH)) {
    console.error("Build output not found. Run `bun run build` first.");
    process.exit(1);
  }

  const html = fs.readFileSync(HTML_PATH, "utf8");
  const eagerRefs = new Set([
    ...[...html.matchAll(/<script[^>]+src="([^"]+)"/g)].map((m) => m[1]),
    ...[...html.matchAll(/<link[^>]+rel="modulepreload"[^>]+href="([^"]+)"/g)].map((m) => m[1]),
    ...[...html.matchAll(/<link[^>]+rel="stylesheet"[^>]+href="([^"]+)"/g)].map((m) => m[1]),
  ]);

  const rows = [];
  let totalRaw = 0, totalGz = 0, totalBr = 0;
  let eagerJsRaw = 0, eagerJsGz = 0, eagerJsBr = 0;
  let eagerCssRaw = 0, eagerCssGz = 0, eagerCssBr = 0;
  let entryIndexGz = 0;
  let coreDataGz = 0;

  for (const file of fs.readdirSync(CHUNKS_DIR).sort()) {
    const buf = fs.readFileSync(path.join(CHUNKS_DIR, file));
    const raw = buf.length;
    const gz = zlib.gzipSync(buf, { level: 9 }).length;
    const br = zlib.brotliCompressSync(buf).length;
    const isEager = eagerRefs.has(`/chunks/${file}`);
    totalRaw += raw;
    totalGz += gz;
    totalBr += br;

    if (isEager && file.endsWith(".js")) {
      eagerJsRaw += raw;
      eagerJsGz += gz;
      eagerJsBr += br;
    }
    if (isEager && file.endsWith(".css")) {
      eagerCssRaw += raw;
      eagerCssGz += gz;
      eagerCssBr += br;
    }
    if (/^index-[A-Za-z0-9_-]+\.js$/.test(file)) entryIndexGz = gz;
    if (/^blood-data-core-[A-Za-z0-9_-]+\.js$/.test(file)) coreDataGz = gz;

    rows.push({ file, isEager, raw, gz, br });
  }

  console.log("=== Blood Index Frontend Bundle Profile ===");
  console.log(
    `${"CHUNK".padEnd(42)} ${"MODE".padEnd(6)} ${"RAW".padStart(10)} ${"GZIP".padStart(10)} ${"BROTLI".padStart(10)}`,
  );
  console.log("-".repeat(82));
  for (const r of rows) {
    console.log(
      `${r.file.padEnd(42)} ${(r.isEager ? "EAGER" : "LAZY").padEnd(6)} ${fmtKb(r.raw).padStart(10)} ${fmtKb(r.gz).padStart(10)} ${fmtKb(r.br).padStart(10)}`,
    );
  }
  console.log("-".repeat(82));
  console.log(
    `${"EAGER JS (index.html)".padEnd(49)} ${fmtKb(eagerJsRaw).padStart(10)} ${fmtKb(eagerJsGz).padStart(10)} ${fmtKb(eagerJsBr).padStart(10)}`,
  );
  console.log(
    `${"EAGER CSS (index.html)".padEnd(49)} ${fmtKb(eagerCssRaw).padStart(10)} ${fmtKb(eagerCssGz).padStart(10)} ${fmtKb(eagerCssBr).padStart(10)}`,
  );
  console.log(
    `${"TOTAL ALL BUILT ASSETS".padEnd(49)} ${fmtKb(totalRaw).padStart(10)} ${fmtKb(totalGz).padStart(10)} ${fmtKb(totalBr).padStart(10)}`,
  );

  if (fs.existsSync(WORKER_PATH)) {
    const wbuf = fs.readFileSync(WORKER_PATH);
    console.log(
      `${"WORKER BUNDLE (SSR/API)".padEnd(49)} ${fmtKb(wbuf.length).padStart(10)} ${fmtKb(zlib.gzipSync(wbuf, { level: 9 }).length).padStart(10)} ${fmtKb(zlib.brotliCompressSync(wbuf).length).padStart(10)}`,
    );
  }

  const failures = [];
  if (eagerJsGz > BUDGETS.eagerJsGzBytes) {
    failures.push(`Eager JS gzip ${fmtKb(eagerJsGz)} exceeds budget ${fmtKb(BUDGETS.eagerJsGzBytes)}`);
  }
  if (entryIndexGz > BUDGETS.entryIndexGzBytes) {
    failures.push(`Entry index.js gzip ${fmtKb(entryIndexGz)} exceeds budget ${fmtKb(BUDGETS.entryIndexGzBytes)}`);
  }
  if (coreDataGz > BUDGETS.coreDataGzBytes) {
    failures.push(`Core catalog gzip ${fmtKb(coreDataGz)} exceeds budget ${fmtKb(BUDGETS.coreDataGzBytes)}`);
  }
  if (eagerCssGz > BUDGETS.cssGzBytes) {
    failures.push(`CSS gzip ${fmtKb(eagerCssGz)} exceeds budget ${fmtKb(BUDGETS.cssGzBytes)}`);
  }
  for (const ref of eagerRefs) {
    for (const forbidden of BUDGETS.forbiddenEagerChunks) {
      if (ref.includes(forbidden)) {
        failures.push(`Forbidden lazy chunk preloaded eagerly in index.html: ${ref}`);
      }
    }
  }
  if (/fonts\.googleapis\.com|fonts\.gstatic\.com/.test(html)) {
    failures.push("Render-blocking external Google Fonts stylesheet found in index.html");
  }
  for (const r of rows) {
    if (r.file.endsWith(".js") && r.raw < BUDGETS.minJsChunkRawBytes) {
      failures.push(`Micro-chunk detected (${r.file}: ${r.raw} B < ${BUDGETS.minJsChunkRawBytes} B)`);
    }
  }

  if (failures.length > 0) {
    console.error("\nBUNDLE BUDGET CHECK FAILED:");
    for (const f of failures) console.error(`  ✗ ${f}`);
    process.exit(1);
  }
  console.log("\n✓ All bundle budget & chunk isolation guards passed.");
}

main();
