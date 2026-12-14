import "./style.css";
import { BarItem, LineSeriesData, renderBarChart, renderLineChart } from "./charts";
import { parseQuestion } from "./parser";
import { Catalog, CatalogSeries, ParsedQuery, SeriesFile, formatVal } from "./types";

const EXAMPLES = [
  "Population of France, Germany, and Japan from 1950 to 2023",
  "Top 10 countries by solar electricity share in 2024",
  "Life expectancy in China, India, and USA since 1950",
  "GDP per capita percent change in China, India, USA, Germany from 2000 to 2024",
  "CO2 emissions per capita in USA, China, Germany, India since 1990",
];

const app = document.querySelector<HTMLDivElement>("#app");
if (!app) throw new Error("Missing #app container");

app.innerHTML = `
  <header class="topbar">
    <div class="container topbar-inner">
      <a class="brand" href="https://worldincharts.com" title="Back to World in Charts hub">
        <span class="brand-mark" aria-hidden="true"></span>
        <span>World in Charts</span>
      </a>
      <nav class="nav" aria-label="Sites">
        <a href="https://history.worldincharts.com" title="Switch to HistoryFlow">History</a>
        <a class="active" href="./" aria-current="page" title="StatsQA (current site)">Stats</a>
      </nav>
    </div>
  </header>

  <main class="container">
    <section class="hero">
      <p class="eyebrow">stats.worldincharts.com · Our World in Data (CC BY 4.0)</p>
      <h1>StatsQA</h1>
      <p class="lede">
        Ask a statistics question in plain English. Every number is computed directly from static Our World in Data series in your browser — no model ever invents a number.
      </p>
    </section>

    <section class="query-card" aria-label="Ask a statistics question">
      <form id="q-form" class="query-row">
        <input id="q-input" type="text" placeholder="e.g. Population of France and Germany from 1950 to 2023" aria-label="Statistics question" />
        <button id="q-submit" type="submit" title="Run query against the Our World in Data catalog">Chart it</button>
      </form>
      <div class="chips" role="group" aria-label="Example questions">
        ${EXAMPLES.map(
          (ex, i) =>
            `<button class="chip${i === 0 ? " selected" : ""}" type="button" data-q="${ex.replace(/"/g, "&quot;")}" title="Run this example question">${ex}</button>`,
        ).join("")}
      </div>
    </section>

    <section id="result-card" class="result-card" aria-live="polite">
      <p class="loading">Loading catalog...</p>
    </section>

    <section class="catalog-card" aria-label="Available datasets">
      <div class="catalog-head">
        <h2>Loaded catalog (<span id="cat-count">0</span> series)</h2>
        <span id="cat-date" class="muted-sm"></span>
      </div>
      <div id="cat-grid" class="cat-grid"></div>
    </section>
  </main>

  <footer class="footer">
    <div class="container footer-inner">
      <span>StatsQA · stats.worldincharts.com</span>
      <span>Static browser-only queries · Every chart cites its Our World in Data source</span>
    </div>
  </footer>
