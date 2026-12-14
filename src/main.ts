import "./style.css";

interface SampleQuery {
  prompt: string;
  parsed: string;
}

const samples: SampleQuery[] = [
  {
    prompt: "Population of France and Germany from 2000 to 2024",
    parsed: '{"series":"population","places":["FRA","DEU"],"years":[2000,2024],"operation":"none","chart":"line"}',
  },
  {
    prompt: "Top 10 countries by solar electricity share in 2023",
    parsed: '{"series":"solar-share-energy","places":[],"years":[2023,2023],"operation":"rank","chart":"bar"}',
  },
  {
    prompt: "Life expectancy around the world in 2022",
    parsed: '{"series":"life-expectancy","places":[],"years":[2022,2022],"operation":"none","chart":"map"}',
  },
];

const steps = [
  "Repo and GitHub Pages hosting at stats.worldincharts.com",
  "Nightly GitHub Actions job fetching ~200 OWID series to catalog.json + Parquet",
  "Build embeddings.bin in the nightly job; verify 20 test questions hit top 3",
  "Browser query engine with DuckDB-WASM (< 2 s on laptop)",
  "Line, bar, and world-map charts with unit-labelled axes and provenance lines",
  "Rules-based parser (places, years, operations) passing >= 14/20 test questions",
  "Opt-in in-browser WebLLM behind a 'smarter answers' toggle",
  "20-question regression gate in Actions + public launch",
];

const app = document.querySelector<HTMLDivElement>("#app");
if (!app) {
  throw new Error("Missing #app container");
}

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
      <p class="eyebrow">stats.worldincharts.com · Setup placeholder</p>
      <h1>StatsQA</h1>
      <p class="lede">
        Ask a statistics question in plain English and get a chart computed directly from Our World in Data Parquet files in your browser. Every number comes from a dataset — no model ever produces a number.
      </p>
    </section>

    <section class="query-box" aria-label="Planned question flow preview">
      <label class="query-label" for="q-input">Preview question (data catalog arrives in Milestone 2)</label>
      <div class="query-row">
        <input id="q-input" type="text" value="${samples[0].prompt}" readonly />
        <button id="q-cycle" type="button" title="Cycle through example structured queries">Next example</button>
      </div>
      <div class="chips" role="group" aria-label="Example questions">
        ${samples
          .map(
            (s, i) =>
              `<button class="chip${i === 0 ? " selected" : ""}" type="button" data-idx="${i}" title="Preview parsed query JSON for this question">${s.prompt}</button>`,
          )
          .join("")}
      </div>
      <div class="parsed-out">
        <span class="parsed-label">Structured query JSON (fixed DuckDB-WASM SQL template):</span>
        <pre id="q-json">${samples[0].parsed}</pre>
      </div>
    </section>

    <section class="milestones" aria-label="Build steps">
      <h2>Build steps (Plan A — GitHub only)</h2>
      <ol>
        ${steps.map((label, idx) => `<li><span class="step-num">${idx + 1}</span><span>${label}</span></li>`).join("")}
      </ol>
    </section>
  </main>

  <footer class="footer">
    <div class="container footer-inner">
      <span>StatsQA · stats.worldincharts.com</span>
      <span>Static build · GitHub Pages · Our World in Data (CC BY 4.0)</span>
    </div>
  </footer>
`;

let activeIndex = 0;
const inputEl = document.querySelector<HTMLInputElement>("#q-input");
const jsonEl = document.querySelector<HTMLPreElement>("#q-json");
const cycleBtn = document.querySelector<HTMLButtonElement>("#q-cycle");
const chips = Array.from(document.querySelectorAll<HTMLButtonElement>(".chip"));

function selectSample(index: number): void {
  activeIndex = ((index % samples.length) + samples.length) % samples.length;
  const current = samples[activeIndex];
  if (inputEl) {
    inputEl.value = current.prompt;
  }
  if (jsonEl) {
    jsonEl.textContent = current.parsed;
  }
  chips.forEach((chip, i) => {
    chip.classList.toggle("selected", i === activeIndex);
  });
}

cycleBtn?.addEventListener("click", () => selectSample(activeIndex + 1));
chips.forEach((chip, i) => {
  chip.addEventListener("click", () => selectSample(i));
});
