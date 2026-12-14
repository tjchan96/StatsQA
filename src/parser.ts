import { Catalog, CatalogSeries, ChartType, Operation, ParsedQuery } from "./types";

const ALIASES: Record<string, string> = {
  usa: "USA",
  us: "USA",
  "u.s.": "USA",
  "u.s.a.": "USA",
  america: "USA",
  "united states": "USA",
  uk: "GBR",
  "u.k.": "GBR",
  britain: "GBR",
  "united kingdom": "GBR",
  "south korea": "KOR",
  korea: "KOR",
  russia: "RUS",
  china: "CHN",
  india: "IND",
  france: "FRA",
  germany: "DEU",
  japan: "JPN",
  brazil: "BRA",
  canada: "CAN",
  australia: "AUS",
  mexico: "MEX",
  spain: "ESP",
  italy: "ITA",
  nigeria: "NGA",
  indonesia: "IDN",
  sweden: "SWE",
  norway: "NOR",
  vietnam: "VNM",
  world: "OWID_WRL",
  global: "OWID_WRL",
};

const STOP = new Set([
  "what", "is", "the", "of", "in", "for", "from", "to", "and", "by", "on", "at", "a", "an",
  "how", "has", "have", "show", "me", "chart", "graph", "compare", "between", "over", "time",
  "since", "until", "top", "bottom", "highest", "lowest", "most", "least", "countries", "country",
  "change", "percent", "growth", "rate", "vs", "versus",
]);

function tokenize(s: string): string[] {
  return s
    .toLowerCase()
    .replace(/[^a-z0-9%]+/g, " ")
    .split(/\s+/)
    .filter((w) => w.length >= 2 && !STOP.has(w) && !/^\d{4}$/.test(w));
}

function scoreSeries(query: string, qTokens: string[], s: CatalogSeries): number {
  const qLow = query.toLowerCase();
  let score = 0;

  for (const kw of s.keywords) {
    const kLow = kw.toLowerCase();
    if (qLow.includes(kLow)) {
      score += kLow.includes(" ") ? 5.0 : 3.2;
    }
  }

  const titleTokens = new Set(tokenize(`${s.title} ${s.id.replace(/-/g, " ")}`));
  const subTokens = new Set(tokenize(s.subtitle));

  for (const t of qTokens) {
    if (titleTokens.has(t)) score += 2.4;
    else if (subTokens.has(t)) score += 0.9;
    else {
      for (const kw of s.keywords) {
        if (kw.toLowerCase().includes(t) && t.length >= 3) {
          score += 1.2;
          break;
        }
      }
    }
  }

  // Disambiguate per-capita vs total CO2
  if (s.id === "co-emissions-per-capita" && (qLow.includes("per capita") || qLow.includes("per person"))) {
    score += 4.0;
  }
  if (s.id === "annual-co2-emissions-per-country" && (qLow.includes("total") || qLow.includes("annual"))) {
    score += 3.0;
  }
  return score;
}

