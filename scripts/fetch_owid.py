#!/usr/bin/env python3
"""Fetch real Our World in Data series and write StatsQA static data files.

Writes:
  - public/data/catalog.json         (series metadata, provenance, keywords, entity map)
  - public/data/series/<slug>.json   (compact [entityIdx, year, value] rows)
"""
from __future__ import annotations

import csv
import datetime
import hashlib
import io
import json
import urllib.error
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
OUT_DIR = ROOT / "public" / "data"
SERIES_DIR = OUT_DIR / "series"

# Curated starter catalog of high-interest OWID grapher slugs + search keywords
SLUGS: list[tuple[str, list[str]]] = [
    ("population", ["population", "people", "inhabitants", "demographics"]),
    ("life-expectancy", ["life expectancy", "lifespan", "longevity", "health", "age"]),
    ("gdp-per-capita-worldbank", ["gdp", "gdp per capita", "income", "economy", "wealth", "rich"]),
    ("co-emissions-per-capita", ["co2", "carbon", "emissions", "per capita", "climate"]),
    ("annual-co2-emissions-per-country", ["co2", "carbon", "total emissions", "climate"]),
    ("share-electricity-renewables", ["renewable", "renewables", "electricity", "clean energy", "power"]),
    ("share-electricity-solar", ["solar", "electricity", "power", "renewable", "photovoltaic"]),
    ("share-electricity-nuclear", ["nuclear", "electricity", "power", "energy"]),
    ("child-mortality", ["child mortality", "infant mortality", "deaths", "children", "health"]),
    ("fertility-rate-with-projections", ["fertility", "births", "children per woman", "demographics"]),
    ("median-age", ["median age", "aging", "young", "old", "demographics"]),
    ("share-of-individuals-using-the-internet", ["internet", "online", "digital", "connectivity"]),
    ("share-of-population-urban", ["urban", "urbanization", "cities", "rural"]),
    ("per-capita-energy-use", ["energy", "energy consumption", "power", "per person"]),
    ("human-development-index", ["hdi", "human development", "development", "wellbeing"]),
    ("military-spending-as-a-share-of-gdp", ["military", "defense", "army", "spending", "gdp"]),
    ("cross-country-literacy-rates", ["literacy", "reading", "education", "literate"]),
    ("meat-supply-per-person", ["meat", "food", "diet", "consumption", "agriculture"]),
    ("homicide-rate-unodc", ["homicide", "murder", "crime", "violence", "safety"]),
    ("share-of-population-in-extreme-poverty", ["poverty", "extreme poverty", "poor", "income"]),
]


def fetch_bytes(url: str, timeout: int = 25) -> bytes:
    req = urllib.request.Request(url, headers={"User-Agent": "WorldInCharts-StatsQA/1.0"})
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return resp.read()


