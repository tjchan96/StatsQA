# StatsQA

Static stats Q&A site computing charts directly from Our World in Data Parquet files in the browser.

- **Domain:** `https://weirengames.com/stats/`
- **Hub:** `WorldInCharts`, which builds and publishes this page. To publish a change, push it, then run `gh workflow run pages.yml -R tjchan96/WorldInCharts`
- **Plan:** [Docs/Plan.md](Docs/Plan.md)
- **Decisions:** [Docs/Decisions.md](Docs/Decisions.md)

## Local development

```bash
npm install
npm run dev
npm run build
```
