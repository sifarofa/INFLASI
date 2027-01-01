import type { BrsYoyMonthlyComparisonSeries } from './rilisInflasiAnalytics';
import { formatIdDecimal, type BrsNaskahDocument } from './brsNaskahGenerator';

export interface BrsWordChartImages {
  gambar1YoyPng?: string;
}

const FONT = '"Calibri", "Segoe UI", Arial, sans-serif';

const BRS_COLORS = {
  y0: '#ed7d31', // Orange (tahun - 2)
  y1: '#70ad47', // Green (tahun - 1)
  y2: '#4472c4', // Blue (tahun berjalan)
};

export function renderBrsGambar1Png(
  doc: BrsNaskahDocument,
  series: BrsYoyMonthlyComparisonSeries
): string | undefined {
  if (!series.hasAnyData) return undefined;

  const [y0, y1, y2] = series.years;
  const w = 900;
  const h = 358;
  const scale = 2;

  const canvas = document.createElement('canvas');
  canvas.width = w * scale;
  canvas.height = h * scale;
  const ctx = canvas.getContext('2d');
  if (!ctx) return undefined;

  ctx.scale(scale, scale);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, w, h);

  const left = 24;
  const right = w - 24;
  const top = 28;
  const bottom = 240;
  const plotW = right - left;
  const plotH = bottom - top;

  const allVals: number[] = [];
  for (const p of series.points) {
    if (p.y0 !== null) allVals.push(p.y0);
    if (p.y1 !== null) allVals.push(p.y1);
    if (p.y2 !== null) allVals.push(p.y2);
  }
  if (allVals.length === 0) return undefined;

  let minVal = Math.min(0, ...allVals);
  let maxVal = Math.max(0.5, ...allVals);
  const range = maxVal - minVal || 1;
  maxVal += range * 0.14;
  if (minVal < 0) minVal -= range * 0.14;
  const span = maxVal - minVal || 1;

  const getY = (val: number) => bottom - ((val - minVal) / span) * plotH;
  const zeroY = getY(0);

  // Subtle horizontal gridlines (official BPS style — no Y-axis text labels)
  ctx.strokeStyle = '#d9d9d9';
  ctx.lineWidth = 0.8;
  const gridSteps = 8;
  for (let i = 0; i <= gridSteps; i++) {
    const gy = top + (plotH * i) / gridSteps;
    ctx.beginPath();
    ctx.moveTo(left, gy);
    ctx.lineTo(right, gy);
    ctx.stroke();
  }

  // Baseline at y = 0
  ctx.strokeStyle = '#9ca3af';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(left, zeroY);
  ctx.lineTo(right, zeroY);
  ctx.stroke();

  const catW = plotW / 12;
  const innerGap = 1.5;
  const barW = Math.min(18, (catW - 14 - innerGap * 2) / 3);
  const groupBarsW = barW * 3 + innerGap * 2;

  series.points.forEach((p, idx) => {
    const cx = left + idx * catW + catW / 2;
    const startX = cx - groupBarsW / 2;
    const items: Array<{ val: number | null; color: string }> = [
      { val: p.y0, color: BRS_COLORS.y0 },
      { val: p.y1, color: BRS_COLORS.y1 },
      { val: p.y2, color: BRS_COLORS.y2 },
    ];

    items.forEach((it, sIdx) => {
      if (it.val === null || !Number.isFinite(it.val)) return;
      const bx = startX + sIdx * (barW + innerGap);
      const valY = getY(it.val);
      const by = it.val >= 0 ? valY : zeroY;
      const bh = Math.max(1.5, Math.abs(zeroY - valY));

      ctx.fillStyle = it.color;
      ctx.fillRect(bx, by, barW, bh);

      // Value label centered directly above/below bar
      ctx.fillStyle = '#1f2937';
      ctx.font = `bold 8.5px ${FONT}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = it.val >= 0 ? 'bottom' : 'top';
      ctx.fillText(
        formatIdDecimal(it.val, 2),
        bx + barW / 2,
        it.val >= 0 ? by - 2.5 : by + bh + 2.5
      );
    });

    // Month label on X axis
    ctx.fillStyle = '#1f2937';
    ctx.font = `10.5px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.fillText(p.label, cx, bottom + 6);
  });

  // Legend centered below X-axis
  const legendItems = [
    { prefix: 'y-on-y', year: String(y0), color: BRS_COLORS.y0 },
    { prefix: 'y-on-y', year: String(y1), color: BRS_COLORS.y1 },
    { prefix: 'y-on-y', year: String(y2), color: BRS_COLORS.y2 },
  ];
  const measureLegItem = (it: { prefix: string; year: string }) => {
    ctx.font = `italic bold 10.5px ${FONT}`;
    const w1 = ctx.measureText(it.prefix).width;
    ctx.font = `bold 10.5px ${FONT}`;
    const w2 = ctx.measureText(` ${it.year}`).width;
    return w1 + w2;
  };
  const totalLegW = legendItems.reduce((sum, it) => sum + 13 + measureLegItem(it) + 24, -24);
  let lx = (w - totalLegW) / 2;
  const ly = bottom + 30;
  legendItems.forEach((it) => {
    ctx.fillStyle = it.color;
    ctx.fillRect(lx, ly - 4, 9, 9);
    ctx.fillStyle = '#1f2937';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.font = `italic bold 10.5px ${FONT}`;
    ctx.fillText(it.prefix, lx + 13, ly + 0.5);
    const pw = ctx.measureText(it.prefix).width;
    ctx.font = `bold 10.5px ${FONT}`;
    ctx.fillText(` ${it.year}`, lx + 13 + pw, ly + 0.5);
    lx += 13 + measureLegItem(it) + 24;
  });

  // Official 2-line bold orange hanging-indent caption matching Page 9 of the BPS PDF (Lato-Bold 12pt ≈ 21px on 900px canvas)
  ctx.fillStyle = '#f48238';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  const capFont = '"Lato", "Calibri", "Segoe UI", Arial, sans-serif';
  const capSize = 21;
  ctx.font = `bold ${capSize}px ${capFont}`;
  ctx.fillText('Gambar 1', left, bottom + 58);

  const captionX = left + 124;
  const line1Runs: Array<{ text: string; italic: boolean }> = [
    { text: 'Tingkat Inflasi ', italic: false },
    { text: 'Year on Year', italic: true },
    { text: ' (', italic: false },
    { text: 'y-on-y', italic: true },
    { text: `) ${doc.regionDisplayName} (Persen),`, italic: false },
  ];
  let cxPos = captionX;
  for (const run of line1Runs) {
    ctx.font = `${run.italic ? 'italic ' : ''}bold ${capSize}px ${capFont}`;
    ctx.fillText(run.text, cxPos, bottom + 58);
    cxPos += ctx.measureText(run.text).width;
  }

  ctx.font = `bold ${capSize}px ${capFont}`;
  ctx.fillText(`Januari ${y0} - ${doc.periodLabel}`, captionX, bottom + 85);

  return canvas.toDataURL('image/png');
}

export function buildBrsWordChartImages(
  doc: BrsNaskahDocument,
  yoySeries: BrsYoyMonthlyComparisonSeries
): BrsWordChartImages {
  return {
    gambar1YoyPng: renderBrsGambar1Png(doc, yoySeries),
  };
}
