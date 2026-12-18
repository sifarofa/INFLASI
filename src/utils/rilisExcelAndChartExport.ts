import * as XLSX from 'xlsx';

/**
 * Generic clean Excel (.xlsx) exporter for any structured table in Rilis & Paparan Inflasi.
 */
export function exportTableToXlsx(params: {
  fileName: string;
  sheetName: string;
  title: string;
  subtitle?: string;
  headers: string[];
  rows: Array<Array<string | number | null | undefined>>;
  colWidths?: number[];
}): void {
  const wb = XLSX.utils.book_new();
  const headerRowOffset = params.subtitle ? 3 : 2;
  const aoa: unknown[][] = [
    [params.title],
    ...(params.subtitle ? [[params.subtitle]] : []),
    [],
    params.headers,
    ...params.rows.map((r) =>
      r.map((cell) => (cell === null || cell === undefined ? '' : cell))
    ),
  ];

  const ws = XLSX.utils.aoa_to_sheet(aoa);

  // Apply Indonesian 2-digit decimal number format (#,##0.00) to decimal metrics
  // and integer format (#,##0) to rank/frequency columns.
  const integerHeaderPattern = /^(no|peringkat|rank|total|frek|bulan unik)/i;
  const andilHeaderPattern = /andil/i;
  const isIntegerCol = params.headers.map((h) => integerHeaderPattern.test(h.trim()));
  const isAndilCol = params.headers.map((h) => andilHeaderPattern.test(h.trim()));

  for (let rIdx = 0; rIdx < params.rows.length; rIdx++) {
    const excelRow = headerRowOffset + 1 + rIdx;
    const row = params.rows[rIdx];
    for (let cIdx = 0; cIdx < row.length; cIdx++) {
      const val = row[cIdx];
      if (typeof val !== 'number' || !Number.isFinite(val)) continue;
      const addr = XLSX.utils.encode_cell({ r: excelRow, c: cIdx });
      const cell = ws[addr];
      if (!cell) continue;
      cell.t = 'n';
      if (isIntegerCol[cIdx] && Number.isInteger(val)) {
        cell.z = '#,##0';
      } else if (isAndilCol[cIdx]) {
        cell.z = '#,##0.0000';
      } else {
        cell.z = '#,##0.00';
      }
    }
  }

  if (params.colWidths && params.colWidths.length > 0) {
    ws['!cols'] = params.colWidths.map((wch) => ({ wch }));
  } else {
    ws['!cols'] = params.headers.map((h, idx) => {
      let maxLen = h.length + 4;
      for (let i = 0; i < Math.min(params.rows.length, 60); i++) {
        const val = String(params.rows[i]?.[idx] ?? '');
        if (val.length + 3 > maxLen) maxLen = val.length + 3;
      }
      return { wch: Math.min(Math.max(maxLen, 11), 46) };
    });
  }

  const safeSheet = params.sheetName.replace(/[\\/?*[\]]/g, '').slice(0, 31) || 'Data';
  XLSX.utils.book_append_sheet(wb, ws, safeSheet);

  const safeFile = params.fileName.endsWith('.xlsx') ? params.fileName : `${params.fileName}.xlsx`;
  XLSX.writeFile(wb, safeFile);
}

export type RilisColumnFitMode = 'auto' | 'compact' | 'relaxed';

export interface CustomKelompokColor {
  bgColor: string;
  accentColor: string;
}

export interface ExportAppearanceOptions {
  uiFont?: string;
  monoFont?: string;
  titleFontSize?: number;
  bodyFontSize?: number;
  smallFontSize?: number;
  columnFitMode?: RilisColumnFitMode;
  customHighlights?: Record<string, CustomKelompokColor>;
}

const DEFAULT_UI_FONT = '"Plus Jakarta Sans", -apple-system, BlinkMacSystemFont, sans-serif';
const DEFAULT_MONO_FONT = '"JetBrains Mono", ui-monospace, SFMono-Regular, monospace';

export function getContrastTextColor(hexColor: string): string {
  const clean = hexColor.replace('#', '').trim();
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean;
  if (!/^[0-9a-fA-F]{6}$/.test(full)) return '#0f172a';
  const r = parseInt(full.slice(0, 2), 16);
  const g = parseInt(full.slice(2, 4), 16);
  const b = parseInt(full.slice(4, 6), 16);
  const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return lum < 0.56 ? '#ffffff' : '#0f172a';
}

/**
 * High-DPI PNG exporter for SVG charts (renders title, subtitle, SVG chart, and footer onto 2.5x canvas).
 */
export async function downloadSvgChartAsPng(params: {
  svgElement: SVGSVGElement | null;
  fileName: string;
  title: string;
  subtitle?: string;
  omitHeader?: boolean;
  appearance?: ExportAppearanceOptions;
}): Promise<void> {
  const { svgElement, fileName, title, subtitle, omitHeader = false, appearance } = params;
  if (!svgElement) return;

  const uiFont = appearance?.uiFont || DEFAULT_UI_FONT;
  const titleFs = Math.max(13, (appearance?.titleFontSize ?? 14) + 3);
  const subFs = Math.max(10, appearance?.bodyFontSize ?? 12);
  const footFs = Math.max(9, (appearance?.smallFontSize ?? 11) - 0.5);

  const rect = svgElement.getBoundingClientRect();
  const viewBox = svgElement.viewBox?.baseVal;
  const attrW = Number(svgElement.getAttribute('width')) || 0;
  const attrH = Number(svgElement.getAttribute('height')) || 0;
  const svgWidth =
    viewBox && viewBox.width > 0 ? viewBox.width : rect.width > 0 ? rect.width : attrW || 900;
  const svgHeight =
    viewBox && viewBox.height > 0 ? viewBox.height : rect.height > 0 ? rect.height : attrH || 360;

  const scale = 2.5;
  const padX = omitHeader ? 24 : 36;
  const headerH = omitHeader ? 20 : subtitle ? 74 : 52;
  const footerH = 30;
  const canvasW = Math.round((svgWidth + padX * 2) * scale);
  const canvasH = Math.round((svgHeight + headerH + footerH) * scale);

  const clonedSvg = svgElement.cloneNode(true) as SVGSVGElement;
  clonedSvg.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  clonedSvg.setAttribute('width', String(svgWidth));
  clonedSvg.setAttribute('height', String(svgHeight));
  if (!clonedSvg.getAttribute('viewBox')) {
    clonedSvg.setAttribute('viewBox', `0 0 ${svgWidth} ${svgHeight}`);
  }

  const svgXml = new XMLSerializer().serializeToString(clonedSvg);
  const svgBlob = new Blob([svgXml], { type: 'image/svg+xml;charset=utf-8' });
  const url = URL.createObjectURL(svgBlob);

  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = (err) => reject(err);
      image.src = url;
    });

    const canvas = document.createElement('canvas');
    canvas.width = canvasW;
    canvas.height = canvasH;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.scale(scale, scale);

    // Clean crisp white background
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, svgWidth + padX * 2, svgHeight + headerH + footerH);

    if (!omitHeader) {
      // Header Title & Subtitle
      ctx.fillStyle = '#0f172a';
      ctx.font = `700 ${titleFs}px ${uiFont}`;
      ctx.fillText(title, padX, 32);

      if (subtitle) {
        ctx.fillStyle = '#475569';
        ctx.font = `500 ${subFs}px ${uiFont}`;
        ctx.fillText(subtitle, padX, 53);
      }

      // Divider line
      ctx.strokeStyle = '#e2e8f0';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(padX, headerH - 8);
      ctx.lineTo(svgWidth + padX, headerH - 8);
      ctx.stroke();
    }

    // Draw SVG Chart
    ctx.drawImage(img, padX, headerH, svgWidth, svgHeight);

    // Footer source
    ctx.fillStyle = '#64748b';
    ctx.font = `500 ${footFs}px ${uiFont}`;
    ctx.fillText(
      'Sumber: Monitoring Inflasi IHK Kalbar (6100) — Dihasilkan siap paparan',
      padX,
      headerH + svgHeight + 18
    );

    const pngUrl = canvas.toDataURL('image/png');
    const a = document.createElement('a');
    a.href = pngUrl;
    a.download = fileName.endsWith('.png') ? fileName : `${fileName}.png`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  } finally {
    URL.revokeObjectURL(url);
  }
}