`;

const seriesCache = new Map<string, SeriesFile>();

async function loadSeries(slug: string): Promise<SeriesFile> {
  const cached = seriesCache.get(slug);
  if (cached) return cached;
  const r = await fetch(`./data/series/${slug}.json`);
  if (!r.ok) throw new Error(`Failed to load series ${slug} (${r.status})`);
  const data: SeriesFile = await r.json();
  seriesCache.set(slug, data);
  return data;
}

function esc(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

async function runQuery(
  catalog: Catalog,
  rawQuestion: string,
  resultEl: HTMLElement,
  forcedSeriesId?: string,
): Promise<void> {
  const parsed: ParsedQuery = parseQuestion(rawQuestion, catalog, forcedSeriesId);

  if (!parsed.seriesId) {
    resultEl.innerHTML = `
      <h2>No dataset for that yet</h2>
      <p class="muted-sm">Closest series in the current catalog (click one to view):</p>
      <div class="alt-row">
        ${parsed.alternatives
          .map(
            (s) =>
              `<button class="alt-btn" type="button" data-sid="${s.id}" title="Show ${esc(s.title)}">${esc(s.title)}</button>`,
          )
          .join("")}
      </div>
    `;
    resultEl.querySelectorAll<HTMLButtonElement>(".alt-btn").forEach((b) => {
      b.addEventListener("click", () => runQuery(catalog, rawQuestion, resultEl, b.dataset.sid));
    });
    return;
  }

  const seriesMeta: CatalogSeries = catalog.series.find((s) => s.id === parsed.seriesId)!;
  resultEl.innerHTML = `<p class="loading">Fetching ${esc(seriesMeta.title)}...</p>`;
  const file = await loadSeries(seriesMeta.id);

  const entityMap = new Map(catalog.entities.map((e) => [e.id, e]));
  const worldId = catalog.entities.find((e) => e.code === "OWID_WRL")?.id;

  // Determine default places if none specified
  let placeIds = [...parsed.placeIds];
  if (placeIds.length === 0 && parsed.chart === "line") {
    const defaults = ["USA", "CHN", "IND", "DEU", "OWID_WRL"];
    for (const code of defaults) {
      const e = catalog.entities.find((x) => x.code === code);
      if (e) placeIds.push(e.id);
    }
    parsed.notes.push("No country specified — showing default comparison (USA, China, India, Germany, World).");
  }

  const y0 = parsed.years ? parsed.years[0] : Math.max(seriesMeta.minYear, seriesMeta.maxYear - 40);
  const y1 = parsed.years ? parsed.years[1] : seriesMeta.maxYear;

  let chartHtml = "";
  let formulaNote = "";
  let chartTitle = `${seriesMeta.title}${seriesMeta.unit ? ` (${seriesMeta.unit})` : ""}`;

  if (parsed.operation === "rank_top" || parsed.operation === "rank_bottom") {
    // Find latest available year <= y1
    let targetYear = y1;
    let atYear = file.rows.filter((r) => r[1] === targetYear && r[0] !== worldId);
    if (atYear.length < 5) {
      const yearsAvail = Array.from(new Set(file.rows.map((r) => r[1]))).sort((a, b) => b - a);
      const fallback = yearsAvail.find((yr) => yr <= y1) ?? yearsAvail[0];
      if (fallback !== undefined && fallback !== targetYear) {
        parsed.notes.push(`Used ${fallback} (latest year with full country coverage <= ${targetYear}).`);
        targetYear = fallback;
        atYear = file.rows.filter((r) => r[1] === targetYear && r[0] !== worldId);
      }
    }
    const sorted = [...atYear].sort((a, b) =>
      parsed.operation === "rank_top" ? b[2] - a[2] : a[2] - b[2],
    );
    const top = sorted.slice(0, parsed.limit);
    const items: BarItem[] = top.map(([eid, , val]) => ({
      label: entityMap.get(eid)?.name ?? `#${eid}`,
      value: val,
    }));
    chartTitle = `${parsed.operation === "rank_top" ? "Top" : "Bottom"} ${items.length} — ${seriesMeta.title} (${targetYear})`;
    chartHtml = renderBarChart(items, seriesMeta.unit);
    formulaNote = `Template: ORDER BY value ${parsed.operation === "rank_top" ? "DESC" : "ASC"} LIMIT ${parsed.limit} WHERE year = ${targetYear}`;
  } else if (parsed.operation === "change" || parsed.operation === "pct_change") {
    const items: BarItem[] = [];
    for (const pid of placeIds) {
      const pRows = file.rows.filter((r) => r[0] === pid && r[1] >= y0 && r[1] <= y1).sort((a, b) => a[1] - b[1]);
      if (pRows.length >= 2) {
        const first = pRows[0];
        const last = pRows[pRows.length - 1];
        const delta =
          parsed.operation === "pct_change"
            ? first[2] !== 0
              ? ((last[2] - first[2]) / Math.abs(first[2])) * 100
              : 0
            : last[2] - first[2];
        items.push({ label: `${entityMap.get(pid)?.name ?? pid} (${first[1]}→${last[1]})`, value: delta });
      }
    }
    items.sort((a, b) => b.value - a.value);
    const outUnit = parsed.operation === "pct_change" ? "%" : seriesMeta.unit;
    chartTitle = `${seriesMeta.title} — ${parsed.operation === "pct_change" ? "% change" : "change"} (${y0}–${y1})`;
    chartHtml = renderBarChart(items, outUnit);
    formulaNote =
      parsed.operation === "pct_change"
        ? `Formula: ((value_end - value_start) / |value_start|) × 100`
        : `Formula: value_end - value_start`;
  } else if (parsed.chart === "bar") {
    const items: BarItem[] = [];
    for (const pid of placeIds) {
      const match = file.rows.find((r) => r[0] === pid && r[1] === y1);
      if (match) {
        items.push({ label: entityMap.get(pid)?.name ?? String(pid), value: match[2] });
      }
    }
    items.sort((a, b) => b.value - a.value);
    chartTitle = `${seriesMeta.title} (${y1})`;
    chartHtml = renderBarChart(items, seriesMeta.unit);
    formulaNote = `Template: SELECT entity, value WHERE year = ${y1}`;
  } else {
    const lineList: LineSeriesData[] = [];
    for (const pid of placeIds) {
      const pts = file.rows
        .filter((r) => r[0] === pid && r[1] >= y0 && r[1] <= y1)
        .map((r) => ({ year: r[1], value: r[2] }));
      if (pts.length > 0) {
        lineList.push({ label: entityMap.get(pid)?.name ?? String(pid), points: pts });
      }
    }
    chartTitle = `${seriesMeta.title} (${y0}–${y1})`;
    chartHtml = renderLineChart(lineList, seriesMeta.unit);
    formulaNote = `Template: SELECT entity, year, value WHERE year BETWEEN ${y0} AND ${y1}`;
  }

  const parsedJson = JSON.stringify({
    series: seriesMeta.id,
    places: placeIds.map((id) => entityMap.get(id)?.code ?? id),
    years: [y0, y1],
    operation: parsed.operation,
    chart: parsed.chart,
  });

  resultEl.innerHTML = `
    <div class="result-head">
      <div>
        <h2>${esc(chartTitle)}</h2>
        ${seriesMeta.subtitle ? `<p class="subtitle">${esc(seriesMeta.subtitle)}</p>` : ""}
      </div>
      <span class="unit-pill">${esc(seriesMeta.unit || "value")}</span>
    </div>

    ${parsed.notes.length ? `<p class="notes">${parsed.notes.map(esc).join(" · ")}</p>` : ""}

    <div class="chart-wrap">${chartHtml}</div>

    <div class="cite-box">
      <div class="cite-main">
        <strong>Showing:</strong> ${esc(seriesMeta.dataset)}
        ${
          parsed.alternatives.length
            ? `<span class="alts"> · Other matches: ${parsed.alternatives
                .slice(0, 2)
                .map(
                  (a) =>
                    `<button type="button" class="inline-alt" data-sid="${a.id}" title="Switch to ${esc(a.title)}">${esc(a.title)}</button>`,
                )
                .join(", ")}</span>`
            : ""
        }
      </div>
      <div class="cite-meta">
        <span><strong>Source:</strong> ${esc(seriesMeta.publisher)}</span> ·
        <span><strong>License:</strong> ${esc(seriesMeta.license)}</span> ·
        <a href="${esc(seriesMeta.url)}" target="_blank" rel="noopener" title="Open dataset on Our World in Data">OWID page</a> ·
        <span>Retrieved ${esc(seriesMeta.retrieved)}</span> ·
        <code>sha256:${seriesMeta.sha256.slice(0, 10)}</code>
      </div>
      <div class="cite-query">
        <span>${esc(formulaNote)}</span> · <code>${esc(parsedJson)}</code>
      </div>
    </div>
  `;

  resultEl.querySelectorAll<HTMLButtonElement>(".inline-alt").forEach((b) => {
    b.addEventListener("click", () => runQuery(catalog, rawQuestion, resultEl, b.dataset.sid));
  });
}

