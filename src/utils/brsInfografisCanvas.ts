import type { RilisInflasiRecord } from '../types/rilisInflasi';
import {
  formatIdAbs,
  formatIdDecimal,
  isAndilHighlightedNeg,
  isAndilHighlightedPos,
  type BrsNaskahDocument,
} from './brsNaskahGenerator';
import type { BrsInfografisAssets } from './brsInfografisAssets';
import { drawGroupCircleIcon } from './brsInfografisIcons';

export type InfografisFormat = 'pdf' | 'portrait' | 'landscape';
export type InfografisMetric = 'YOY' | 'MOM' | 'YTD';

export interface BrsInfografisOptions {
  format: InfografisFormat;
  metric: InfografisMetric;
  showQr: boolean;
  websiteUrl?: string;
}

// Exact palette sampled straight from page 11 (Gambar 2) of the uploaded BPS Kalbar PDF
const C = {
  bgPaper: '#f1f2f4',
  gridLine: '#d2dae6',
  titlePurple: '#662c91',
  footerPurple: '#551f79',
  barMagenta: '#92268f',
  barViolet: '#7f4098',
  tealDark: '#0a6d62',
  tealMid: '#049a8b',
  tealBright: '#2cbcae',
  lineTeal: '#00a396',
  linePurple: '#662c91',
  lineTextBlue: '#174f82',
  ink: '#111827',
  inkSoft: '#1f2937',
  white: '#ffffff',
  mapLavender: '#c8acd2',
} as const;

const FONT_DISPLAY =
  '"Oswald", "Bahnschrift", "Barlow Condensed", "Arial Narrow", "Segoe UI", Arial, sans-serif';
const FONT_BODY = '"Plus Jakarta Sans", "Segoe UI", "Calibri", Arial, sans-serif';

const MONTH_SHORT_ID = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'Mei',
  'Jun',
  'Jul',
  'Ags',
  'Sep',
  'Okt',
  'Nov',
  'Des',
];

const MONTH_FULL_ID = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
];

const PDF_GROUP_LABELS: Record<string, string[]> = {
  '01': ['Makanan,', 'Minuman &', 'Tembakau'],
  '02': ['Pakaian &', 'Alas Kaki'],
  '03': ['Perumahan,', 'Air, Listrik &', 'Bahan', 'Bakar Rumah', 'Tangga'],
  '04': ['Perlengkapan,', 'Peralatan &', 'Pemeliharaan', 'Rutin', 'Rumah Tangga'],
  '05': ['Kesehatan'],
  '06': ['Transportasi'],
  '07': ['Informasi,', 'Komunikasi &', 'Jasa Keuangan'],
  '08': ['Rekreasi,', 'Olahraga', '& Budaya'],
  '09': ['Pendidikan'],
  '10': ['Penyediaan', 'Makanan &', 'Minuman/', 'Restoran'],
  '11': ['Perawatan', 'Pribadi &', 'Jasa Lainnya'],
};

// Exact normalized coordinates matching all 13 regency dots on ref_section3.png
const KALBAR_DECOR_DOTS: Array<[number, number]> = [
  [0.037, 0.380], // Kota Singkawang
  [0.056, 0.488], // Kota Pontianak
  [0.137, 0.589], // Kab. Kayong Utara
  [0.209, 0.673], // Kab. Ketapang
  [0.270, 0.482], // Kubu Raya / Landak
  [0.425, 0.784], // Melawi / Sintang west
  [0.541, 0.703], // Kab. Sintang
  [0.597, 0.845], // Melawi south
  [0.673, 0.617], // Kapuas Hulu
  [0.751, 0.739], // Kapuas Hulu south
  [0.794, 0.615], // Kapuas Hulu central
  [0.813, 0.432], // Kapuas Hulu east
  [0.848, 0.188], // Kapuas Hulu north-east
];

// Normalized city coordinates inside kalbar_map.png for the 5 IHK cities
const KALBAR_IHK_COORDS: Record<string, [number, number]> = {
  '6172': [0.037, 0.380], // Kota Singkawang
  '6171': [0.056, 0.488], // Kota Pontianak
  '6111': [0.137, 0.589], // Kab. Kayong Utara
  '6106': [0.209, 0.673], // Kab. Ketapang
  '6107': [0.541, 0.703], // Kab. Sintang
};

// Matches the exact bar color rhythm of the PDF (edges magenta #92268f, middle violet #7f4098)
function getPdfBarColor(kode: string): string {
  if (['01', '02', '03', '10', '11'].includes(kode)) return C.barMagenta;
  return C.barViolet;
}

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const rad = Math.min(r, Math.abs(w) / 2, Math.abs(h) / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
}

function drawGraphPaperBg(ctx: CanvasRenderingContext2D, W: number, H: number, cell: number) {
  ctx.fillStyle = C.bgPaper;
  ctx.fillRect(0, 0, W, H);
  ctx.save();
  ctx.strokeStyle = C.gridLine;
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let x = cell; x < W; x += cell) {
    const px = Math.round(x) + 0.5;
    ctx.moveTo(px, 0);
    ctx.lineTo(px, H);
  }
  for (let y = cell; y < H; y += cell) {
    const py = Math.round(y) + 0.5;
    ctx.moveTo(0, py);
    ctx.lineTo(W, py);
  }
  ctx.stroke();
  ctx.restore();
}

interface LinePoint {
  label: string;
  tahun: number;
  bulan: number;
  value: number;
}

