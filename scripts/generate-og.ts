import fs from "node:fs";
import path from "node:path";
import { Resvg } from "@resvg/resvg-js";
import type { WorkerCatalog } from "../src/data/types";
import {
  renderBuilderOgSvg,
  renderPageOgSvg,
  renderProjectOgSvg,
  type PageCardInput,
} from "../worker/ogCardSvg";

const ROOT = process.cwd();
const PUBLIC = path.join(ROOT, "public");
const OG_ROOT = path.join(PUBLIC, "og");
const CATALOG_PATH = path.join(ROOT, "src/data/workerCatalog.json");

const SYSTEM_FONT_CANDIDATES = [
  "/usr/share/fonts/liberation/LiberationSans-Regular.ttf",
  "/usr/share/fonts/liberation/LiberationSans-Bold.ttf",
  "/usr/share/fonts/liberation/LiberationMono-Regular.ttf",
  "/usr/share/fonts/liberation/LiberationMono-Bold.ttf",
  "/usr/share/fonts/noto/NotoSans-Regular.ttf",
  "/usr/share/fonts/noto/NotoSans-Bold.ttf",
  "/usr/share/fonts/noto/NotoSansMono-Regular.ttf",
  "/usr/share/fonts/noto/NotoSansMono-Bold.ttf",
];

const AVAILABLE_FONTS = SYSTEM_FONT_CANDIDATES.filter((p) => fs.existsSync(p));

function renderSvgToPng(svg: string, width = 1200): Buffer {
  const resvg = new Resvg(svg, {
    fitTo: { mode: "width", value: width },
    font: {
      fontFiles: AVAILABLE_FONTS,
      loadSystemFonts: AVAILABLE_FONTS.length === 0,
      defaultFontFamily: "Liberation Sans",
    },
  });
  return resvg.render().asPng();
}

function wrapPngInIco(png: Buffer, size: number): Buffer {
  // Single-entry ICO container wrapping a PNG payload (supported by all modern browsers)
  const header = Buffer.alloc(22);
  header.writeUInt16LE(0, 0); // reserved
  header.writeUInt16LE(1, 2); // type = icon
  header.writeUInt16LE(1, 4); // count = 1
  header.writeUInt8(size >= 256 ? 0 : size, 6); // width
  header.writeUInt8(size >= 256 ? 0 : size, 7); // height
  header.writeUInt8(0, 8); // color palette
  header.writeUInt8(0, 9); // reserved
  header.writeUInt16LE(1, 10); // color planes
  header.writeUInt16LE(32, 12); // bits per pixel
  header.writeUInt32LE(png.byteLength, 14); // image size
  header.writeUInt32LE(22, 18); // offset to image data
  return Buffer.concat([header, png]);
}

function pruneStalePngs(dir: string, keepFilenames: Set<string>): number {
  if (!fs.existsSync(dir)) return 0;
  let removed = 0;
  for (const file of fs.readdirSync(dir)) {
    if (file.endsWith(".png") && !keepFilenames.has(file)) {
      fs.unlinkSync(path.join(dir, file));
      removed++;
    }
  }
  return removed;
}

const APP_ICON_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="180" height="180" viewBox="0 0 180 180">
  <rect width="180" height="180" fill="#000000"/>
  <rect x="10" y="10" width="160" height="160" fill="none" stroke="#dc1f3a" stroke-opacity="0.32" stroke-width="2"/>
  <path d="M90 30c3.6 0 7 2 8.8 5.2l31.4 53.6a46 46 0 1 1-80.4 0l31.4-53.6C83 32 86.4 30 90 30Z" fill="#dc1f3a"/>
</svg>`;

function main() {
  const catalog = JSON.parse(
    fs.readFileSync(CATALOG_PATH, "utf8"),
  ) as WorkerCatalog;

  const productDir = path.join(OG_ROOT, "product");
  const builderDir = path.join(OG_ROOT, "builder");
  const pageDir = path.join(OG_ROOT, "page");

  fs.mkdirSync(productDir, { recursive: true });
  fs.mkdirSync(builderDir, { recursive: true });
  fs.mkdirSync(pageDir, { recursive: true });

  const projectNameBySlug = new Map(
    catalog.projects.map((p) => [p.slug, p.name]),
  );

  let count = 0;
  let totalBytes = 0;

  // 1. Page OG cards (6/6)
  const pages: Array<PageCardInput["page"]> = [
    "index",
    "graph",
    "feed",
    "team",
    "pulse",
    "stack",
  ];
  for (const page of pages) {
    const svg = renderPageOgSvg({ page, catalog });
    const png = renderSvgToPng(svg);
    fs.writeFileSync(path.join(pageDir, `${page}.png`), png);
    count++;
    totalBytes += png.byteLength;
  }

  // 2. Project OG cards (100% of indexed projects) + prune stale PNGs
  const expectedProducts = new Set<string>();
  for (const project of catalog.projects) {
    const file = `${project.slug}.png`;
    expectedProducts.add(file);
    const svg = renderProjectOgSvg({ project });
    const png = renderSvgToPng(svg);
    fs.writeFileSync(path.join(productDir, file), png);
    count++;
    totalBytes += png.byteLength;
  }
  const prunedProducts = pruneStalePngs(productDir, expectedProducts);

  // 3. Builder OG cards (100% of indexed builders — zero missing fallback PNGs) + prune stale PNGs
  const expectedBuilders = new Set<string>();
  for (const builder of catalog.builders) {
    const file = `${builder.handle.toLowerCase()}.png`;
    expectedBuilders.add(file);
    const projectNames = builder.projectSlugs.map(
      (s) => projectNameBySlug.get(s) || s,
    );
    const svg = renderBuilderOgSvg({ builder, projectNames });
    const png = renderSvgToPng(svg);
    fs.writeFileSync(path.join(builderDir, file), png);
    count++;
    totalBytes += png.byteLength;
  }
  const prunedBuilders = pruneStalePngs(builderDir, expectedBuilders);

  // 4. Static brand icons (apple-touch-icon.png + favicon.ico)
  const appleTouchPng = renderSvgToPng(APP_ICON_SVG, 180);
  fs.writeFileSync(path.join(PUBLIC, "apple-touch-icon.png"), appleTouchPng);
  const faviconPng32 = renderSvgToPng(APP_ICON_SVG, 32);
  fs.writeFileSync(path.join(PUBLIC, "favicon.ico"), wrapPngInIco(faviconPng32, 32));

  console.log(
    `[og] Generated ${count} OG PNG cards (${(totalBytes / 1024 / 1024).toFixed(2)} MB total; pruned ${prunedProducts} stale project + ${prunedBuilders} stale builder PNGs) + apple-touch-icon.png & favicon.ico using ${AVAILABLE_FONTS.length} fonts.`,
  );
}

main();