export async function downloadChartContainerAsPng(params: {
  containerElement: HTMLElement | null;
  fileName: string;
  title: string;
  subtitle?: string;
  appearance?: ExportAppearanceOptions;
}): Promise<void> {
  const { containerElement, fileName, title, subtitle, appearance } = params;
  if (!containerElement) return;

  const uiFont = appearance?.uiFont || DEFAULT_UI_FONT;
  const titleFs = Math.max(13, (appearance?.titleFontSize ?? 14) + 3);
  const subFs = Math.max(10, appearance?.bodyFontSize ?? 12);
  const footFs = Math.max(9, (appearance?.smallFontSize ?? 11) - 0.5);

  const chartNodes = Array.from(
    containerElement.querySelectorAll('svg.recharts-surface')
  ) as SVGSVGElement[];

  if (chartNodes.length <= 1) {
    const svgEl =
      chartNodes[0] ?? (containerElement.querySelector('svg') as SVGSVGElement | null);
    await downloadSvgChartAsPng({
      svgElement: svgEl,
      fileName,
      title,
      subtitle,
      appearance,
    });
    return;
  }

  // Multi-chart grid export: render every Recharts SVG onto one crisp high-DPI canvas
  const items = chartNodes.map((svg) => {
    const rect = svg.getBoundingClientRect();
    const viewBox = svg.viewBox?.baseVal;
    const w = viewBox && viewBox.width > 0 ? viewBox.width : rect.width || 460;
    const h = viewBox && viewBox.height > 0 ? viewBox.height : rect.height || 260;
    const cardEl = svg.closest('[data-chart-card]') as HTMLElement | null;
    const cardTitle = cardEl?.getAttribute('data-chart-title') ?? '';

    const cloned = svg.cloneNode(true) as SVGSVGElement;
    cloned.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
    cloned.setAttribute('width', String(w));
    cloned.setAttribute('height', String(h));
    if (!cloned.getAttribute('viewBox')) {
      cloned.setAttribute('viewBox', `0 0 ${w} ${h}`);
    }
    const xml = new XMLSerializer().serializeToString(cloned);
    const url = URL.createObjectURL(new Blob([xml], { type: 'image/svg+xml;charset=utf-8' }));
    return { w, h, cardTitle, url };
  });

  try {
    const loadedImgs = await Promise.all(
      items.map(
        (it) =>
          new Promise<HTMLImageElement>((resolve, reject) => {
            const img = new Image();
            img.onload = () => resolve(img);
            img.onerror = (err) => reject(err);
            img.src = it.url;
          })
      )
    );

    const cols = items.length === 2 ? 2 : items.length >= 3 ? 2 : 1;
    const rowsCount = Math.ceil(items.length / cols);
    const cardMaxW = Math.max(...items.map((it) => it.w));
    const cardMaxH = Math.max(...items.map((it) => it.h));
    const cardTitleH = items.some((it) => it.cardTitle) ? 26 : 0;
    const cellW = cardMaxW + 24;
    const cellH = cardMaxH + cardTitleH + 20;
    const gap = 18;
    const padX = 28;
    const headerH = subtitle ? 72 : 50;
    const footerH = 30;
    const totalW = padX * 2 + cols * cellW + (cols - 1) * gap;
    const totalH = headerH + rowsCount * cellH + (rowsCount - 1) * gap + footerH;
    const scale = totalH > 3200 ? 1.5 : 2;

    const canvas = document.createElement('canvas');
    canvas.width = Math.round(totalW * scale);
    canvas.height = Math.round(totalH * scale);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.scale(scale, scale);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, totalW, totalH);

    ctx.fillStyle = '#0f172a';
    ctx.font = `700 ${titleFs}px ${uiFont}`;
    ctx.fillText(title, padX, 30);
    if (subtitle) {
      ctx.fillStyle = '#475569';
      ctx.font = `500 ${subFs}px ${uiFont}`;
      ctx.fillText(subtitle, padX, 50);
    }

    items.forEach((it, idx) => {
      const col = idx % cols;
      const row = Math.floor(idx / cols);
      const cx = padX + col * (cellW + gap);
      const cy = headerH + row * (cellH + gap);

      ctx.fillStyle = '#ffffff';
      ctx.strokeStyle = '#e2e8f0';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.roundRect(cx, cy, cellW, cellH, 10);
      ctx.fill();
      ctx.stroke();

      if (it.cardTitle) {
        ctx.fillStyle = '#0f172a';
        ctx.font = `700 ${subFs}px ${uiFont}`;
        ctx.fillText(it.cardTitle, cx + 14, cy + 20);
      }

      ctx.drawImage(loadedImgs[idx], cx + 12, cy + cardTitleH + 8, it.w, it.h);
    });

    ctx.fillStyle = '#64748b';
    ctx.font = `500 ${footFs}px ${uiFont}`;
    ctx.fillText(
      'Sumber: Monitoring Inflasi IHK Kalbar (6100) — Dihasilkan siap paparan',
      padX,
      totalH - 12
    );

    const pngUrl = canvas.toDataURL('image/png');
    const a = document.createElement('a');
    a.href = pngUrl;
    a.download = fileName.endsWith('.png') ? fileName : `${fileName}.png`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  } finally {
    items.forEach((it) => URL.revokeObjectURL(it.url));
  }
}

export interface PngTableColumn {
  key: string;
  codeLabel?: string;
  label: string;
  align: 'left' | 'center' | 'right';
  minWidth?: number;
  maxWidth?: number;
  wrap?: boolean;
  highlightHeader?: boolean;
}

function wrapCanvasTextLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxTextWidth: number
): string[] {
  const clean = text.trim();
  if (!clean) return [];
  if (maxTextWidth <= 12 || ctx.measureText(clean).width <= maxTextWidth) {
    return [clean];
  }

  const rawTokens = clean.split(/\s+/);
  const tokens: string[] = [];
  rawTokens.forEach((tok) => {
    if (ctx.measureText(tok).width <= maxTextWidth) {
      tokens.push(tok);
    } else if (tok.includes('/')) {
      const parts = tok.split('/');
      parts.forEach((p, idx) => {
        if (!p) return;
        tokens.push(idx < parts.length - 1 ? `${p}/` : p);
      });
    } else {
      tokens.push(tok);
    }
  });

  const lines: string[] = [];
  let current = '';

  const pushWrappedToken = (tok: string) => {
    if (ctx.measureText(tok).width <= maxTextWidth) {
      current = tok;
      return;
    }
    let slice = '';
    for (const ch of tok) {
      const next = slice + ch;
      if (slice && ctx.measureText(next).width > maxTextWidth) {
        lines.push(slice);
        slice = ch;
      } else {
        slice = next;
      }
    }
    current = slice;
  };

  for (const tok of tokens) {
    const candidate = current ? `${current} ${tok}` : tok;
    if (!current) {
      pushWrappedToken(tok);
    } else if (ctx.measureText(candidate).width <= maxTextWidth) {
      current = candidate;
    } else {
      lines.push(current);
      pushWrappedToken(tok);
    }
  }
  if (current) lines.push(current);
  return lines.length > 0 ? lines : [clean];
}