async function boot(): Promise<void> {
  const resp = await fetch("./data/catalog.json");
  if (!resp.ok) throw new Error(`Failed to load catalog.json (${resp.status})`);
  const catalog: Catalog = await resp.json();

  document.querySelector("#cat-count")!.textContent = String(catalog.series.length);
  document.querySelector("#cat-date")!.textContent = `Refreshed ${catalog.retrieved}`;

  const catGrid = document.querySelector<HTMLElement>("#cat-grid")!;
  catGrid.innerHTML = catalog.series
    .map(
      (s) => `
      <button type="button" class="cat-item" data-sid="${s.id}" data-title="${esc(s.title)}" title="Chart ${esc(s.title)} (${s.minYear}–${s.maxYear})">
        <span class="cat-title">${esc(s.title)}</span>
        <span class="cat-meta">${s.minYear}–${s.maxYear} · ${esc(s.unit || "value")}</span>
      </button>`,
    )
    .join("");

  const input = document.querySelector<HTMLInputElement>("#q-input")!;
  const form = document.querySelector<HTMLFormElement>("#q-form")!;
  const resultEl = document.querySelector<HTMLElement>("#result-card")!;
  const chips = Array.from(document.querySelectorAll<HTMLButtonElement>(".chip"));

  const params = new URLSearchParams(window.location.search);
  const initialQ = params.get("q") || EXAMPLES[0];
  input.value = initialQ;

  const submitQuestion = (q: string, forcedId?: string) => {
    input.value = q;
    chips.forEach((c) => c.classList.toggle("selected", c.dataset.q === q));
    runQuery(catalog, q, resultEl, forcedId).catch((err) => {
      resultEl.innerHTML = `<p class="error">Error: ${esc(String(err))}</p>`;
    });
  };

  form.addEventListener("submit", (e) => {
    e.preventDefault();
    if (input.value.trim()) submitQuestion(input.value.trim());
  });

  chips.forEach((chip) => {
    chip.addEventListener("click", () => {
      const q = chip.dataset.q || "";
      if (q) submitQuestion(q);
    });
  });

  catGrid.querySelectorAll<HTMLButtonElement>(".cat-item").forEach((btn) => {
    btn.addEventListener("click", () => {
      const title = btn.dataset.title || "";
      const sid = btn.dataset.sid || "";
      submitQuestion(`${title} in USA, China, India, Germany`, sid);
    });
  });

  // Expose formatVal for debug/sanity
  void formatVal;
  submitQuestion(initialQ);
}

boot().catch((err) => {
  console.error(err);
});