function getRollingUmumSeries(
  records: RilisInflasiRecord[],
  tahun: number,
  bulan: number,
  activeRegion: string,
  metric: InfografisMetric
): { points: LinePoint[]; rangeLabel: string } {
  const field: 'infYoy' | 'infMom' | 'infYtd' =
    metric === 'MOM' ? 'infMom' : metric === 'YTD' ? 'infYtd' : 'infYoy';

  // Map all Umum (flag 0) records for activeRegion by YYYY-MM
  const byKey = new Map<string, RilisInflasiRecord>();
  for (const r of records) {
    if (r.kodeKota === activeRegion && r.flag === 0) {
      byKey.set(`${r.tahun}-${String(r.bulan).padStart(2, '0')}`, r);
    }
  }

  // Exact PDF behavior: start at Des (tahun-1), then Jan..bulan (tahun) — 12 months when bulan = 11
  const rawTargets: Array<{ y: number; b: number }> = [];
  if (bulan === 1) {
    // Rolling 12 months ending at Jan tahun
    for (let offset = 11; offset >= 0; offset--) {
      const total = tahun * 12 + (bulan - 1) - offset;
      rawTargets.push({ y: Math.floor(total / 12), b: (total % 12) + 1 });
    }
  } else {
    rawTargets.push({ y: tahun - 1, b: 12 });
    for (let b = 1; b <= bulan; b++) {
      rawTargets.push({ y: tahun, b });
    }
  }

  const points: LinePoint[] = [];
  rawTargets.forEach(({ y, b }) => {
    const rec = byKey.get(`${y}-${String(b).padStart(2, '0')}`);
    if (!rec) return;
    const isJan = b === 1;
    const isLast = y === tahun && b === bulan;
    const shortYr = String(y).slice(-2);
    const label = isJan || isLast ? `${MONTH_SHORT_ID[b - 1]}'${shortYr}` : MONTH_SHORT_ID[b - 1];
    points.push({ label, tahun: y, bulan: b, value: rec[field] });
  });

  // Fallback: if Des prev year missing, use last 12 available Umum periods up to (tahun, bulan)
  if (points.length < 3) {
    const allPrev = Array.from(byKey.values())
      .filter((r) => r.tahun < tahun || (r.tahun === tahun && r.bulan <= bulan))
      .sort((a, b) => a.tahun * 12 + a.bulan - (b.tahun * 12 + b.bulan))
      .slice(-12);
    points.length = 0;
    allPrev.forEach((rec, idx) => {
      const shortYr = String(rec.tahun).slice(-2);
      const label =
        rec.bulan === 1 || idx === allPrev.length - 1
          ? `${MONTH_SHORT_ID[rec.bulan - 1]}'${shortYr}`
          : MONTH_SHORT_ID[rec.bulan - 1];
      points.push({ label, tahun: rec.tahun, bulan: rec.bulan, value: rec[field] });
    });
  }

  const rangeLabel =
    points.length >= 2
      ? `${MONTH_FULL_ID[points[0].bulan - 1]} ${points[0].tahun}–${
          MONTH_FULL_ID[points[points.length - 1].bulan - 1]
        } ${points[points.length - 1].tahun}`
      : `${MONTH_FULL_ID[bulan - 1]} ${tahun}`;

  return { points, rangeLabel };
}

function getMetricMeta(metric: InfografisMetric) {
  if (metric === 'MOM') {
    return {
      titleLabel: 'Month-to-Month (M-to-M)',
      shortItalic: 'm-to-m',
      fullItalic: 'month-to-month (m-to-m)',
      andilKey: 'andilMom' as const,
      infKey: 'infMom' as const,
    };
  }
  if (metric === 'YTD') {
    return {
      titleLabel: 'Year-to-Date (Y-to-D)',
      shortItalic: 'y-to-d',
      fullItalic: 'year-to-date (y-to-d)',
      andilKey: 'andilYtd' as const,
      infKey: 'infYtd' as const,
    };
  }
  return {
    titleLabel: 'Year-on-Year (Y-on-Y)',
    shortItalic: 'y-on-y',
    fullItalic: 'year-on-year (y-on-y)',
    andilKey: 'andilYoy' as const,
    infKey: 'infYoy' as const,
  };
}

function getRegionShortLabel(namaTabel: string): { line1: string; line2: string } {
  const clean = namaTabel.trim();
  if (clean.toLowerCase().startsWith('kab. ')) {
    return { line1: 'Kabupaten', line2: clean.slice(5) };
  }
  if (clean.toLowerCase().startsWith('kabupaten ')) {
    return { line1: 'Kabupaten', line2: clean.slice(10) };
  }
  if (clean.toLowerCase().startsWith('kota ')) {
    return { line1: 'Kota', line2: clean.slice(5) };
  }
  const parts = clean.split(' ');
  if (parts.length >= 2) {
    return { line1: parts[0], line2: parts.slice(1).join(' ') };
  }
  return { line1: clean, line2: '' };
}

function drawFittedText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  font: string,
  color: string,
  align: CanvasTextAlign = 'left',
  baseline: CanvasTextBaseline = 'alphabetic'
) {
  ctx.save();
  ctx.font = font;
  ctx.fillStyle = color;
  ctx.textAlign = align;
  ctx.textBaseline = baseline;
  const tw = ctx.measureText(text).width;
  if (tw > maxWidth && maxWidth > 10) {
    ctx.translate(x, y);
    ctx.scale(maxWidth / tw, 1);
    ctx.fillText(text, 0, 0);
  } else {
    ctx.fillText(text, x, y);
  }
  ctx.restore();
}

interface RichWord {
  text: string;
  bold?: boolean;
  italic?: boolean;
}