export interface PngTableCell {
  text: string;
  color?: string;
  bgColor?: string;
  accentColor?: string;
  bold?: boolean;
  mono?: boolean;
}

export interface PngTableGroupHeader {
  startColIndex: number;
  colSpan: number;
  label: string;
  bgColor?: string;
  textColor?: string;
  borderColor?: string;
  subHeaderBgColor?: string;
  subHeaderTextColor?: string;
  dividerAfter?: boolean;
}

/**
 * High-DPI PNG exporter for wide/sticky data tables (such as Tabel Jejer & Top 10).
 * Renders every row and column onto a 2x scaled canvas so nothing is clipped by scroll containers.
 */
export function downloadStructuredTableAsPng(params: {
  fileName: string;
  title: string;
  subtitle?: string;
  groupHeader?: {
    startColIndex: number;
    label: string;
    bgColor?: string;
    textColor?: string;
  };
  groupHeaders?: PngTableGroupHeader[];
  headerTheme?: 'amber' | 'slate';
  columns: PngTableColumn[];
  rows: Array<{
    cells: PngTableCell[];
    topBorderColor?: string;
  }>;
  footerNote?: string;
  appearance?: ExportAppearanceOptions;
}): void {
  const {
    fileName,
    title,
    subtitle,
    groupHeader,
    groupHeaders,
    headerTheme = 'amber',
    columns,
    rows,
    footerNote = 'Sumber: Monitoring Inflasi IHK Kalbar (6100) — Dihasilkan siap paparan',
    appearance,
  } = params;

  if (columns.length === 0) return;

  const measureCanvas = document.createElement('canvas');
  const mCtx = measureCanvas.getContext('2d');
  if (!mCtx) return;

  const uiFont = appearance?.uiFont || DEFAULT_UI_FONT;
  const monoFont = appearance?.monoFont || DEFAULT_MONO_FONT;
  const bodyFs = Math.max(9, Math.min(18, appearance?.bodyFontSize ?? 11.5));
  const titleFs = Math.max(12, Math.min(24, (appearance?.titleFontSize ?? 14) + 2));
  const smallFs = Math.max(8, Math.min(15, appearance?.smallFontSize ?? 10.5));
  const fitMode = appearance?.columnFitMode ?? 'auto';
  const cellPad = fitMode === 'compact' ? 14 : fitMode === 'relaxed' ? 28 : 18;

  const defaultWrapCap = fitMode === 'compact' ? 155 : fitMode === 'relaxed' ? 230 : 185;

  // Compute exact auto-fit width per column from headers and cell contents
  const colWidths = columns.map((col, colIdx) => {
    let maxW = fitMode === 'relaxed' ? col.minWidth ?? 64 : 34;

    mCtx.font = `700 ${bodyFs}px ${uiFont}`;
    const labelW = mCtx.measureText(col.label).width + cellPad;
    if (labelW > maxW) maxW = labelW;

    if (col.codeLabel) {
      mCtx.font = `700 ${bodyFs}px ${monoFont}`;
      const codeW = mCtx.measureText(col.codeLabel).width + cellPad;
      if (codeW > maxW) maxW = codeW;
    }

    for (const row of rows) {
      const cell = row.cells[colIdx];
      if (!cell || !cell.text) continue;
      mCtx.font = `${cell.bold ? '700' : '500'} ${bodyFs}px ${cell.mono ? monoFont : uiFont}`;
      const extraAccent = cell.accentColor ? 5 : 0;
      const cellW = mCtx.measureText(cell.text).width + cellPad + extraAccent;
      if (cellW > maxW) maxW = cellW;
    }

    const shouldCap = col.wrap ?? (col.align === 'left' && !col.codeLabel);
    const colCap = col.maxWidth ?? (shouldCap ? defaultWrapCap : 380);
    return Math.min(Math.ceil(maxW), colCap);
  });

  const lineH = Math.max(13, Math.round(bodyFs * 1.28));
  const baseRowH = Math.max(22, Math.round(bodyFs * 2.15));
  const vertPad = Math.max(8, Math.round(bodyFs * 0.72));

  // Pre-wrap text lines and compute per-row dynamic heights
  const wrappedCells: string[][][] = rows.map((row) =>
    columns.map((col, cIdx) => {
      const cell = row.cells[cIdx];
      if (!cell || !cell.text) return [];
      const shouldWrap = col.wrap ?? (col.align === 'left' && !cell.mono);
      if (!shouldWrap) return [cell.text];
      mCtx.font = `${cell.bold ? '700' : '500'} ${bodyFs}px ${cell.mono ? monoFont : uiFont}`;
      const availW = colWidths[cIdx] - (cell.accentColor ? 17 : 14);
      return wrapCanvasTextLines(mCtx, cell.text, availW);
    })
  );

  const rowHeights: number[] = wrappedCells.map((cellsInRow) => {
    let maxLines = 1;
    for (const lines of cellsInRow) {
      if (lines.length > maxLines) maxLines = lines.length;
    }
    return Math.max(baseRowH, maxLines * lineH + vertPad);
  });

  const rowYOffsets: number[] = [];
  let accRowY = 0;
  for (const rh of rowHeights) {
    rowYOffsets.push(accRowY);
    accRowY += rh;
  }
  const bodyTotalH = rows.length > 0 ? accRowY : baseRowH;

  const tableW = colWidths.reduce((s, w) => s + w, 0);
  const padX = 28;
  const titleH = subtitle ? Math.max(58, titleFs + smallFs + 34) : Math.max(42, titleFs + 26);
  const hasMultiGroups = Boolean(groupHeaders && groupHeaders.length > 0);
  const hasSingleGroup =
    !hasMultiGroups && Boolean(groupHeader && groupHeader.startColIndex < columns.length);
  const hasGroup = hasMultiGroups || hasSingleGroup;
  const groupRowH = hasGroup ? Math.max(26, Math.round(bodyFs * 2.3)) : 0;
  const colHeaderH = columns.some((c) => c.codeLabel)
    ? Math.max(40, Math.round(bodyFs * 3.4))
    : Math.max(30, Math.round(bodyFs * 2.7));
  const headerTotalH = groupRowH + colHeaderH;
  const footerH = 30;

  const totalW = Math.max(tableW + padX * 2, 540);
  const totalH = titleH + headerTotalH + bodyTotalH + footerH;
  const scale = totalH > 5600 ? 1.25 : totalH > 3200 ? 1.5 : 2;

  const canvas = document.createElement('canvas');
  canvas.width = Math.round(totalW * scale);
  canvas.height = Math.round(totalH * scale);
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  ctx.scale(scale, scale);

  // Crisp white background
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, totalW, totalH);

  // Title & subtitle
  ctx.fillStyle = '#0f172a';
  ctx.font = `700 ${titleFs}px ${uiFont}`;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.fillText(title, padX, 22);

  if (subtitle) {
    ctx.fillStyle = '#475569';
    ctx.font = `500 ${bodyFs}px ${uiFont}`;
    ctx.fillText(subtitle, padX, 44);
  }

  const tableTop = titleH;
  const startX = padX;

  // Column x offsets
  const colX: number[] = [];
  let accX = startX;
  for (const w of colWidths) {
    colX.push(accX);
    accX += w;
  }

  // Draw headers
  if (hasMultiGroups && groupHeaders) {
    const colGroupMap = new Map<number, PngTableGroupHeader>();
    groupHeaders.forEach((g) => {
      for (let i = g.startColIndex; i < g.startColIndex + g.colSpan && i < columns.length; i++) {
        colGroupMap.set(i, g);
      }
    });

    // Un-grouped columns span both header rows
    for (let i = 0; i < columns.length; i++) {
      if (colGroupMap.has(i)) continue;
      const x = colX[i];
      const w = colWidths[i];
      ctx.fillStyle = '#f1f5f9';
      ctx.fillRect(x, tableTop, w, headerTotalH);
      ctx.strokeStyle = '#cbd5e1';
      ctx.lineWidth = 1;
      ctx.strokeRect(x, tableTop, w, headerTotalH);

      ctx.fillStyle = '#0f172a';
      ctx.font = `700 11.5px ${uiFont}`;
      ctx.textAlign = columns[i].align;
      const textX =
        columns[i].align === 'left'
          ? x + 10
          : columns[i].align === 'center'
          ? x + w / 2
          : x + w - 10;
      ctx.fillText(columns[i].label, textX, tableTop + headerTotalH / 2);
    }

    // Group banner & subheaders
    groupHeaders.forEach((g) => {
      const endIdx = Math.min(g.startColIndex + g.colSpan, columns.length);
      if (g.startColIndex >= columns.length || endIdx <= g.startColIndex) return;
      const gx = colX[g.startColIndex];
      const gw = colWidths.slice(g.startColIndex, endIdx).reduce((s, w) => s + w, 0);

      ctx.fillStyle = g.bgColor ?? '#f1f5f9';
      ctx.fillRect(gx, tableTop, gw, groupRowH);
      ctx.strokeStyle = g.borderColor ?? '#cbd5e1';
      ctx.lineWidth = 1;
      ctx.strokeRect(gx, tableTop, gw, groupRowH);

      ctx.fillStyle = g.textColor ?? '#0f172a';
      ctx.font = `700 11.5px ${uiFont}`;
      ctx.textAlign = 'center';
      ctx.fillText(g.label, gx + gw / 2, tableTop + groupRowH / 2);

      for (let i = g.startColIndex; i < endIdx; i++) {
        const col = columns[i];
        const x = colX[i];
        const w = colWidths[i];
        const y = tableTop + groupRowH;

        ctx.fillStyle = g.subHeaderBgColor ?? '#f8fafc';
        ctx.fillRect(x, y, w, colHeaderH);
        ctx.strokeStyle = '#cbd5e1';
        ctx.lineWidth = 1;
        ctx.strokeRect(x, y, w, colHeaderH);

        ctx.fillStyle = g.subHeaderTextColor ?? '#334155';
        ctx.font = `700 11px ${uiFont}`;
        ctx.textAlign = col.align;
        const textX =
          col.align === 'left' ? x + 10 : col.align === 'center' ? x + w / 2 : x + w - 10;
        ctx.fillText(col.label, textX, y + colHeaderH / 2);
      }
    });
  } else if (hasSingleGroup && groupHeader) {
    const gStart = groupHeader.startColIndex;
    const leftFrozenW = colWidths.slice(0, gStart).reduce((s, w) => s + w, 0);
    const groupW = tableW - leftFrozenW;

    // Left frozen columns span both header rows
    for (let i = 0; i < gStart; i++) {
      const x = colX[i];
      const w = colWidths[i];
      ctx.fillStyle = '#f1f5f9';
      ctx.fillRect(x, tableTop, w, headerTotalH);
      ctx.strokeStyle = '#cbd5e1';
      ctx.lineWidth = 1;
      ctx.strokeRect(x, tableTop, w, headerTotalH);

      ctx.fillStyle = '#0f172a';
      ctx.font = `700 11.5px ${uiFont}`;
      ctx.textAlign = columns[i].align;
      const textX =
        columns[i].align === 'left'
          ? x + 10
          : columns[i].align === 'center'
          ? x + w / 2
          : x + w - 10;
      ctx.fillText(columns[i].label, textX, tableTop + headerTotalH / 2);
    }

    // Group banner row
    const gx = colX[gStart];
    ctx.fillStyle = groupHeader.bgColor ?? '#fbbf24';
    ctx.fillRect(gx, tableTop, groupW, groupRowH);
    ctx.strokeStyle = '#d97706';
    ctx.lineWidth = 1;
    ctx.strokeRect(gx, tableTop, groupW, groupRowH);

    ctx.fillStyle = groupHeader.textColor ?? '#0f172a';
    ctx.font = `700 12px ${uiFont}`;
    ctx.textAlign = 'center';
    ctx.fillText(groupHeader.label, gx + groupW / 2, tableTop + groupRowH / 2);

    // Subheader cells
    for (let i = gStart; i < columns.length; i++) {
      const col = columns[i];
      const x = colX[i];
      const w = colWidths[i];
      const y = tableTop + groupRowH;

      ctx.fillStyle = col.highlightHeader ? '#fde68a' : '#fef3c7';
      ctx.fillRect(x, y, w, colHeaderH);
      ctx.strokeStyle = '#cbd5e1';
      ctx.lineWidth = 1;
      ctx.strokeRect(x, y, w, colHeaderH);

      if (col.codeLabel) {
        ctx.fillStyle = '#0f172a';
        ctx.font = `700 11.5px ${monoFont}`;
        ctx.textAlign = 'right';
        ctx.fillText(col.codeLabel, x + w - 10, y + 14);

        ctx.fillStyle = '#475569';
        ctx.font = `600 10px ${uiFont}`;
        ctx.fillText(col.label, x + w - 10, y + 29);
      } else {
        ctx.fillStyle = '#0f172a';
        ctx.font = `700 11.5px ${uiFont}`;
        ctx.textAlign = col.align;
        const textX = col.align === 'left' ? x + 10 : col.align === 'center' ? x + w / 2 : x + w - 10;
        ctx.fillText(col.label, textX, y + colHeaderH / 2);
      }
    }
  } else {
    // Single-row header (e.g., SBH 20 table)
    for (let i = 0; i < columns.length; i++) {
      const col = columns[i];
      const x = colX[i];
      const w = colWidths[i];
      const isSlate = headerTheme === 'slate';

      ctx.fillStyle = isSlate
        ? col.highlightHeader
          ? '#0c4a6e'
          : '#0f172a'
        : col.highlightHeader
        ? '#fde68a'
        : '#fef3c7';
      ctx.fillRect(x, tableTop, w, headerTotalH);
      ctx.strokeStyle = isSlate ? '#334155' : '#cbd5e1';
      ctx.lineWidth = 1;
      ctx.strokeRect(x, tableTop, w, headerTotalH);

      const textColor = isSlate ? '#ffffff' : '#0f172a';
      const subTextColor = isSlate ? '#cbd5e1' : '#475569';

      if (col.codeLabel) {
        ctx.fillStyle = subTextColor;
        ctx.font = `700 10.5px ${monoFont}`;
        ctx.textAlign = 'right';
        ctx.fillText(col.codeLabel, x + w - 10, tableTop + 14);

        ctx.fillStyle = textColor;
        ctx.font = `700 11.5px ${uiFont}`;
        ctx.fillText(col.label, x + w - 10, tableTop + 29);
      } else {
        ctx.fillStyle = textColor;
        ctx.font = `700 11.5px ${uiFont}`;
        ctx.textAlign = col.align;
        const textX = col.align === 'left' ? x + 10 : col.align === 'center' ? x + w / 2 : x + w - 10;
        ctx.fillText(col.label, textX, tableTop + headerTotalH / 2);
      }
    }
  }

  // Draw data rows
  const dataTop = tableTop + headerTotalH;
  rows.forEach((row, rIdx) => {
    const y = dataTop + rowYOffsets[rIdx];
    const rHeight = rowHeights[rIdx];

    columns.forEach((col, cIdx) => {
      const cell = row.cells[cIdx] ?? { text: '' };
      const x = colX[cIdx];
      const w = colWidths[cIdx];

      ctx.fillStyle = cell.bgColor ?? '#ffffff';
      ctx.fillRect(x, y, w, rHeight);

      if (cell.accentColor) {
        ctx.fillStyle = cell.accentColor;
        ctx.fillRect(x, y, 3, rHeight);
      }

      ctx.strokeStyle = '#e2e8f0';
      ctx.lineWidth = 1;
      ctx.strokeRect(x, y, w, rHeight);

      const lines = wrappedCells[rIdx]?.[cIdx] ?? [];
      if (lines.length > 0) {
        const autoTxt =
          cell.color ?? (cell.bgColor ? getContrastTextColor(cell.bgColor) : '#0f172a');
        ctx.fillStyle = autoTxt;
        ctx.font = `${cell.bold ? '700' : '500'} ${bodyFs}px ${cell.mono ? monoFont : uiFont}`;
        ctx.textAlign = col.align;
        const leftPad = cell.accentColor ? 10 : 7;
        const textX = col.align === 'left' ? x + leftPad : col.align === 'center' ? x + w / 2 : x + w - 7;
        if (lines.length === 1) {
          ctx.fillText(lines[0], textX, y + rHeight / 2);
        } else {
          const totalTextH = lines.length * lineH;
          const firstLineY = y + (rHeight - totalTextH) / 2 + lineH / 2;
          lines.forEach((ln, lIdx) => {
            ctx.fillText(ln, textX, firstLineY + lIdx * lineH);
          });
        }
      }
    });

    if (row.topBorderColor) {
      ctx.strokeStyle = row.topBorderColor;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(startX, y);
      ctx.lineTo(startX + tableW, y);
      ctx.stroke();
    }
  });

  // Separator lines for grouped headers
  if (hasMultiGroups && groupHeaders) {
    groupHeaders.forEach((g) => {
      if (!g.dividerAfter) return;
      const afterIdx = g.startColIndex + g.colSpan;
      if (afterIdx <= 0 || afterIdx >= columns.length) return;
      const divX = colX[afterIdx];
      ctx.strokeStyle = '#64748b';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(divX, tableTop);
      ctx.lineTo(divX, dataTop + bodyTotalH);
      ctx.stroke();
    });
  } else if (hasSingleGroup && groupHeader && groupHeader.startColIndex > 0) {
    const divX = colX[groupHeader.startColIndex];
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(divX, tableTop);
    ctx.lineTo(divX, dataTop + bodyTotalH);
    ctx.stroke();
  }

  // Outer frame border
  ctx.strokeStyle = '#94a3b8';
  ctx.lineWidth = 1.2;
  ctx.strokeRect(startX, tableTop, tableW, headerTotalH + bodyTotalH);

  // Footer
  ctx.fillStyle = '#64748b';
  ctx.font = `500 ${smallFs}px ${uiFont}`;
  ctx.textAlign = 'left';
  ctx.fillText(footerNote, padX, totalH - 14);

  const pngUrl = canvas.toDataURL('image/png');
  const a = document.createElement('a');
  a.href = pngUrl;
  a.download = fileName.endsWith('.png') ? fileName : `${fileName}.png`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}