def main() -> None:
    SERIES_DIR.mkdir(parents=True, exist_ok=True)
    today = datetime.date.today().isoformat()

    entities: dict[str, dict] = {}  # code_or_name -> {id, code, name}
    entity_list: list[dict] = []

    def get_entity_id(name: str, code: str) -> int:
        key = code if code else name
        found = entities.get(key)
        if found is not None:
            return found["id"]
        eid = len(entity_list)
        rec = {"id": eid, "code": code, "name": name}
        entities[key] = rec
        entity_list.append(rec)
        return eid

    catalog_series: list[dict] = []

    for slug, keywords in SLUGS:
        meta_url = f"https://ourworldindata.org/grapher/{slug}.metadata.json"
        csv_url = f"https://ourworldindata.org/grapher/{slug}.csv?v=1&csvType=full&useColumnShortNames=true"
        page_url = f"https://ourworldindata.org/grapher/{slug}"
        try:
            meta = json.loads(fetch_bytes(meta_url).decode("utf-8"))
            csv_bytes = fetch_bytes(csv_url)
        except Exception as e:
            print(f"SKIP {slug}: {e}", flush=True)
            continue

        sha256 = hashlib.sha256(csv_bytes).hexdigest()
        chart_meta = meta.get("chart") or {}
        cols = meta.get("columns") or {}

        # Pick first non-Entity/Code/Year value column
        val_col_key = ""
        val_col_meta = {}
        for k, v in cols.items():
            if k not in ("Entity", "Code", "Year", "Day"):
                val_col_key = k
                val_col_meta = v if isinstance(v, dict) else {}
                break

        reader = csv.DictReader(io.StringIO(csv_bytes.decode("utf-8", errors="replace")))
        fieldnames = reader.fieldnames or []
        lower_map = {c.lower(): c for c in fieldnames}
        ent_col = lower_map.get("entity")
        code_col = lower_map.get("code")
        yr_col = lower_map.get("year")
        if not ent_col or not yr_col:
            print(f"SKIP {slug}: missing entity/year in {fieldnames}", flush=True)
            continue
        if not val_col_key or val_col_key not in fieldnames:
            data_cols = [c for c in fieldnames if c.lower() not in ("entity", "code", "year", "day")]
            if not data_cols:
                print(f"SKIP {slug}: no value column in {fieldnames}", flush=True)
                continue
            val_col_key = data_cols[0]

        rows: list[list[float]] = []
        min_year = 9999
        max_year = -9999
        place_ids: set[int] = set()

        for row in reader:
            ent = (row.get(ent_col) or "").strip()
            code = (row.get(code_col) or "").strip() if code_col else ""
            yr_s = (row.get(yr_col) or "").strip()
            val_s = (row.get(val_col_key) or "").strip()
            if not ent or not yr_s or not val_s:
                continue
            # Keep sovereign countries (3-letter ISO codes) plus World
            if len(code) != 3 and ent != "World":
                continue
            try:
                yr = int(yr_s)
                val = float(val_s)
            except ValueError:
                continue
            if yr < 1800:
                continue
            eid = get_entity_id(ent, code if code else "OWID_WRL")
            place_ids.add(eid)
            min_year = min(min_year, yr)
            max_year = max(max_year, yr)
            rows.append([eid, yr, round(val, 4)])

        if not rows:
            print(f"SKIP {slug}: 0 valid rows", flush=True)
            continue

        title = (chart_meta.get("title") or val_col_meta.get("titleShort") or slug).strip()
        subtitle = (chart_meta.get("subtitle") or "").strip()
        unit = (val_col_meta.get("shortUnit") or val_col_meta.get("unit") or "").strip()
        citation = (val_col_meta.get("citationShort") or chart_meta.get("citation") or "Our World in Data").strip()

        out_series = SERIES_DIR / f"{slug}.json"
        with open(out_series, "w", encoding="utf-8") as f:
            json.dump({"slug": slug, "rows": rows}, f, separators=(",", ":"))

        catalog_series.append(
            {
                "id": slug,
                "title": title,
                "subtitle": subtitle,
                "unit": unit,
                "keywords": keywords,
                "minYear": min_year,
                "maxYear": max_year,
                "placeCount": len(place_ids),
                "publisher": citation,
                "dataset": title,
                "url": page_url,
                "license": "CC BY 4.0 (Our World in Data)",
                "retrieved": today,
                "sha256": sha256,
            }
        )
        print(f"OK {slug}: {len(rows)} rows, {min_year}..{max_year}, unit='{unit}'", flush=True)

    catalog_path = OUT_DIR / "catalog.json"
    with open(catalog_path, "w", encoding="utf-8") as f:
        json.dump(
            {
                "retrieved": today,
                "entities": entity_list,
                "series": catalog_series,
            },
            f,
            separators=(",", ":"),
        )
    total_kb = sum(p.stat().st_size for p in SERIES_DIR.glob("*.json")) / 1024
    print(f"\nWrote {len(catalog_series)} series ({total_kb:.1f} KB total) + catalog.json ({catalog_path.stat().st_size/1024:.1f} KB)")


if __name__ == "__main__":
    main()
