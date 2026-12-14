export interface EntityRecord {
  id: number;
  code: string;
  name: string;
}

export interface CatalogSeries {
  id: string;
  title: string;
  subtitle: string;
  unit: string;
  keywords: string[];
  minYear: number;
  maxYear: number;
  placeCount: number;
  publisher: string;
  dataset: string;
  url: string;
  license: string;
  retrieved: string;
  sha256: string;
}

export interface Catalog {
  retrieved: string;
  entities: EntityRecord[];
  series: CatalogSeries[];
}

export interface SeriesFile {
  slug: string;
  rows: [number, number, number][]; // [entityId, year, value]
}

export type Operation = "none" | "change" | "pct_change" | "rank_top" | "rank_bottom";
export type ChartType = "line" | "bar";

export interface ParsedQuery {
  raw: string;
  seriesId: string | null;
  confidence: number;
  alternatives: CatalogSeries[];
  placeIds: number[];
  years: [number, number] | null;
  operation: Operation;
  limit: number;
  chart: ChartType;
  notes: string[];
}

export function formatVal(v: number, unit: string): string {
  const abs = Math.abs(v);
  let num: string;
  if (abs >= 1_000_000_000) num = `${(v / 1_000_000_000).toFixed(2)}B`;
  else if (abs >= 1_000_000) num = `${(v / 1_000_000).toFixed(2)}M`;
  else if (abs >= 10_000) num = `${(v / 1_000).toFixed(1)}k`;
  else if (abs >= 100) num = v.toFixed(1);
  else num = v.toFixed(2).replace(/\.00$/, "");

  if (unit === "$") return `$${num}`;
  if (unit === "%") return `${num}%`;
  return unit ? `${num} ${unit}` : num;
}