export interface KelompokHighlightStyle {
  kode: string;
  shortLabel: string;
  fullLabel: string;
  bgColor: string;
  accentColor: string;
}

export const KELOMPOK_HIGHLIGHT_LIST: KelompokHighlightStyle[] = [
  {
    kode: '01',
    shortLabel: '01. Makanan & Minuman',
    fullLabel: 'Makanan, Minuman & Tembakau',
    bgColor: '#fef3c7',
    accentColor: '#d97706',
  },
  {
    kode: '02',
    shortLabel: '02. Pakaian & Alas Kaki',
    fullLabel: 'Pakaian & Alas Kaki',
    bgColor: '#fce7f3',
    accentColor: '#db2777',
  },
  {
    kode: '03',
    shortLabel: '03. Perumahan & Listrik',
    fullLabel: 'Perumahan, Air, Listrik & BB RT',
    bgColor: '#e0f2fe',
    accentColor: '#0284c7',
  },
  {
    kode: '04',
    shortLabel: '04. Perlengkapan RT',
    fullLabel: 'Perlengkapan & Pemeliharaan RT',
    bgColor: '#ccfbf1',
    accentColor: '#0d9488',
  },
  {
    kode: '05',
    shortLabel: '05. Kesehatan',
    fullLabel: 'Kesehatan',
    bgColor: '#dcfce7',
    accentColor: '#16a34a',
  },
  {
    kode: '06',
    shortLabel: '06. Transportasi',
    fullLabel: 'Transportasi',
    bgColor: '#e0e7ff',
    accentColor: '#4f46e5',
  },
  {
    kode: '07',
    shortLabel: '07. Info & Komunikasi',
    fullLabel: 'Informasi, Komunikasi & Jasa Keuangan',
    bgColor: '#cffafe',
    accentColor: '#0891b2',
  },
  {
    kode: '08',
    shortLabel: '08. Rekreasi & Budaya',
    fullLabel: 'Rekreasi, Olahraga & Budaya',
    bgColor: '#f3e8ff',
    accentColor: '#9333ea',
  },
  {
    kode: '09',
    shortLabel: '09. Pendidikan',
    fullLabel: 'Pendidikan',
    bgColor: '#ffe4e6',
    accentColor: '#e11d48',
  },
  {
    kode: '10',
    shortLabel: '10. Restoran',
    fullLabel: 'Penyediaan Makanan & Minuman/Restoran',
    bgColor: '#ecfccb',
    accentColor: '#65a30d',
  },
  {
    kode: '11',
    shortLabel: '11. Perawatan Pribadi',
    fullLabel: 'Perawatan Pribadi & Jasa Lainnya',
    bgColor: '#fae8ff',
    accentColor: '#c026d3',
  },
];

