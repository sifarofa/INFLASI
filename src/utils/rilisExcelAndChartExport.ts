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
  const isIntegerCol = params.headers.map((h) => integerHeaderPattern.test(h.trim()));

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
      cell.z = isIntegerCol[cIdx] && Number.isInteger(val) ? '#,##0' : '#,##0.00';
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

/**
 * High-DPI PNG exporter for SVG charts (renders title, subtitle, SVG chart, and footer onto 2.5x canvas).
 */
export async function downloadSvgChartAsPng(params: {
  svgElement: SVGSVGElement | null;
  fileName: string;
  title: string;
  subtitle?: string;
  omitHeader?: boolean;
}): Promise<void> {
  const { svgElement, fileName, title, subtitle, omitHeader = false } = params;
  if (!svgElement) return;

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
      ctx.font = '700 17px "Plus Jakarta Sans", -apple-system, BlinkMacSystemFont, sans-serif';
      ctx.fillText(title, padX, 32);

      if (subtitle) {
        ctx.fillStyle = '#475569';
        ctx.font = '500 12px "Plus Jakarta Sans", -apple-system, BlinkMacSystemFont, sans-serif';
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
    ctx.font = '500 10.5px "Plus Jakarta Sans", -apple-system, BlinkMacSystemFont, sans-serif';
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
}): Promise<void> {
  const { containerElement, fileName, title, subtitle } = params;
  if (!containerElement) return;
  const svgEl =
    (containerElement.querySelector('svg.recharts-surface') as SVGSVGElement | null) ??
    (containerElement.querySelector('svg') as SVGSVGElement | null);
  await downloadSvgChartAsPng({
    svgElement: svgEl,
    fileName,
    title,
    subtitle,
  });
}

export interface PngTableColumn {
  key: string;
  codeLabel?: string;
  label: string;
  align: 'left' | 'center' | 'right';
  minWidth?: number;
  highlightHeader?: boolean;
}

export interface PngTableCell {
  text: string;
  color?: string;
  bgColor?: string;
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
  } = params;

  if (columns.length === 0) return;

  const measureCanvas = document.createElement('canvas');
  const mCtx = measureCanvas.getContext('2d');
  if (!mCtx) return;

  const uiFont = '"Plus Jakarta Sans", -apple-system, BlinkMacSystemFont, sans-serif';
  const monoFont = '"JetBrains Mono", ui-monospace, SFMono-Regular, monospace';

  // Compute exact width per column
  const colWidths = columns.map((col, colIdx) => {
    let maxW = col.minWidth ?? 96;

    mCtx.font = `700 11.5px ${uiFont}`;
    const labelW = mCtx.measureText(col.label).width + 24;
    if (labelW > maxW) maxW = labelW;

    if (col.codeLabel) {
      mCtx.font = `700 11.5px ${monoFont}`;
      const codeW = mCtx.measureText(col.codeLabel).width + 24;
      if (codeW > maxW) maxW = codeW;
    }

    for (const row of rows) {
      const cell = row.cells[colIdx];
      if (!cell || !cell.text) continue;
      mCtx.font = `${cell.bold ? '700' : '500'} 11.5px ${cell.mono ? monoFont : uiFont}`;
      const cellW = mCtx.measureText(cell.text).width + 22;
      if (cellW > maxW) maxW = cellW;
    }

    return Math.min(Math.ceil(maxW), 340);
  });

  const tableW = colWidths.reduce((s, w) => s + w, 0);
  const padX = 28;
  const titleH = subtitle ? 64 : 44;
  const hasMultiGroups = Boolean(groupHeaders && groupHeaders.length > 0);
  const hasSingleGroup =
    !hasMultiGroups && Boolean(groupHeader && groupHeader.startColIndex < columns.length);
  const hasGroup = hasMultiGroups || hasSingleGroup;
  const groupRowH = hasGroup ? 28 : 0;
  const colHeaderH = columns.some((c) => c.codeLabel) ? 42 : 34;
  const headerTotalH = groupRowH + colHeaderH;
  const rowH = 26;
  const footerH = 30;

  const totalW = Math.max(tableW + padX * 2, 720);
  const totalH = titleH + headerTotalH + Math.max(1, rows.length) * rowH + footerH;
  const scale = 2;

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
  ctx.font = `700 16px ${uiFont}`;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.fillText(title, padX, 22);

  if (subtitle) {
    ctx.fillStyle = '#475569';
    ctx.font = `500 11.5px ${uiFont}`;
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
    const y = dataTop + rIdx * rowH;

    columns.forEach((col, cIdx) => {
      const cell = row.cells[cIdx] ?? { text: '' };
      const x = colX[cIdx];
      const w = colWidths[cIdx];

      ctx.fillStyle = cell.bgColor ?? '#ffffff';
      ctx.fillRect(x, y, w, rowH);

      ctx.strokeStyle = '#e2e8f0';
      ctx.lineWidth = 1;
      ctx.strokeRect(x, y, w, rowH);

      if (cell.text) {
        ctx.fillStyle = cell.color ?? '#0f172a';
        ctx.font = `${cell.bold ? '700' : '500'} 11.5px ${cell.mono ? monoFont : uiFont}`;
        ctx.textAlign = col.align;
        const textX = col.align === 'left' ? x + 10 : col.align === 'center' ? x + w / 2 : x + w - 10;
        ctx.fillText(cell.text, textX, y + rowH / 2, w - 16);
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
      ctx.lineTo(divX, dataTop + rows.length * rowH);
      ctx.stroke();
    });
  } else if (hasSingleGroup && groupHeader && groupHeader.startColIndex > 0) {
    const divX = colX[groupHeader.startColIndex];
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(divX, tableTop);
    ctx.lineTo(divX, dataTop + rows.length * rowH);
    ctx.stroke();
  }

  // Outer frame border
  ctx.strokeStyle = '#94a3b8';
  ctx.lineWidth = 1.2;
  ctx.strokeRect(startX, tableTop, tableW, headerTotalH + rows.length * rowH);

  // Footer
  ctx.fillStyle = '#64748b';
  ctx.font = `500 10.5px ${uiFont}`;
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