export function parseQuestion(raw: string, catalog: Catalog, forcedSeriesId?: string): ParsedQuery {
  const q = raw.trim();
  const qLow = q.toLowerCase();
  const qTokens = tokenize(q);

  // 1. Match series
  const scored = catalog.series
    .map((s) => ({ s, score: scoreSeries(q, qTokens, s) }))
    .sort((a, b) => b.score - a.score);

  let chosen: CatalogSeries | null = null;
  let confidence = 0;
  if (forcedSeriesId) {
    chosen = catalog.series.find((s) => s.id === forcedSeriesId) || null;
    confidence = chosen ? 10 : 0;
  } else if (scored.length > 0 && scored[0].score >= 2.0) {
    chosen = scored[0].s;
    confidence = scored[0].score;
  }

  const alternatives = scored
    .filter((x) => !chosen || x.s.id !== chosen.id)
    .slice(0, 3)
    .map((x) => x.s);

  // 2. Match places (ISO codes, aliases, and full country names)
  const codeToId = new Map<string, number>();
  for (const e of catalog.entities) {
    if (e.code) codeToId.set(e.code.toUpperCase(), e.id);
  }

  const matchedPlaces: number[] = [];
  const addPlace = (id: number | undefined) => {
    if (id !== undefined && !matchedPlaces.includes(id)) matchedPlaces.push(id);
  };

  for (const [alias, iso] of Object.entries(ALIASES)) {
    const re = new RegExp(`\\b${alias.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i");
    if (re.test(qLow)) {
      addPlace(codeToId.get(iso));
    }
  }
  for (const e of catalog.entities) {
    if (e.name.length < 4) continue;
    const re = new RegExp(`\\b${e.name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i");
    if (re.test(qLow)) {
      addPlace(e.id);
    }
  }

  // 3. Extract years
  let years: [number, number] | null = null;
  const rangeMatch = qLow.match(/\b(1[89]\d{2}|20[0-2]\d)\s*(?:to|-|–|until|through)\s*(1[89]\d{2}|20[0-2]\d)\b/);
  const sinceMatch = qLow.match(/\bsince\s+(1[89]\d{2}|20[0-2]\d)\b/);
  const singleMatch = qLow.match(/\b(1[89]\d{2}|20[0-2]\d)\b/);
  if (rangeMatch) {
    const a = Number(rangeMatch[1]);
    const b = Number(rangeMatch[2]);
    years = [Math.min(a, b), Math.max(a, b)];
  } else if (sinceMatch) {
    years = [Number(sinceMatch[1]), 2025];
  } else if (singleMatch) {
    const y = Number(singleMatch[1]);
    years = [y, y];
  }

  // 4. Operation & limit
  let operation: Operation = "none";
  let limit = 10;
  const topMatch = qLow.match(/\b(?:top|highest|largest|most)\s+(\d{1,2})\b/);
  const botMatch = qLow.match(/\b(?:bottom|lowest|smallest|least)\s+(\d{1,2})\b/);

  if (topMatch || /\b(?:top|highest|largest|most)\b/.test(qLow)) {
    operation = "rank_top";
    limit = topMatch ? Math.min(20, Math.max(3, Number(topMatch[1]))) : 10;
  } else if (botMatch || /\b(?:bottom|lowest|smallest|least)\b/.test(qLow)) {
    operation = "rank_bottom";
    limit = botMatch ? Math.min(20, Math.max(3, Number(botMatch[1]))) : 10;
  } else if (/\b(?:percent|percentage|%)\s*change\b|\bgrowth\b/.test(qLow)) {
    operation = "pct_change";
  } else if (/\bchange\b/.test(qLow)) {
    operation = "change";
  }

  // 5. Chart type
  let chart: ChartType = "line";
  if (operation === "rank_top" || operation === "rank_bottom" || operation === "change" || operation === "pct_change") {
    chart = "bar";
  } else if (years && years[0] === years[1]) {
    chart = "bar";
    if (matchedPlaces.length === 0) {
      operation = "rank_top";
      limit = 12;
    }
  }

  const notes: string[] = [];
  if (chosen && years) {
    const clamped0 = Math.max(chosen.minYear, Math.min(chosen.maxYear, years[0]));
    const clamped1 = Math.max(chosen.minYear, Math.min(chosen.maxYear, years[1]));
    if (clamped0 !== years[0] || clamped1 !== years[1]) {
      notes.push(`Adjusted years to series coverage (${clamped0}–${clamped1}; catalog covers ${chosen.minYear}–${chosen.maxYear}).`);
      years = [clamped0, clamped1];
    }
  }

  return {
    raw: q,
    seriesId: chosen ? chosen.id : null,
    confidence,
    alternatives,
    placeIds: matchedPlaces,
    years,
    operation,
    limit,
    chart,
    notes,
  };
}
