# Stats Q&A site — Plan A (GitHub only)

Nov 20, 2026 · Living copy: https://claude.ai/artifact/MNjD9evhuvth8dM6nfqwWk

## Goal and scope

A free static website, hosted on GitHub alone, where a person types a stats question and gets a chart with its sources. Every number comes from a dataset; no model ever produces a number.

**In v1**

- About 200 series from Our World in Data, refreshed nightly.
- Questions in English, answered from that catalog only.
- Three chart types: line (over time), bar (across places), world map.
- A source line under every chart: dataset, publisher, license, URL, last updated.
- Works with no model download; the in-browser LLM is an optional upgrade for questions search can't parse.

**Not in v1**

- Open web search, accounts, a server, other languages, other data sources (World Bank and others come after v1).

## Architecture

Everything is static files on GitHub Pages (`stats.worldincharts.com`); all work happens in the reader's browser, and a nightly job keeps the data fresh.

| Part | Runs where | Does |
| --- | --- | --- |
| Nightly data job | GitHub Actions | Fetches OWID series, writes catalog, embeddings and Parquet files, runs the test questions |
| Site | GitHub Pages | Serves the page, catalog and data files |
| Search | Browser (Transformers.js embedding model) | Matches the question to catalog series |
| Parser | Browser (rules; optional WebLLM model) | Fills the query JSON |
| Query engine | Browser (DuckDB-WASM) | Reads the series file and runs a fixed SQL template |
| Charts | Browser (Vega-Lite or Observable Plot) | Draws line, bar or map from the result rows |
| Sources | Browser | Prints the catalog's provenance line under each chart |

## Data

The catalog is a set of static files in the repo, rebuilt each night by a GitHub Actions job from Our World in Data (OWID). OWID publishes most of its data under CC BY 4.0, which allows reuse with attribution. Each series' own license gets checked at import time.

**Files**

- `catalog.json`: one entry per series, with its title, description, unit, coverage (places and years), keywords and provenance fields.
- `embeddings.bin`: one vector per catalog entry, built in the same nightly job with the same embedding model the browser uses.
- `series/<id>.parquet`: the values, as columns place · year · value.

**Provenance fields on every series**

| Field | Example | Shown to the reader |
| --- | --- | --- |
| `publisher` | Our World in Data, from UN WPP | Yes |
| `dataset` | Population | Yes |
| `url` | link to the chart's page on OWID | Yes, as the link |
| `license` | CC BY 4.0 | Yes |
| `retrieved` | 2026-11-20 | Yes |
| `unit` | people | On the axis |
| `sha256` | hash of the fetched file | No, for audits |

**Size budget:** the whole catalog plus the 200 series should stay under about 20 MB. A page loads only the catalog and embeddings up front, then each series file on demand.

## Question flow

A question becomes one small structured query; the numbers come only from the matched series file.

1. **Parse.** Rules (or the optional model) turn the question into `{series, places, years, operation, chart}`, for example `{"series":"population", "places":["FRA","DEU"], "years":[2000,2024], "operation":"none", "chart":"line"}`.
2. **Match.** The question's embedding is compared with the catalog. Below the threshold, the page answers "No dataset for that yet" and lists the three closest series.
3. **Check.** The query is validated against the catalog entry: unknown places, years outside its coverage and operations the unit doesn't allow are dropped and named on the page.
4. **Fetch and compute.** DuckDB-WASM reads the series file and runs a fixed SQL template per operation (none, change, percent change, per person, rank). The model never writes SQL.
5. **Draw.** The chart is drawn from the result rows, titled with the series name and unit.
6. **Cite.** Under the chart: "Showing: <series>", the provenance line from the catalog, and the formula for any computed value.

**Guardrails:** the model's output is only ever the JSON above. Any field outside the catalog is rejected, and the page never prints a number that did not come from a series file.

## Build steps

Each step ends with a check that proves it works. Steps 1–6 make a working site with no LLM; step 7 adds the model.

- [ ] **1. Repo and hosting.** A new public repo on the existing GitHub account, with GitHub Pages turned on (`stats.worldincharts.com`). *Done when* a placeholder page loads at its Pages URL.
- [ ] **2. Nightly data job.** A GitHub Actions workflow fetches the chosen OWID series and writes `catalog.json` and the Parquet files. *Done when* a manual run commits fresh files and every entry has all its provenance fields.
- [ ] **3. Embeddings.** The same job builds `embeddings.bin` from each entry's title, description and keywords. *Done when* the 20 test questions find the right series in their top 3.
- [ ] **4. Query and data in the browser.** The page loads the catalog, finds a series and reads its Parquet file with DuckDB-WASM. *Done when* a test question returns the right rows in under 2 s on a laptop.
- [ ] **5. Charts.** Line, bar and map views drawn from the query result, with a unit-labelled axis and the source line. *Done when* each chart type renders for its test questions, light and dark, at phone width.
- [ ] **6. Parsing without an LLM.** Rules pull places, years and the operation out of the question (a list of country names and aliases, year patterns, words like "change" or "per person"). *Done when* at least 14 of the 20 test questions answer correctly.
- [ ] **7. Optional in-browser LLM.** Behind a "smarter answers" switch, a small model loads only when the person asks and fills the query JSON when the rules can't. *Done when* it lifts the test score above step 6 without ever adding a series outside the catalog.
- [ ] **8. Test questions and launch.** The 20 test questions with their expected series and chart, run as a script in the Actions job. *Done when* the job fails on any wrong answer and the site is linked publicly.

## Risks, checks and later upgrades

The biggest risk is a question answered with the wrong series, which still looks right. That's why every answer names the series it used and the test set gates every data refresh.

**Risks**

| Risk | What it causes | Mitigation |
| --- | --- | --- |
| Closest-match series used for an unrelated question | A believable wrong chart | Similarity threshold; show "Showing: <series>" with two alternatives |
| OWID changes a file's format or URL | The nightly job fails | The job fails loudly and the site keeps the last good files |
| Model download (hundreds of MB) | Slow first use, mobile data | The model is opt-in only; search works without it |
| No WebGPU in the browser | The model can't run | The switch hides itself; rules-based parsing stays |
| Repo size grows with nightly commits | Slow clones, GitHub limits | Commit data to a separate `data` branch that is force-replaced each night |

**Check before building** (from memory, not yet confirmed)

- That OWID's per-chart CSV and metadata endpoints are still the right way to pull data, and their CORS and terms.
- That DuckDB-WASM, Transformers.js and WebLLM have current releases that suit this, and their bundle sizes.
- GitHub Pages and Actions limits for a public repo (site size, bandwidth, job minutes).

**Later upgrades**

- More sources: World Bank, Eurostat, OECD, all keyless.
- A server-side model, once one free account exists (Cloudflare Workers AI or similar).
- Shareable links that encode the query, so a chart can be sent to someone.
