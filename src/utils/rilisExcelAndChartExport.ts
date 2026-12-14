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
}): Promise<void> {
  const { svgElement, fileName, title, subtitle } = params;
  if (!svgElement) return;

  const rect = svgElement.getBoundingClientRect();
  const viewBox = svgElement.viewBox.baseVal;
  const svgWidth = viewBox && viewBox.width > 0 ? viewBox.width : rect.width || 900;
  const svgHeight = viewBox && viewBox.height > 0 ? viewBox.height : rect.height || 420;

  const scale = 2.5;
  const padX = 36;
  const headerH = subtitle ? 74 : 52;
  const footerH = 30;
  const canvasW = Math.round((svgWidth + padX * 2) * scale);
  const canvasH = Math.round((svgHeight + headerH + footerH) * scale);

  const clonedSvg = svgElement.cloneNode(true) as SVGSVGElement;
  clonedSvg.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  clonedSvg.setAttribute('width', String(svgWidth));
  clonedSvg.setAttribute('height', String(svgHeight));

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
