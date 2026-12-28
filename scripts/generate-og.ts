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

function renderSvgToPng(svg: string): Buffer {
  const resvg = new Resvg(svg, {
    fitTo: { mode: "width", value: 1200 },
    font: {
      fontFiles: AVAILABLE_FONTS,
      loadSystemFonts: AVAILABLE_FONTS.length === 0,
      defaultFontFamily: "Liberation Sans",
    },
  });
  return resvg.render().asPng();
}

function main() {
  const catalog = JSON.parse(
    fs.readFileSync(CATALOG_PATH, "utf8"),
  ) as WorkerCatalog;

  fs.mkdirSync(path.join(OG_ROOT, "product"), { recursive: true });
  fs.mkdirSync(path.join(OG_ROOT, "builder"), { recursive: true });
  fs.mkdirSync(path.join(OG_ROOT, "page"), { recursive: true });

  const projectNameBySlug = new Map(
    catalog.projects.map((p) => [p.slug, p.name]),
  );

  let count = 0;
  let totalBytes = 0;

  // 1. Page OG cards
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
    fs.writeFileSync(path.join(OG_ROOT, "page", `${page}.png`), png);
    count++;
    totalBytes += png.byteLength;
  }

  // 2. Project OG cards (all indexed projects)
  for (const project of catalog.projects) {
    const svg = renderProjectOgSvg({ project });
    const png = renderSvgToPng(svg);
    fs.writeFileSync(
      path.join(OG_ROOT, "product", `${project.slug}.png`),
      png,
    );
    count++;
    totalBytes += png.byteLength;
  }

  // 3. Top 36 Builder OG cards (remaining builders fall back cleanly or use dynamic .svg)
  for (const builder of catalog.builders.slice(0, 36)) {
    const projectNames = builder.projectSlugs.map(
      (s) => projectNameBySlug.get(s) || s,
    );
    const svg = renderBuilderOgSvg({ builder, projectNames });
    const png = renderSvgToPng(svg);
    fs.writeFileSync(
      path.join(OG_ROOT, "builder", `${builder.handle.toLowerCase()}.png`),
      png,
    );
    count++;
    totalBytes += png.byteLength;
  }

  console.log(
    `[og] Generated ${count} OG PNG cards (${(totalBytes / 1024 / 1024).toFixed(2)} MB total) using ${AVAILABLE_FONTS.length} fonts.`,
  );
}

main();
