import { formatVal } from "./types";

const COLORS = ["#1e5b8a", "#b85a2b", "#3d7a5a", "#8f4a7a", "#c4882b", "#2f7d8c", "#9c3b3b"];

export interface LineSeriesData {
  label: string;
  points: { year: number; value: number }[];
}

export interface BarItem {
  label: string;
  value: number;
  sublabel?: string;
}

function esc(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

export function renderLineChart(seriesList: LineSeriesData[], unit: string): string {
  const allPts = seriesList.flatMap((s) => s.points);
  if (allPts.length === 0) {
    return `<p class="empty-chart">No data rows matched this selection.</p>`;
  }

  const W = 760;
  const H = 360;
  const padL = 72;
  const padR = 24;
  const padT = 22;
  const padB = 42;
  const innerW = W - padL - padR;
  const innerH = H - padT - padB;

  let minY = Math.min(...allPts.map((p) => p.value));
  let maxY = Math.max(...allPts.map((p) => p.value));
  if (minY > 0 && minY < maxY * 0.25) minY = 0;
  if (minY === maxY) {
    minY -= 1;
    maxY += 1;
  }

  const minX = Math.min(...allPts.map((p) => p.year));
  const maxX = Math.max(...allPts.map((p) => p.year));
  const spanX = Math.max(1, maxX - minX);
  const spanY = Math.max(1e-9, maxY - minY);

  const sx = (yr: number) => padL + ((yr - minX) / spanX) * innerW;
  const sy = (val: number) => padT + innerH - ((val - minY) / spanY) * innerH;

  // Y gridlines (5 ticks) — concise numeric ticks (full unit is shown in the header pill)
  const fmtTick = (v: number) => {
    const base = formatVal(v, unit === "$" || unit === "%" ? unit : "");
    return base;
  };
  const yTicks: string[] = [];
  for (let i = 0; i <= 4; i++) {
    const v = minY + (spanY * i) / 4;
    const y = sy(v);
    yTicks.push(
      `<line x1="${padL}" y1="${y.toFixed(1)}" x2="${W - padR}" y2="${y.toFixed(1)}" class="grid-line" />`,
      `<text x="${padL - 10}" y="${(y + 4).toFixed(1)}" text-anchor="end" class="axis-text">${esc(fmtTick(v))}</text>`,
    );
  }

  // X ticks (up to 6)
  const xTicks: string[] = [];
  const xCount = Math.min(6, Math.max(2, spanX));
  for (let i = 0; i <= xCount; i++) {
    const yr = Math.round(minX + (spanX * i) / xCount);
    const x = sx(yr);
    xTicks.push(
      `<text x="${x.toFixed(1)}" y="${H - 14}" text-anchor="middle" class="axis-text">${yr}</text>`,
    );
  }

  // Lines & end markers
  const paths: string[] = [];
  const legend: string[] = [];
  seriesList.forEach((s, idx) => {
    const color = COLORS[idx % COLORS.length];
    const pts = [...s.points].sort((a, b) => a.year - b.year);
    const d = pts
      .map((p, i) => `${i === 0 ? "M" : "L"}${sx(p.year).toFixed(1)},${sy(p.value).toFixed(1)}`)
      .join(" ");
    paths.push(`<path d="${d}" fill="none" stroke="${color}" stroke-width="2.4" stroke-linejoin="round" stroke-linecap="round" />`);
    const last = pts[pts.length - 1];
    if (last) {
      paths.push(
        `<circle cx="${sx(last.year).toFixed(1)}" cy="${sy(last.value).toFixed(1)}" r="4" fill="${color}"><title>${esc(s.label)} (${last.year}): ${esc(formatVal(last.value, unit))}</title></circle>`,
      );
    }
    legend.push(
      `<span class="leg-item"><span class="leg-dot" style="background:${color}"></span>${esc(s.label)} (${last ? esc(formatVal(last.value, unit)) : "—"})</span>`,
    );
  });

  return `
    <div class="legend">${legend.join("")}</div>
    <svg viewBox="0 0 ${W} ${H}" class="chart-svg" role="img" aria-label="Line chart">
      ${yTicks.join("")}
      ${xTicks.join("")}
      ${paths.join("")}
    </svg>
  `;
}

export function renderBarChart(items: BarItem[], unit: string): string {
  if (items.length === 0) {
    return `<p class="empty-chart">No data rows matched this selection.</p>`;
  }

  const rowH = 30;
  const padL = 165;
  const padR = 96;
  const padT = 12;
  const padB = 16;
  const W = 760;
  const H = padT + padB + items.length * rowH;
  const innerW = W - padL - padR;

  const maxAbs = Math.max(...items.map((d) => Math.abs(d.value)), 1e-9);

  const bars = items.map((d, i) => {
    const y = padT + i * rowH;
    const bw = Math.max(2, (Math.abs(d.value) / maxAbs) * innerW);
    const color = d.value < 0 ? "#b85a2b" : "#1e5b8a";
    const valStr = formatVal(d.value, unit);
    return `
      <g>
        <title>${esc(d.label)}: ${esc(valStr)}</title>
        <text x="${padL - 10}" y="${y + 19}" text-anchor="end" class="bar-label">${esc(d.label.length > 22 ? d.label.slice(0, 21) + "…" : d.label)}</text>
        <rect x="${padL}" y="${y + 5}" width="${bw.toFixed(1)}" height="18" rx="4" fill="${color}" />
        <text x="${(padL + bw + 8).toFixed(1)}" y="${y + 19}" class="bar-val">${esc(valStr)}</text>
      </g>
    `;
  });

  return `
    <svg viewBox="0 0 ${W} ${H}" class="chart-svg" role="img" aria-label="Bar chart">
      ${bars.join("")}
    </svg>
  `;
}
