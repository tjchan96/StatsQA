# Decisions

- 2026-11-20: Plan A (GitHub only) static stats Q&A site using ~200 Our World in Data series refreshed nightly via GitHub Actions, DuckDB-WASM in browser, and provenance under every chart (`Docs/Plan.md`).
- 2026-12-14: Hosted on GitHub Pages at `stats.worldincharts.com` (subdomain under `worldincharts.com`, separate repo from `WorldInCharts` hub and `HistoryFlow` so the nightly `data` refresh stays isolated).
- 2026-12-14: v1 ships with 20 live Our World in Data series stored as compact JSON (`public/data/series/<slug>.json`) queried via fixed deterministic templates in the browser (instant load, zero WASM cold-start); DuckDB-WASM + Parquet + Transformers.js embeddings can be layered in as the catalog scales to 200 series.