const KELOMPOK_HIGHLIGHT_MAP = new Map<string, KelompokHighlightStyle>(
  KELOMPOK_HIGHLIGHT_LIST.map((k) => [k.kode, k])
);

export function getKelompokHighlight(
  kelompokKode?: string,
  kodeKomoditas?: string,
  customColors?: Record<string, CustomKelompokColor>
): KelompokHighlightStyle | null {
  const raw = (kelompokKode ?? '').trim();
  const normalized =
    raw && raw !== '0'
      ? raw.padStart(2, '0').slice(0, 2)
      : kodeKomoditas && kodeKomoditas.length >= 2
      ? kodeKomoditas.slice(0, 2)
      : '';
  const base = KELOMPOK_HIGHLIGHT_MAP.get(normalized);
  if (!base) return null;
  const custom = customColors?.[normalized];
  if (!custom) return base;
  return {
    ...base,
    bgColor: custom.bgColor || base.bgColor,
    accentColor: custom.accentColor || base.accentColor,
  };
}

export type PaparanDirectionDisplay = 'BOTH' | 'PENDORONG' | 'PENAHAN';

export interface PaparanSideItem {
  rank: number;
  namaKomoditas: string;
  kelompokKode?: string;
  kelompokNama?: string;
  infText: string;
  infNum: number | null;
  andilText: string;
  andilNum: number | null;
}

export interface PaparanIndicatorBlock {
  indicatorKey: 'YOY' | 'MOM' | 'YTD';
  bannerLabel: string;
  bannerBgColor: string;
  bannerTextColor: string;
  pendorong: PaparanSideItem[];
  penahan: PaparanSideItem[];
}