function drawWrappedRichParagraph(
  ctx: CanvasRenderingContext2D,
  segments: RichWord[],
  x: number,
  y: number,
  maxW: number,
  lineH: number,
  fontSize: number,
  color: string
) {
  // Flatten into word tokens keeping style
  const tokens: Array<{ text: string; bold?: boolean; italic?: boolean; isSpace?: boolean }> = [];
  for (const seg of segments) {
    const parts = seg.text.split(/(\s+)/);
    for (const part of parts) {
      if (!part) continue;
      tokens.push({
        text: part,
        bold: seg.bold,
        italic: seg.italic,
        isSpace: /^\s+$/.test(part),
      });
    }
  }

  const measure = (tok: { text: string; bold?: boolean; italic?: boolean }) => {
    ctx.font = `${tok.italic ? 'italic ' : ''}${tok.bold ? '700 ' : '400 '}${fontSize}px ${FONT_BODY}`;
    return ctx.measureText(tok.text).width;
  };

  const lines: Array<typeof tokens> = [];
  let cur: typeof tokens = [];
  let curW = 0;

  for (const tok of tokens) {
    if (tok.isSpace && cur.length === 0) continue;
    const w = measure(tok);
    if (curW + w > maxW && cur.length > 0 && !tok.isSpace) {
      // Trim trailing space
      while (cur.length > 0 && cur[cur.length - 1].isSpace) cur.pop();
      lines.push(cur);
      cur = [tok];
      curW = w;
    } else {
      cur.push(tok);
      curW += w;
    }
  }
  if (cur.length > 0) {
    while (cur.length > 0 && cur[cur.length - 1].isSpace) cur.pop();
    lines.push(cur);
  }

  ctx.fillStyle = color;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  lines.forEach((line, li) => {
    let lx = x;
    const ly = y + li * lineH;
    for (const tok of line) {
      ctx.font = `${tok.italic ? 'italic ' : ''}${tok.bold ? '700 ' : '400 '}${fontSize}px ${FONT_BODY}`;
      ctx.fillText(tok.text, lx, ly);
      lx += ctx.measureText(tok.text).width;
    }
  });
}

function drawKpiPill(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  bg: string,
  topLabel: string,
  statusWord: string,
  pctNumber: string
) {
  ctx.save();
  ctx.fillStyle = bg;
  roundRect(ctx, x, y, w, h, Math.min(20, h * 0.19));
  ctx.fill();

  const padX = Math.max(16, w * 0.06);
  ctx.fillStyle = C.white;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.font = `500 ${Math.round(h * 0.19)}px ${FONT_BODY}`;
  ctx.fillText(topLabel, x + padX, y + h * 0.15);

  // Bottom row: "INFLASI" / "DEFLASI" + big value + smaller "%"
  const valBaseline = y + h * 0.82;
  const wordSize = Math.round(h * 0.36);
  ctx.font = `600 ${wordSize}px ${FONT_BODY}`;
  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'left';
  ctx.fillText(statusWord, x + padX, valBaseline);

  const pctFontSize = Math.round(h * 0.30);
  const numFontSize = Math.round(h * 0.48);
  ctx.font = `500 ${pctFontSize}px ${FONT_BODY}`;
  const pctW = ctx.measureText('%').width;
  ctx.font = `600 ${numFontSize}px ${FONT_BODY}`;
  const numW = ctx.measureText(pctNumber).width;

  const rightX = x + w - padX;
  ctx.textAlign = 'right';
  ctx.font = `500 ${pctFontSize}px ${FONT_BODY}`;
  ctx.fillText('%', rightX, valBaseline - h * 0.01);
  ctx.font = `600 ${numFontSize}px ${FONT_BODY}`;
  ctx.fillText(pctNumber, rightX - pctW - 1, valBaseline);

  // Avoid overlap if narrow
  if (x + padX + ctx.measureText(statusWord).width + numW + pctW > rightX + 20) {
    // Already handled by sized ratios; keep safe fallback
  }
  ctx.restore();
}

