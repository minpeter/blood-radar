import {
  parseAsBoolean,
  parseAsString,
  parseAsStringLiteral,
} from "nuqs";

export const SORT_OPTIONS = [
  "featured",
  "stars",
  "loc",
  "recent",
  "name",
] as const;
export type SortOption = (typeof SORT_OPTIONS)[number];

export const VIEW_OPTIONS = ["grid", "table"] as const;
export type ViewOption = (typeof VIEW_OPTIONS)[number];

export const STATUS_OPTIONS = [
  "all",
  "official",
  "breakout",
  "new",
  "active",
  "experimental",
] as const;
export type StatusFilter = (typeof STATUS_OPTIONS)[number];

export const DISPATCH_KIND_OPTIONS = [
  "all",
  "release",
  "launch",
  "milestone",
  "ecosystem",
] as const;
export type DispatchKindFilter = (typeof DISPATCH_KIND_OPTIONS)[number];

export const GRAPH_LAYOUT_OPTIONS = ["constellation", "orbit"] as const;
export type GraphLayoutOption = (typeof GRAPH_LAYOUT_OPTIONS)[number];

export const GRAPH_LENS_OPTIONS = ["builders", "deps"] as const;
export type GraphLensOption = (typeof GRAPH_LENS_OPTIONS)[number];

export const catalogParsers = {
  q: parseAsString.withDefault(""),
  cat: parseAsString.withDefault("all"),
  builder: parseAsString.withDefault("all"),
  target: parseAsString.withDefault("all"),
  status: parseAsStringLiteral(STATUS_OPTIONS).withDefault("all"),
  sort: parseAsStringLiteral(SORT_OPTIONS).withDefault("featured"),
  view: parseAsStringLiteral(VIEW_OPTIONS).withDefault("grid"),
  officialOnly: parseAsBoolean.withDefault(false),
  liveOnly: parseAsBoolean.withDefault(false),
  demoOnly: parseAsBoolean.withDefault(false),
};

export const feedParsers = {
  q: parseAsString.withDefault(""),
  builder: parseAsString.withDefault("all"),
  kind: parseAsStringLiteral(DISPATCH_KIND_OPTIONS).withDefault("all"),
};

export const graphParsers = {
  lens: parseAsStringLiteral(GRAPH_LENS_OPTIONS).withDefault("builders"),
  mode: parseAsStringLiteral(GRAPH_LAYOUT_OPTIONS).withDefault("constellation"),
  node: parseAsString,
  cat: parseAsString.withDefault("all"),
  layer: parseAsString.withDefault("all"),
  officialOnly: parseAsBoolean.withDefault(false),
  labels: parseAsBoolean.withDefault(false),
  q: parseAsString.withDefault(""),
};

export const itemParser = parseAsString;