export function exportPaparanMultiIndicatorXlsx(params: {
  fileName: string;
  sheetName: string;
  title: string;
  subtitle: string;
  blocks: PaparanIndicatorBlock[];
  metricDisplay: 'ANDIL' | 'INFLASI' | 'BOTH';
  directionDisplay?: PaparanDirectionDisplay;
  rowCount: number;
}): void {
  const {
    fileName,
    sheetName,
    title,
    subtitle,
    blocks,
    metricDisplay,
    directionDisplay = 'BOTH',
    rowCount,
  } = params;
  if (blocks.length === 0 || rowCount === 0) return;

  const showP = directionDisplay === 'BOTH' || directionDisplay === 'PENDORONG';
  const showD = directionDisplay === 'BOTH' || directionDisplay === 'PENAHAN';
  const sideColsCount = metricDisplay === 'BOTH' ? 4 : 3; // No, Komoditas, [Inf], [Andil]
  const blockColsCount = sideColsCount * ((showP ? 1 : 0) + (showD ? 1 : 0));

  const rowBanner: string[] = [];
  const rowDirection: string[] = [];
  const rowSubHeader: string[] = [];
  const merges: XLSX.Range[] = [];

  blocks.forEach((b, bIdx) => {
    const startCol = bIdx * blockColsCount;
    rowBanner.push(b.bannerLabel, ...Array(blockColsCount - 1).fill(''));
    if (blockColsCount > 1) {
      merges.push({
        s: { r: 3, c: startCol },
        e: { r: 3, c: startCol + blockColsCount - 1 },
      });
    }

    let dirCursor = startCol;
    const pushSideSubHeaders = () => {
      rowSubHeader.push('No', 'Komoditas');
      if (metricDisplay === 'INFLASI' || metricDisplay === 'BOTH') {
        rowSubHeader.push('Inf (%)');
      }
      if (metricDisplay === 'ANDIL' || metricDisplay === 'BOTH') {
        rowSubHeader.push('Andil');
      }
    };

    if (showP) {
      rowDirection.push('Pendorong Inflasi', ...Array(sideColsCount - 1).fill(''));
      merges.push({
        s: { r: 4, c: dirCursor },
        e: { r: 4, c: dirCursor + sideColsCount - 1 },
      });
      dirCursor += sideColsCount;
      pushSideSubHeaders();
    }

    if (showD) {
      rowDirection.push('Penahan Inflasi', ...Array(sideColsCount - 1).fill(''));
      merges.push({
        s: { r: 4, c: dirCursor },
        e: { r: 4, c: dirCursor + sideColsCount - 1 },
      });
      pushSideSubHeaders();
    }
  });

  const dataRows: Array<Array<string | number>> = [];
  for (let i = 0; i < rowCount; i++) {
    const line: Array<string | number> = [];
    blocks.forEach((b) => {
      if (showP) {
        const p = b.pendorong[i];
        line.push(p ? p.rank : '', p ? p.namaKomoditas : '');
        if (metricDisplay === 'INFLASI' || metricDisplay === 'BOTH') {
          line.push(p && p.infNum !== null ? Number(p.infNum.toFixed(2)) : '');
        }
        if (metricDisplay === 'ANDIL' || metricDisplay === 'BOTH') {
          line.push(p && p.andilNum !== null ? Number(p.andilNum.toFixed(4)) : '');
        }
      }

      if (showD) {
        const d = b.penahan[i];
        line.push(d ? d.rank : '', d ? d.namaKomoditas : '');
        if (metricDisplay === 'INFLASI' || metricDisplay === 'BOTH') {
          line.push(d && d.infNum !== null ? Number(d.infNum.toFixed(2)) : '');
        }
        if (metricDisplay === 'ANDIL' || metricDisplay === 'BOTH') {
          line.push(d && d.andilNum !== null ? Number(d.andilNum.toFixed(4)) : '');
        }
      }
    });
    dataRows.push(line);
  }

  const aoa: unknown[][] = [
    [title],
    [subtitle],
    [],
    rowBanner,
    rowDirection,
    rowSubHeader,
    ...dataRows,
  ];

  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.aoa_to_sheet(aoa);
  ws['!merges'] = merges;

  for (let rIdx = 0; rIdx < dataRows.length; rIdx++) {
    const excelRow = 6 + rIdx;
    const row = dataRows[rIdx];
    for (let cIdx = 0; cIdx < row.length; cIdx++) {
      const val = row[cIdx];
      if (typeof val !== 'number' || !Number.isFinite(val)) continue;
      const addr = XLSX.utils.encode_cell({ r: excelRow, c: cIdx });
      const cell = ws[addr];
      if (!cell) continue;
      const subH = (rowSubHeader[cIdx] ?? '').toLowerCase();
      cell.t = 'n';
      cell.z = subH === 'no' ? '#,##0' : subH === 'andil' ? '#,##0.0000' : '#,##0.00';
    }
  }

  ws['!cols'] = rowSubHeader.map((h) => {
    const lower = h.toLowerCase();
    if (lower === 'no') return { wch: 6 };
    if (lower === 'komoditas') return { wch: 24 };
    return { wch: 12 };
  });

  const safeSheet = sheetName.replace(/[\\/?*[\]]/g, '').slice(0, 31) || 'Paparan';
  XLSX.utils.book_append_sheet(wb, ws, safeSheet);
  const safeFile = fileName.endsWith('.xlsx') ? fileName : `${fileName}.xlsx`;
  XLSX.writeFile(wb, safeFile);
}