function draw11GroupBarSection(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  doc: BrsNaskahDocument,
  metric: InfografisMetric,
  compact: boolean
) {
  const meta = getMetricMeta(metric);
  // Centered teal heading matching exact PDF
  ctx.fillStyle = C.tealDark;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  ctx.font = `600 ${compact ? 17 : 23}px ${FONT_BODY}`;
  ctx.fillText(
    `Andil Inflasi ${meta.titleLabel} menurut Kelompok Pengeluaran`,
    x + w / 2,
    y
  );

  // Ensure exact 11 groups ordered 01..11
  const codes = ['01', '02', '03', '04', '05', '06', '07', '08', '09', '10', '11'];
  const mapByKode = new Map(doc.tabel1.rows.map((r) => [r.kelompokKode, r]));
  const items = codes.map((kode) => {
    const row = mapByKode.get(kode);
    const val = row ? row[meta.andilKey] : 0;
    return { kode, val };
  });

  const maxPos = Math.max(0.1, ...items.map((it) => Math.max(0, it.val)));
  const minNeg = Math.min(0, ...items.map((it) => Math.min(0, it.val)));
  const hasNeg = minNeg < -0.004;

  const headingGap = compact ? 30 : 42;
  const labelSpace = compact ? 72 : 112;
  const iconSpace = compact ? 44 : 68;
  const plotTop = y + headingGap + (compact ? 22 : 30);
  const plotBottom = y + h - labelSpace - iconSpace;
  const plotH = Math.max(60, plotBottom - plotTop);

  const range = maxPos - minNeg || 1;
  const zeroY = hasNeg ? plotTop + (maxPos / range) * plotH : plotBottom;

  const colW = w / 11;
  const barW = colW * 0.72;

  items.forEach((it, idx) => {
    const cx = x + idx * colW + colW / 2;
    const bx = cx - barW / 2;
    const barColor = getPdfBarColor(it.kode);
    const isNeg = it.val < -0.0001;
    const barH = Math.max(it.val === 0 ? 1 : 4, (Math.abs(it.val) / range) * plotH);

    ctx.fillStyle = isNeg ? C.tealMid : barColor;
    if (isNeg) {
      ctx.fillRect(bx, zeroY, barW, barH);
    } else {
      ctx.fillRect(bx, zeroY - barH, barW, barH);
    }

    // Value label
    const valStr = `${formatIdDecimal(it.val, 2)}%`;
    ctx.fillStyle = isNeg ? C.tealDark : C.titlePurple;
    ctx.font = `500 ${compact ? 11.5 : 18}px ${FONT_BODY}`;
    ctx.textAlign = 'center';
    if (isNeg) {
      ctx.textBaseline = 'top';
      ctx.fillText(valStr, cx, Math.min(plotBottom - 2, zeroY + barH + 5));
    } else {
      ctx.textBaseline = 'bottom';
      ctx.fillText(valStr, cx, zeroY - barH - (compact ? 5 : 8));
    }

    // Circular icon badge below plotBottom
    const iconR = compact ? 17 : 26;
    const iconY = plotBottom + (compact ? 28 : 42);
    drawGroupCircleIcon(ctx, it.kode, cx, iconY, iconR, C.titlePurple, C.titlePurple);

    // Multi-line centered purple label
    const lines = PDF_GROUP_LABELS[it.kode] ?? [it.kode];
    ctx.fillStyle = C.titlePurple;
    ctx.font = `500 ${compact ? 8.8 : 13.5}px ${FONT_BODY}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    const lStartY = iconY + iconR + (compact ? 6 : 9);
    const lStep = compact ? 11 : 17;
    lines.forEach((ln, li) => {
      ctx.fillText(ln, cx, lStartY + li * lStep);
    });
  });

  // Crisp dark horizontal baseline matching ref_icons.png
  ctx.strokeStyle = C.ink;
  ctx.lineWidth = compact ? 2.5 : 3.5;
  ctx.beginPath();
  ctx.moveTo(x + 2, zeroY);
  ctx.lineTo(x + w - 2, zeroY);
  ctx.stroke();
}

function drawRollingLineSection(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  doc: BrsNaskahDocument,
  records: RilisInflasiRecord[],
  metric: InfografisMetric,
  assets: BrsInfografisAssets,
  compact: boolean
) {
  const meta = getMetricMeta(metric);
  const { points, rangeLabel } = getRollingUmumSeries(
    records,
    doc.tahun,
    doc.bulan,
    doc.activeRegion,
    metric
  );

  // Heading
  ctx.fillStyle = C.tealDark;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  ctx.font = `600 ${compact ? 16 : 22}px ${FONT_BODY}`;
  drawFittedText(
    ctx,
    `Tingkat Inflasi ${meta.titleLabel} ${doc.regionDisplayName} (2022=100), ${rangeLabel}`,
    x + w / 2,
    y,
    w,
    `600 ${compact ? 16 : 22}px ${FONT_BODY}`,
    C.tealDark,
    'center',
    'top'
  );

  // "%" top-left marker
  ctx.fillStyle = C.lineTextBlue;
  ctx.font = `600 ${compact ? 14 : 18}px ${FONT_BODY}`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillText('%', x + 14, y + (compact ? 26 : 34));

  const dashY = y + h - 4;
  const monthY = dashY - (compact ? 18 : 26);
  const plotTop = y + (compact ? 58 : 78);
  const plotBottom = monthY - (compact ? 20 : 28);
  const plotH = Math.max(40, plotBottom - plotTop);
  const padX = compact ? 30 : 48;
  const plotLeft = x + padX;
  const plotRight = x + w - padX;
  const plotW = plotRight - plotLeft;

  if (points.length === 0) {
    ctx.fillStyle = C.lineTextBlue;
    ctx.font = `italic 500 14px ${FONT_BODY}`;
    ctx.textAlign = 'center';
    ctx.fillText('Data seri bulanan belum tersedia', x + w / 2, plotTop + plotH / 2);
  } else {
    const vals = points.map((p) => p.value);
    const minV = Math.min(...vals);
    const maxV = Math.max(...vals);
    const span = Math.max(0.5, maxV - minV);
    const paddedMin = minV - span * 0.22;
    const paddedMax = maxV + span * 0.25;
    const totalSpan = paddedMax - paddedMin || 1;

    const coords = points.map((pt, idx) => ({
      ...pt,
      px:
        points.length === 1
          ? plotLeft + plotW / 2
          : plotLeft + (idx / (points.length - 1)) * plotW,
      py: plotBottom - ((pt.value - paddedMin) / totalSpan) * plotH,
    }));

    // Draw alternating thick rounded teal/purple line segments matching ref_line.png
    ctx.save();
    ctx.lineWidth = compact ? 7.5 : 11;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (let i = 0; i < coords.length - 1; i++) {
      ctx.strokeStyle = i % 2 === 0 ? C.lineTeal : C.linePurple;
      ctx.beginPath();
      ctx.moveTo(coords[i].px, coords[i].py);
      ctx.lineTo(coords[i + 1].px, coords[i + 1].py);
      ctx.stroke();
    }
    ctx.restore();

    // Draw cute Rp delivery truck hovering above the last descending/ending segment
    if (assets.rpTruck && coords.length >= 2) {
      const pLast = coords[coords.length - 1];
      const pPrev = coords[coords.length - 2];
      const truckW = compact ? 48 : 74;
      const truckH = (truckW / assets.rpTruck.width) * assets.rpTruck.height;
      const midX = (pPrev.px + pLast.px) / 2 - truckW * 0.45;
      const midY = Math.min(pPrev.py, pLast.py) - truckH - (compact ? 14 : 20);
      ctx.drawImage(assets.rpTruck, midX, Math.max(y + 24, midY), truckW, truckH);
    }

    // Value labels above each point + month labels above dashed line
    coords.forEach((pt) => {
      ctx.fillStyle = C.lineTextBlue;
      ctx.font = `500 ${compact ? 12 : 18}px ${FONT_BODY}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'bottom';
      ctx.fillText(formatIdDecimal(pt.value, 2), pt.px, pt.py - (compact ? 10 : 16));

      ctx.fillStyle = C.tealDark;
      ctx.font = `500 ${compact ? 11 : 16}px ${FONT_BODY}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      ctx.fillText(pt.label, pt.px, monthY);
    });
  }

  // Thick black horizontal dashed divider line matching exact PDF look
  ctx.save();
  ctx.strokeStyle = C.ink;
  ctx.lineWidth = compact ? 2.5 : 3.5;
  ctx.setLineDash(compact ? [10, 7] : [16, 11]);
  ctx.beginPath();
  ctx.moveTo(x - 10, dashY);
  ctx.lineTo(x + w + 10, dashY);
  ctx.stroke();
  ctx.restore();
}

function drawSpeechBubbleCallout(
  ctx: CanvasRenderingContext2D,
  bx: number,
  by: number,
  bw: number,
  bh: number,
  line1: string,
  line2: string,
  valueText: string,
  pointerSide: 'bottom' | 'right'
) {
  // Total height bh includes the bottom triangular pointer tip (tipH)
  const tipH = pointerSide === 'bottom' ? Math.max(9, Math.round(bh * 0.13)) : 0;
  const rectH = bh - tipH;
  const tipW = tipH;

  ctx.save();
  ctx.fillStyle = C.tealDark;
  roundRect(ctx, bx, by, bw, rectH, Math.min(18, rectH * 0.22));
  ctx.fill();

  // Pointer triangle
  ctx.beginPath();
  if (pointerSide === 'bottom') {
    const px = bx + bw / 2;
    ctx.moveTo(px - tipW, by + rectH - 1);
    ctx.lineTo(px + tipW, by + rectH - 1);
    ctx.lineTo(px, by + bh);
  } else {
    const py = by + rectH / 2;
    ctx.moveTo(bx + bw - 1, py - 10);
    ctx.lineTo(bx + bw - 1, py + 10);
    ctx.lineTo(bx + bw + 12, py);
  }
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = C.white;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  const labelSize = Math.round(rectH * 0.185);
  ctx.font = `500 ${labelSize}px ${FONT_BODY}`;
  if (line2) {
    ctx.fillText(line1, bx + bw / 2, by + rectH * 0.10);
    ctx.fillText(line2, bx + bw / 2, by + rectH * 0.30);
  } else {
    ctx.fillText(line1, bx + bw / 2, by + rectH * 0.20);
  }

  ctx.font = `600 ${Math.round(rectH * 0.34)}px ${FONT_BODY}`;
  ctx.textBaseline = 'bottom';
  ctx.fillText(valueText, bx + bw / 2, by + rectH * 0.90);
  ctx.restore();
}

function drawRegionalMapSection(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  doc: BrsNaskahDocument,
  records: RilisInflasiRecord[],
  metric: InfografisMetric,
  assets: BrsInfografisAssets,
  compact: boolean
) {
  const meta = getMetricMeta(metric);
  const umum = doc.tabel1.umum!;
  const valUmum = umum[meta.infKey];
  const hasRegional = doc.bagian3 && doc.bagian3.rows.length >= 2;

  if (!hasRegional) {
    // Graceful single-Kab/Kota fallback: show highlighted drivers (exact unrounded >= 0,0100 / <= -0,0100)
    ctx.fillStyle = C.tealDark;
    ctx.font = `600 ${compact ? 16 : 21}px ${FONT_BODY}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.fillText(
      `Komoditas Penyumbang Utama (${meta.titleLabel})`,
      x + w / 2,
      y
    );

    const field = meta.andilKey;
    const flag3 = records.filter(
      (r) =>
        r.tahun === doc.tahun &&
        r.bulan === doc.bulan &&
        r.kodeKota === doc.activeRegion &&
        r.flag === 3
    );
    const pos = flag3
      .filter((r) => isAndilHighlightedPos(r[field]))
      .sort((a, b) => b[field] - a[field])
      .slice(0, 5);
    const neg = flag3
      .filter((r) => isAndilHighlightedNeg(r[field]))
      .sort((a, b) => a[field] - b[field])
      .slice(0, 5);

    const colGap = 24;
    const colW = (w - colGap) / 2;
    const topY = y + 36;
    const drawList = (
      cx: number,
      title: string,
      color: string,
      list: RilisInflasiRecord[]
    ) => {
      ctx.fillStyle = color;
      roundRect(ctx, cx, topY, colW, 30, 8);
      ctx.fill();
      ctx.fillStyle = C.white;
      ctx.font = `700 ${compact ? 12 : 14}px ${FONT_BODY}`;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(title, cx + 12, topY + 15);
      list.forEach((it, idx) => {
        const ry = topY + 46 + idx * (compact ? 24 : 30);
        ctx.fillStyle = C.inkSoft;
        ctx.font = `500 ${compact ? 12 : 14.5}px ${FONT_BODY}`;
        ctx.textAlign = 'left';
        ctx.fillText(it.namaKomoditas.slice(0, 26), cx + 6, ry);
        ctx.fillStyle = color;
        ctx.font = `700 ${compact ? 12 : 14.5}px ${FONT_BODY}`;
        ctx.textAlign = 'right';
        ctx.fillText(`${formatIdDecimal(it[field], 2)}%`, cx + colW - 6, ry);
      });
    };
    drawList(x, 'Penyumbang Inflasi (≥ 0,0100)', C.barMagenta, pos);
    drawList(x + colW + colGap, 'Penyumbang Deflasi (≤ -0,0100)', C.tealDark, neg);
    return;
  }

  // Centered heading matching exact PDF
  ctx.fillStyle = C.tealDark;
  ctx.font = `600 ${compact ? 15.5 : 22}px ${FONT_BODY}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  ctx.fillText(`Inflasi ${meta.titleLabel}`, x + w / 2, y);
  ctx.fillText(`Tertinggi dan Terendah di ${doc.regionDisplayName}`, x + w / 2, y + (compact ? 20 : 28));

  const ranked = [...doc.bagian3!.rows].sort((a, b) => b[meta.infKey] - a[meta.infKey]);
  const highest = ranked[0];
  const lowest = ranked[ranked.length - 1];

  const stateUmum = valUmum >= 0 ? 'inflasi' : 'deflasi';
  const stateHigh = highest[meta.infKey] >= 0 ? 'Inflasi' : 'Deflasi';

  // Exact proportions matching ref_section3.png (2005x840)
  // Full canvas width ref for PDF proportions
  const isWide = w > h * 1.6;
  const textX = x + (compact ? 0 : 12);
  const textY = y + (compact ? 56 : 82);
  const textW = isWide ? w * 0.265 : w * 0.33;

  drawWrappedRichParagraph(
    ctx,
    [
      { text: `Pada ${doc.periodLabel} ${doc.regionDisplayName} mengalami ${stateUmum} ` },
      { text: meta.fullItalic, italic: true },
      { text: ' sebesar ' },
      { text: `${formatIdAbs(valUmum, 2)}`, bold: true },
      { text: ' persen dengan Indeks Harga Konsumen (IHK) sebesar ' },
      { text: `${formatIdDecimal(umum.ihkCurr, 2)}`, bold: true },
      { text: `. ${stateHigh} ` },
      { text: meta.shortItalic, italic: true },
      { text: ` tertinggi terjadi di ${highest.namaTabel.replace(/^Kab\.\s*/i, 'Kabupaten ')} sebesar ` },
      { text: `${formatIdAbs(highest[meta.infKey], 2)}`, bold: true },
      { text: ' persen dengan IHK sebesar ' },
      { text: `${formatIdDecimal(highest.ihk, 2)}`, bold: true },
      { text: ` dan terendah terjadi di ${lowest.namaTabel.replace(/^Kab\.\s*/i, 'Kabupaten ')} sebesar ` },
      { text: `${formatIdAbs(lowest[meta.infKey], 2)}`, bold: true },
      { text: ' persen dengan IHK sebesar ' },
      { text: `${formatIdDecimal(lowest.ihk, 2)}`, bold: true },
    ],
    textX,
    textY,
    textW,
    compact ? 16 : 22.5,
    compact ? 11 : 15.5,
    C.inkSoft
  );

  // Kalbar Map exact placement matching PDF (x=0.427..0.711, y=0.162..0.764 of Section 3)
  const mapTargetW = isWide ? w * 0.31 : w * 0.42;
  const mapTargetH = isWide ? h * 0.62 : h * 0.64;
  let mapW = mapTargetW;
  let mapH = mapTargetH;
  if (assets.kalbarMap) {
    const aspect = assets.kalbarMap.width / assets.kalbarMap.height;
    if (mapW / mapH > aspect) {
      mapW = mapH * aspect;
    } else {
      mapH = mapW / aspect;
    }
  }
  const mapX = isWide ? x + w * 0.42 : x + w - mapW;
  const mapY = y + (compact ? 64 : 80);

  if (assets.kalbarMap) {
    ctx.drawImage(assets.kalbarMap, mapX, mapY, mapW, mapH);
  }

  // Draw all 13 regency dots in exact #0a6d62
  KALBAR_DECOR_DOTS.forEach(([nx, ny]) => {
    ctx.fillStyle = C.tealDark;
    ctx.beginPath();
    ctx.arc(mapX + nx * mapW, mapY + ny * mapH, compact ? 3.5 : 5, 0, Math.PI * 2);
    ctx.fill();
  });

  // Two teal speech-bubble callout boxes aligned flush at their bottom tips
  const lowCoord = KALBAR_IHK_COORDS[lowest.kodeKota] ?? [0.056, 0.488];
  const highCoord = KALBAR_IHK_COORDS[highest.kodeKota] ?? [0.209, 0.673];
  const lDotX = mapX + lowCoord[0] * mapW;
  const lDotY = mapY + lowCoord[1] * mapH;
  const hDotX = mapX + highCoord[0] * mapW;
  const hDotY = mapY + highCoord[1] * mapH;

  const boxW = isWide ? Math.round(w * 0.114) : 108;
  const lowBoxH = isWide ? Math.round(h * 0.195) : 74;
  const highBoxH = isWide ? Math.round(h * 0.218) : 82;
  const tipLineY = mapY + (isWide ? Math.round(h * 0.192) : 64);

  // Right/High box center aligned straight over highest city dot (pure vertical line like PDF!)
  const lowBx = Math.max(textX + textW + (compact ? 10 : 18), mapX - boxW - (compact ? 10 : 14));
  const lowBy = tipLineY - lowBoxH;

  const idealHighBx = hDotX - boxW / 2;
  const highBx = Math.max(
    lowBx + boxW + (compact ? 10 : 16),
    Math.min(mapX + mapW - boxW, idealHighBx)
  );
  const highBy = tipLineY - highBoxH;

  // Connector lines (drawn cleanly BEFORE speech bubbles so tips join seamlessly)
  ctx.save();
  ctx.strokeStyle = C.tealDark;
  ctx.lineWidth = compact ? 2.5 : 3.2;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  // Low callout connector: straight down from tip, then straight right to lowest city dot
  const lTipX = lowBx + boxW / 2;
  ctx.beginPath();
  ctx.moveTo(lTipX, tipLineY - 2);
  ctx.lineTo(lTipX, lDotY);
  ctx.lineTo(lDotX, lDotY);
  ctx.stroke();

  // High callout connector: pure vertical line when aligned over dot, clean 90° elbow otherwise
  const hTipX = highBx + boxW / 2;
  ctx.beginPath();
  ctx.moveTo(hTipX, tipLineY - 2);
  if (Math.abs(hTipX - hDotX) < 3) {
    ctx.lineTo(hDotX, hDotY);
  } else {
    const elbowY = Math.min(hDotY, tipLineY + (compact ? 12 : 20));
    ctx.lineTo(hTipX, elbowY);
    ctx.lineTo(hDotX, elbowY);
    ctx.lineTo(hDotX, hDotY);
  }
  ctx.stroke();
  ctx.restore();

  // Slightly larger highlight dots for lowest & highest cities
  const drawPin = (px: number, py: number) => {
    ctx.fillStyle = C.tealDark;
    ctx.beginPath();
    ctx.arc(px, py, compact ? 5 : 7, 0, Math.PI * 2);
    ctx.fill();
  };
  drawPin(lDotX, lDotY);
  drawPin(hDotX, hDotY);

  const lowLbl = getRegionShortLabel(lowest.namaTabel);
  const highLbl = getRegionShortLabel(highest.namaTabel);

  drawSpeechBubbleCallout(
    ctx,
    lowBx,
    lowBy,
    boxW,
    lowBoxH,
    lowLbl.line1,
    lowLbl.line2,
    `${formatIdDecimal(lowest[meta.infKey], 2)}%`,
    'bottom'
  );

  drawSpeechBubbleCallout(
    ctx,
    highBx,
    highBy,
    boxW,
    highBoxH,
    highLbl.line1,
    highLbl.line2,
    `${formatIdDecimal(highest[meta.infKey], 2)}%`,
    'bottom'
  );
}

function drawFooterWithSkylineAndMoney(
  ctx: CanvasRenderingContext2D,
  W: number,
  H: number,
  footerH: number,
  doc: BrsNaskahDocument,
  assets: BrsInfografisAssets,
  websiteUrl: string,
  compact: boolean
) {
  const fy = H - footerH;

  // Purple city skyline flush on top of footer right
  if (assets.skyline) {
    const skW = W * 0.58;
    const skH = (skW / assets.skyline.width) * assets.skyline.height;
    ctx.drawImage(assets.skyline, W - skW, fy - skH + 2, skW, skH);
  }

  // Money bags + banknotes + rising arrow flush on top of footer left
  if (assets.moneyIllus) {
    const mW = compact ? W * 0.25 : W * 0.30;
    const mH = (mW / assets.moneyIllus.width) * assets.moneyIllus.height;
    ctx.drawImage(assets.moneyIllus, compact ? 28 : 118, fy - mH + 2, mW, mH);
  }

  // Solid deep purple footer bar (#551f79)
  ctx.fillStyle = C.footerPurple;
  ctx.fillRect(0, fy, W, footerH);

  // BPS Logo + White Italic Title + Website right-aligned inside footer
  const rightPad = compact ? 36 : 56;
  const textBlockW = compact ? 240 : 300;
  const textX = W - rightPad - textBlockW;
  const centerY = fy + footerH / 2;

  if (assets.bpsLogoMark) {
    const logoH = footerH * 0.62;
    const logoW = (logoH / assets.bpsLogoMark.height) * assets.bpsLogoMark.width;
    ctx.drawImage(assets.bpsLogoMark, textX - logoW - 14, centerY - logoH / 2, logoW, logoH);
  }

  const officeLine = doc.regionDisplayName.toUpperCase();
  ctx.fillStyle = C.white;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.font = `italic 700 ${compact ? 13 : 16}px ${FONT_BODY}`;
  ctx.fillText('BADAN PUSAT STATISTIK', textX, centerY - footerH * 0.20);
  drawFittedText(
    ctx,
    officeLine,
    textX,
    centerY + footerH * 0.02,
    textBlockW,
    `italic 700 ${compact ? 13 : 16}px ${FONT_BODY}`,
    C.white,
    'left',
    'middle'
  );
  ctx.font = `500 ${compact ? 12 : 14.5}px ${FONT_BODY}`;
  ctx.fillText(websiteUrl || 'https://kalbar.bps.go.id', textX, centerY + footerH * 0.24);
}

function drawQrBox(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  x: number,
  y: number,
  size: number
) {
  const pad = Math.max(4, Math.round(size * 0.04));
  ctx.save();
  ctx.fillStyle = C.white;
  ctx.fillRect(x - pad, y - pad, size + pad * 2, size + pad * 2);
  const natW = img.naturalWidth || img.width || 1;
  const natH = img.naturalHeight || img.height || 1;
  const scale = Math.min(size / natW, size / natH);
  const dw = natW * scale;
  const dh = natH * scale;
  const dx = x + (size - dw) / 2;
  const dy = y + (size - dh) / 2;
  ctx.drawImage(img, dx, dy, dw, dh);
  ctx.restore();
}

export function renderBrsInfografisCanvas(
  doc: BrsNaskahDocument,
  records: RilisInflasiRecord[],
  assets: BrsInfografisAssets,
  options: BrsInfografisOptions
): HTMLCanvasElement | null {
  if (!doc.hasData || !doc.tabel1.umum) return null;

  const isPdf = options.format === 'pdf';
  const isPortrait = options.format === 'portrait';
  const W = isPdf ? 1200 : isPortrait ? 1080 : 1600;
  const H = isPdf ? 1702 : isPortrait ? 1350 : 900;

  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const umum = doc.tabel1.umum;
  const websiteUrl = options.websiteUrl?.trim() || 'https://kalbar.bps.go.id';

  // Exact graph paper background (#f1f2f4 + #d2dae6 gridlines)
  drawGraphPaperBg(ctx, W, H, isPdf ? 34 : 30);

  if (isPdf || isPortrait) {
    const mx = isPdf ? 40 : 34;
    const scaleY = isPdf ? 1 : H / 1702;

    // 1. HEADER: Stacked purple condensed uppercase title + BRS metadata + top-right QR
    const qrSize = options.showQr ? (isPdf ? 134 : 106) : 0;
    const qrX = W - mx - qrSize;
    const qrY = isPdf ? 42 : 28;
    const titleMaxW = W - mx * 2 - (options.showQr ? qrSize + 24 : 0);

    const tSize = isPdf ? 46 : 38;
    const tFont = `500 ${tSize}px ${FONT_DISPLAY}`;
    const tStartY = isPdf ? 46 : 30;
    const tStep = isPdf ? 60 : 48;

    drawFittedText(ctx, 'PERKEMBANGAN', mx, tStartY, titleMaxW, tFont, C.titlePurple, 'left', 'top');
    drawFittedText(
      ctx,
      'INDEKS HARGA KONSUMEN',
      mx,
      tStartY + tStep,
      titleMaxW,
      tFont,
      C.titlePurple,
      'left',
      'top'
    );
    drawFittedText(
      ctx,
      `${doc.regionDisplayName.toUpperCase()} ${doc.periodLabel.toUpperCase()}`,
      mx,
      tStartY + tStep * 2,
      titleMaxW,
      tFont,
      C.titlePurple,
      'left',
      'top'
    );

    ctx.fillStyle = C.ink;
    ctx.font = `500 ${isPdf ? 20 : 16}px ${FONT_BODY}`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    drawFittedText(
      ctx,
      `Berita Resmi Statistik ${doc.nomorBrs}, ${doc.tanggalRilis}`,
      mx,
      tStartY + tStep * 3 + (isPdf ? 4 : 2),
      titleMaxW,
      `500 ${isPdf ? 20 : 16}px ${FONT_BODY}`,
      C.ink,
      'left',
      'top'
    );

    if (options.showQr && assets.qrCode) {
      drawQrBox(ctx, assets.qrCode, qrX, qrY, qrSize);
    }

    // 2. THREE ROUNDED TEAL KPI PILLS (M-to-M, Y-to-D, Y-on-Y)
    const kpiY = isPdf ? 268 : 206;
    const kpiH = isPdf ? 104 : 84;
    const kpiGap = isPdf ? 22 : 16;
    const kpiW = (W - mx * 2 - kpiGap * 2) / 3;

    drawKpiPill(
      ctx,
      mx,
      kpiY,
      kpiW,
      kpiH,
      C.tealDark,
      'Month-to-Month (M-to-M)',
      umum.infMom < 0 ? 'DEFLASI' : 'INFLASI',
      formatIdAbs(umum.infMom, 2)
    );
    drawKpiPill(
      ctx,
      mx + kpiW + kpiGap,
      kpiY,
      kpiW,
      kpiH,
      C.tealMid,
      'Year-to-Date (Y-to-D)',
      umum.infYtd < 0 ? 'DEFLASI' : 'INFLASI',
      formatIdAbs(umum.infYtd, 2)
    );
    drawKpiPill(
      ctx,
      mx + (kpiW + kpiGap) * 2,
      kpiY,
      kpiW,
      kpiH,
      C.tealBright,
      'Year-on-Year (Y-on-Y)',
      umum.infYoy < 0 ? 'DEFLASI' : 'INFLASI',
      formatIdAbs(umum.infYoy, 2)
    );

    // 3. 11-BAR ANDIL CHART + 11 CIRCULAR PURPLE ICONS
    const barY = kpiY + kpiH + (isPdf ? 24 : 16);
    const barH = isPdf ? 412 : 330;
    draw11GroupBarSection(ctx, mx, barY, W - mx * 2, barH, doc, options.metric, !isPdf);

    // 4. 12-MONTH ALTERNATING TEAL/PURPLE LINE CHART + RP TRUCK + DASHED DIVIDER
    const lineY = barY + barH + (isPdf ? 16 : 12);
    const lineH = isPdf ? 276 : 214;
    drawRollingLineSection(
      ctx,
      mx,
      lineY,
      W - mx * 2,
      lineH,
      doc,
      records,
      options.metric,
      assets,
      !isPdf
    );

    // 5. REGIONAL HIGHEST/LOWEST + KALBAR MAP + SPEECH BUBBLE CALLOUTS (exact PDF height ~493px!)
    const footerH = isPdf ? 107 : 92;
    const regY = lineY + lineH + (isPdf ? 16 : 14);
    const regH = H - footerH - regY;
    drawRegionalMapSection(
      ctx,
      mx,
      regY,
      W - mx * 2,
      regH,
      doc,
      records,
      options.metric,
      assets,
      !isPdf
    );

    // 6. MONEY ILLUSTRATION + SKYLINE + SOLID PURPLE FOOTER
    drawFooterWithSkylineAndMoney(ctx, W, H, footerH, doc, assets, websiteUrl, !isPdf);
  } else {
    // LANDSCAPE 16:9 (1600×900) keeping 100% identical PDF visual language
    const mx = 42;
    const footerH = 74;

    // Header strip
    const qrSize = options.showQr ? 78 : 0;
    const titleMaxW = W - mx * 2 - (options.showQr ? qrSize + 24 : 0);
    drawFittedText(
      ctx,
      `PERKEMBANGAN INDEKS HARGA KONSUMEN — ${doc.regionDisplayName.toUpperCase()}`,
      mx,
      26,
      titleMaxW,
      `500 36px ${FONT_DISPLAY}`,
      C.titlePurple,
      'left',
      'top'
    );
    ctx.fillStyle = C.ink;
    ctx.font = `500 16px ${FONT_BODY}`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillText(
      `${doc.periodLabel} · Berita Resmi Statistik ${doc.nomorBrs}, ${doc.tanggalRilis}`,
      mx,
      74
    );

    if (options.showQr && assets.qrCode) {
      drawQrBox(ctx, assets.qrCode, W - mx - qrSize, 23, qrSize);
    }

    // 3 KPI pills
    const kpiY = 108;
    const kpiH = 72;
    const kpiGap = 18;
    const kpiW = (W - mx * 2 - kpiGap * 2) / 3;
    drawKpiPill(
      ctx,
      mx,
      kpiY,
      kpiW,
      kpiH,
      C.tealDark,
      'Month-to-Month (M-to-M)',
      umum.infMom < 0 ? 'DEFLASI' : 'INFLASI',
      formatIdAbs(umum.infMom, 2)
    );
    drawKpiPill(
      ctx,
      mx + kpiW + kpiGap,
      kpiY,
      kpiW,
      kpiH,
      C.tealMid,
      'Year-to-Date (Y-to-D)',
      umum.infYtd < 0 ? 'DEFLASI' : 'INFLASI',
      formatIdAbs(umum.infYtd, 2)
    );
    drawKpiPill(
      ctx,
      mx + (kpiW + kpiGap) * 2,
      kpiY,
      kpiW,
      kpiH,
      C.tealBright,
      'Year-on-Year (Y-on-Y)',
      umum.infYoy < 0 ? 'DEFLASI' : 'INFLASI',
      formatIdAbs(umum.infYoy, 2)
    );

    // 2 columns: left (Bar chart + Line chart), right (Regional map + narrative)
    const bodyY = kpiY + kpiH + 22;
    const bodyH = H - footerH - bodyY - 22;
    const leftW = Math.round((W - mx * 2) * 0.56);
    const rightW = W - mx * 2 - leftW - 28;

    const barH = Math.round(bodyH * 0.54);
    draw11GroupBarSection(ctx, mx, bodyY, leftW, barH, doc, options.metric, true);
    drawRollingLineSection(
      ctx,
      mx,
      bodyY + barH + 10,
      leftW,
      bodyH - barH - 12,
      doc,
      records,
      options.metric,
      assets,
      true
    );

    drawRegionalMapSection(
      ctx,
      mx + leftW + 28,
      bodyY,
      rightW,
      bodyH - 72,
      doc,
      records,
      options.metric,
      assets,
      true
    );

    drawFooterWithSkylineAndMoney(ctx, W, H, footerH, doc, assets, websiteUrl, true);
  }

  return canvas;
}