export function downloadPaparanMultiIndicatorPng(params: {
  fileName: string;
  title: string;
  subtitle?: string;
  blocks: PaparanIndicatorBlock[];
  metricDisplay: 'ANDIL' | 'INFLASI' | 'BOTH';
  directionDisplay?: PaparanDirectionDisplay;
  highlightKelompok?: boolean;
  rowCount: number;
  footerNote?: string;
  appearance?: ExportAppearanceOptions;
}): void {
  const {
    fileName,
    title,
    subtitle,
    blocks,
    metricDisplay,
    directionDisplay = 'BOTH',
    highlightKelompok = true,
    rowCount,
    footerNote = 'Sumber: Monitoring Inflasi IHK Kalbar (6100) — Dihasilkan siap paparan',
    appearance,
  } = params;

  if (blocks.length === 0 || rowCount === 0) return;

  const showP = directionDisplay === 'BOTH' || directionDisplay === 'PENDORONG';
  const showD = directionDisplay === 'BOTH' || directionDisplay === 'PENAHAN';

  const measureCanvas = document.createElement('canvas');
  const mCtx = measureCanvas.getContext('2d');
  if (!mCtx) return;

  const uiFont = appearance?.uiFont || DEFAULT_UI_FONT;
  const monoFont = appearance?.monoFont || DEFAULT_MONO_FONT;
  const bodyFs = Math.max(9, Math.min(18, appearance?.bodyFontSize ?? 11.5));
  const titleFs = Math.max(12, Math.min(24, (appearance?.titleFontSize ?? 14) + 1));
  const smallFs = Math.max(8, Math.min(15, appearance?.smallFontSize ?? 10.5));
  const fitMode = appearance?.columnFitMode ?? 'auto';
  const hPad = fitMode === 'compact' ? 10 : fitMode === 'relaxed' ? 22 : 14;
  const customColors = appearance?.customHighlights;

  type SideColumnDef = {
    type: 'no' | 'nama' | 'inf' | 'andil';
    label: string;
    align: 'left' | 'center' | 'right';
    width: number;
  };

  const buildSideColumns = (items: PaparanSideItem[]): SideColumnDef[] => {
    mCtx.font = `700 ${bodyFs}px ${uiFont}`;
    let noW = mCtx.measureText('No').width + hPad;
    items.forEach((it) => {
      mCtx.font = `500 ${bodyFs}px ${monoFont}`;
      const w = mCtx.measureText(String(it.rank)).width + hPad;
      if (w > noW) noW = w;
    });

    const nameColCap = fitMode === 'compact' ? 132 : fitMode === 'relaxed' ? 195 : 158;
    mCtx.font = `700 ${bodyFs}px ${uiFont}`;
    let nameW = mCtx.measureText('Komoditas').width + hPad + 6;
    mCtx.font = `600 ${bodyFs}px ${uiFont}`;
    items.forEach((it) => {
      const w = mCtx.measureText(it.namaKomoditas).width + hPad + 6;
      if (w > nameW) nameW = w;
    });
    const finalNameW = Math.min(Math.ceil(nameW), nameColCap);

    mCtx.font = `700 ${bodyFs}px ${uiFont}`;
    let infW = mCtx.measureText('Inf (%)').width + hPad;
    let andilW = mCtx.measureText('Andil').width + hPad;
    mCtx.font = `500 ${bodyFs}px ${monoFont}`;
    items.forEach((it) => {
      const iw = mCtx.measureText(it.infText).width + hPad;
      if (iw > infW) infW = iw;
      const aw = mCtx.measureText(it.andilText).width + hPad;
      if (aw > andilW) andilW = aw;
    });

    const cols: SideColumnDef[] = [
      { type: 'no', label: 'No', align: 'center', width: Math.ceil(Math.max(24, noW)) },
      { type: 'nama', label: 'Komoditas', align: 'left', width: Math.ceil(finalNameW) },
    ];
    if (metricDisplay === 'INFLASI' || metricDisplay === 'BOTH') {
      cols.push({
        type: 'inf',
        label: 'Inf (%)',
        align: 'right',
        width: Math.ceil(Math.max(52, infW)),
      });
    }
    if (metricDisplay === 'ANDIL' || metricDisplay === 'BOTH') {
      cols.push({
        type: 'andil',
        label: 'Andil',
        align: 'right',
        width: Math.ceil(Math.max(58, andilW)),
      });
    }
    return cols;
  };

  const blockLayouts = blocks.map((b) => {
    const pCols = showP ? buildSideColumns(b.pendorong) : [];
    const dCols = showD ? buildSideColumns(b.penahan) : [];
    const pWidth = pCols.reduce((s, c) => s + c.width, 0);
    const dWidth = dCols.reduce((s, c) => s + c.width, 0);
    return {
      block: b,
      pCols,
      dCols,
      pWidth,
      dWidth,
      totalWidth: pWidth + dWidth,
    };
  });

  // Pre-wrap commodity names and compute dynamic row heights
  const lineH = Math.max(13, Math.round(bodyFs * 1.25));
  const baseRowH = Math.max(21, Math.round(bodyFs * 2.08));
  const vertPad = Math.max(7, Math.round(bodyFs * 0.65));

  const wrapBlockSideNames = (items: PaparanSideItem[], cols: SideColumnDef[]) => {
    const namaCol = cols.find((c) => c.type === 'nama');
    if (!namaCol) return items.map(() => []);
    const availW = namaCol.width - 14;
    return Array.from({ length: rowCount }, (_, rIdx) => {
      const it = items[rIdx];
      if (!it || !it.namaKomoditas) return [];
      const hl = highlightKelompok
        ? getKelompokHighlight(it.kelompokKode, undefined, customColors)
        : null;
      mCtx.font = `${hl ? '600' : '500'} ${bodyFs}px ${uiFont}`;
      return wrapCanvasTextLines(mCtx, it.namaKomoditas, availW);
    });
  };

  const wrappedBlockNames = blockLayouts.map((bl) => ({
    pLines: showP ? wrapBlockSideNames(bl.block.pendorong, bl.pCols) : [],
    dLines: showD ? wrapBlockSideNames(bl.block.penahan, bl.dCols) : [],
  }));

  const rowHeights: number[] = Array.from({ length: rowCount }, (_, rIdx) => {
    let maxLines = 1;
    wrappedBlockNames.forEach((wb) => {
      const pl = wb.pLines[rIdx]?.length ?? 0;
      const dl = wb.dLines[rIdx]?.length ?? 0;
      if (pl > maxLines) maxLines = pl;
      if (dl > maxLines) maxLines = dl;
    });
    return Math.max(baseRowH, maxLines * lineH + vertPad);
  });

  const rowYOffsets: number[] = [];
  let accRowY = 0;
  for (const rh of rowHeights) {
    rowYOffsets.push(accRowY);
    accRowY += rh;
  }
  const bodyTotalH = accRowY;

  // Determine used kelompok highlights for legend
  const usedKelompokSet = new Set<string>();
  if (highlightKelompok) {
    blocks.forEach((b) => {
      if (showP) {
        b.pendorong.forEach((it) => {
          const hl = getKelompokHighlight(it.kelompokKode, undefined, customColors);
          if (hl) usedKelompokSet.add(hl.kode);
        });
      }
      if (showD) {
        b.penahan.forEach((it) => {
          const hl = getKelompokHighlight(it.kelompokKode, undefined, customColors);
          if (hl) usedKelompokSet.add(hl.kode);
        });
      }
    });
  }
  const usedKelompokList = KELOMPOK_HIGHLIGHT_LIST.filter((k) => usedKelompokSet.has(k.kode)).map(
    (k) => getKelompokHighlight(k.kode, undefined, customColors) ?? k
  );

  const tableW = blockLayouts.reduce((s, bl) => s + bl.totalWidth, 0);
  const padX = 24;
  const titleH = subtitle ? Math.max(54, titleFs + bodyFs + 28) : Math.max(38, titleFs + 24);
  const lvl1H = Math.max(24, Math.round(bodyFs * 2.25));
  const lvl2H = Math.max(22, Math.round(bodyFs * 2.05));
  const lvl3H = Math.max(22, Math.round(bodyFs * 2.05));
  const headerTotalH = lvl1H + lvl2H + lvl3H;
  const totalW = Math.max(tableW + padX * 2, 520);

  // Compute wrapped legend rows
  const legendItemsWithWidth = usedKelompokList.map((k) => {
    mCtx.font = `600 ${smallFs}px ${uiFont}`;
    const w = 16 + mCtx.measureText(k.shortLabel).width + 16;
    return { style: k, w };
  });
  const legendRows: Array<typeof legendItemsWithWidth> = [];
  if (legendItemsWithWidth.length > 0) {
    let curRow: typeof legendItemsWithWidth = [];
    let curW = 0;
    const maxLegendW = totalW - padX * 2;
    legendItemsWithWidth.forEach((item) => {
      if (curW + item.w > maxLegendW && curRow.length > 0) {
        legendRows.push(curRow);
        curRow = [item];
        curW = item.w;
      } else {
        curRow.push(item);
        curW += item.w;
      }
    });
    if (curRow.length > 0) legendRows.push(curRow);
  }
  const legendH = legendRows.length > 0 ? 18 + legendRows.length * 20 : 0;
  const footerH = 28;

  const totalH = titleH + headerTotalH + bodyTotalH + legendH + footerH;
  const scale = totalH > 5600 ? 1.25 : totalH > 3200 ? 1.5 : 2;

  const canvas = document.createElement('canvas');
  canvas.width = Math.round(totalW * scale);
  canvas.height = Math.round(totalH * scale);
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  ctx.scale(scale, scale);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, totalW, totalH);

  // Title & subtitle
  ctx.fillStyle = '#0f172a';
  ctx.font = `700 ${titleFs}px ${uiFont}`;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.fillText(title, padX, 20);
  if (subtitle) {
    ctx.fillStyle = '#475569';
    ctx.font = `500 ${bodyFs}px ${uiFont}`;
    ctx.fillText(subtitle, padX, 40);
  }

  const tableTop = titleH;
  let curBlockX = padX;

  blockLayouts.forEach((bl, bIdx) => {
    const { block, pCols, dCols, pWidth, dWidth, totalWidth } = bl;
    const wrappedSideNames = wrappedBlockNames[bIdx];

    // Level 1: Region (indicator) banner
    ctx.fillStyle = block.bannerBgColor;
    ctx.fillRect(curBlockX, tableTop, totalWidth, lvl1H);
    ctx.strokeStyle = '#94a3b8';
    ctx.lineWidth = 1;
    ctx.strokeRect(curBlockX, tableTop, totalWidth, lvl1H);

    ctx.fillStyle = block.bannerTextColor;
    ctx.font = `700 ${bodyFs}px ${uiFont}`;
    ctx.textAlign = 'center';
    ctx.fillText(block.bannerLabel, curBlockX + totalWidth / 2, tableTop + lvl1H / 2);

    // Level 2: Pendorong Inflasi | Penahan Inflasi
    const y2 = tableTop + lvl1H;
    if (showP) {
      ctx.fillStyle = '#ffc000';
      ctx.fillRect(curBlockX, y2, pWidth, lvl2H);
      ctx.strokeStyle = '#cbd5e1';
      ctx.strokeRect(curBlockX, y2, pWidth, lvl2H);
      ctx.fillStyle = '#0f172a';
      ctx.font = `700 ${bodyFs}px ${uiFont}`;
      ctx.fillText('Pendorong Inflasi', curBlockX + pWidth / 2, y2 + lvl2H / 2);
    }

    if (showD) {
      ctx.fillStyle = '#ffe699';
      ctx.fillRect(curBlockX + pWidth, y2, dWidth, lvl2H);
      ctx.strokeStyle = '#cbd5e1';
      ctx.strokeRect(curBlockX + pWidth, y2, dWidth, lvl2H);
      ctx.fillStyle = '#0f172a';
      ctx.font = `700 ${bodyFs}px ${uiFont}`;
      ctx.fillText('Penahan Inflasi', curBlockX + pWidth + dWidth / 2, y2 + lvl2H / 2);
    }

    // Level 3: Subheaders & Data
    const y3 = y2 + lvl2H;
    const drawSide = (
      sideStartX: number,
      cols: SideColumnDef[],
      items: PaparanSideItem[],
      nameLinesByRow: string[][]
    ) => {
      let colX = sideStartX;
      cols.forEach((c) => {
        ctx.fillStyle =
          c.type === 'no'
            ? '#fce4d6'
            : c.type === 'nama'
            ? '#f8cbad'
            : c.type === 'inf'
            ? '#e2efda'
            : '#d9e1f2';
        ctx.fillRect(colX, y3, c.width, lvl3H);
        ctx.strokeStyle = '#cbd5e1';
        ctx.lineWidth = 1;
        ctx.strokeRect(colX, y3, c.width, lvl3H);

        ctx.fillStyle = '#0f172a';
        ctx.font = `700 ${bodyFs}px ${uiFont}`;
        ctx.textAlign = 'center';
        ctx.fillText(c.label, colX + c.width / 2, y3 + lvl3H / 2);
        colX += c.width;
      });

      for (let rIdx = 0; rIdx < rowCount; rIdx++) {
        const yRow = tableTop + headerTotalH + rowYOffsets[rIdx];
        const rHeight = rowHeights[rIdx];
        const item = items[rIdx];
        const hl =
          highlightKelompok && item
            ? getKelompokHighlight(item.kelompokKode, undefined, customColors)
            : null;

        let cellX = sideStartX;
        cols.forEach((c) => {
          const isNameCell = c.type === 'nama' && Boolean(hl);
          ctx.fillStyle = isNameCell && hl ? hl.bgColor : '#ffffff';
          ctx.fillRect(cellX, yRow, c.width, rHeight);

          if (isNameCell && hl) {
            ctx.fillStyle = hl.accentColor;
            ctx.fillRect(cellX, yRow, 3, rHeight);
          }

          ctx.strokeStyle = '#e2e8f0';
          ctx.lineWidth = 0.8;
          ctx.strokeRect(cellX, yRow, c.width, rHeight);

          if (item) {
            if (c.type === 'nama') {
              ctx.fillStyle = isNameCell && hl ? getContrastTextColor(hl.bgColor) : '#0f172a';
              ctx.font = `${isNameCell ? '600' : '500'} ${bodyFs}px ${uiFont}`;
              ctx.textAlign = 'left';
              const textX = cellX + (isNameCell ? 8 : 6);
              const lines = nameLinesByRow[rIdx] ?? [item.namaKomoditas];
              if (lines.length <= 1) {
                ctx.fillText(lines[0] ?? item.namaKomoditas, textX, yRow + rHeight / 2);
              } else {
                const totalTextH = lines.length * lineH;
                const firstLineY = yRow + (rHeight - totalTextH) / 2 + lineH / 2;
                lines.forEach((ln, lIdx) => {
                  ctx.fillText(ln, textX, firstLineY + lIdx * lineH);
                });
              }
            } else {
              let txt = '';
              if (c.type === 'no') {
                txt = String(item.rank);
                ctx.fillStyle = '#475569';
              } else if (c.type === 'inf') {
                txt = item.infText;
                ctx.fillStyle = '#0f172a';
              } else {
                txt = item.andilText;
                ctx.fillStyle = '#0f172a';
              }
              ctx.font = `500 ${bodyFs}px ${monoFont}`;
              ctx.textAlign = c.align;
              const textX =
                c.align === 'center' ? cellX + c.width / 2 : cellX + c.width - 6;
              ctx.fillText(txt, textX, yRow + rHeight / 2, c.width - 10);
            }
          }
          cellX += c.width;
        });
      }
    };

    if (showP) drawSide(curBlockX, pCols, block.pendorong, wrappedSideNames.pLines);
    if (showD) drawSide(curBlockX + pWidth, dCols, block.penahan, wrappedSideNames.dLines);

    // Subtle divider between Pendorong & Penahan when both are shown
    if (showP && showD) {
      ctx.strokeStyle = '#64748b';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(curBlockX + pWidth, y2);
      ctx.lineTo(curBlockX + pWidth, tableTop + headerTotalH + bodyTotalH);
      ctx.stroke();
    }

    // Strong divider between indicator blocks
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(curBlockX + totalWidth, tableTop);
    ctx.lineTo(curBlockX + totalWidth, tableTop + headerTotalH + bodyTotalH);
    ctx.stroke();

    curBlockX += totalWidth;
  });

  // Outer border
  ctx.strokeStyle = '#334155';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(padX, tableTop, tableW, headerTotalH + bodyTotalH);

  // Legend Strip for Kelompok Pengeluaran
  if (legendRows.length > 0) {
    let ly = tableTop + headerTotalH + bodyTotalH + 14;
    ctx.fillStyle = '#475569';
    ctx.font = `700 ${smallFs}px ${uiFont}`;
    ctx.textAlign = 'left';
    ctx.fillText('Highlight Kelompok Pengeluaran:', padX, ly);
    ly += 16;

    legendRows.forEach((lRow) => {
      let lx = padX;
      lRow.forEach(({ style, w }) => {
        ctx.fillStyle = style.bgColor;
        ctx.fillRect(lx, ly - 7, 11, 13);
        ctx.fillStyle = style.accentColor;
        ctx.fillRect(lx, ly - 7, 3, 13);
        ctx.strokeStyle = '#cbd5e1';
        ctx.lineWidth = 0.6;
        ctx.strokeRect(lx, ly - 7, 11, 13);

        ctx.fillStyle = '#334155';
        ctx.font = `600 ${smallFs}px ${uiFont}`;
        ctx.fillText(style.shortLabel, lx + 15, ly);
        lx += w;
      });
      ly += 20;
    });
  }

  // Footer
  ctx.fillStyle = '#64748b';
  ctx.font = `500 ${smallFs}px ${uiFont}`;
  ctx.textAlign = 'left';
  ctx.fillText(footerNote, padX, totalH - 12);

  const pngUrl = canvas.toDataURL('image/png');
  const a = document.createElement('a');
  a.href = pngUrl;
  a.download = fileName.endsWith('.png') ? fileName : `${fileName}.png`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}


