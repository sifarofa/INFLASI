/**
 * Zero-dependency standards-compliant PDF 1.4 generator that embeds
 * an HTMLCanvasElement as a crisp high-resolution full-bleed JPEG page.
 */

export interface CanvasPdfOptions {
  pageWidthPt: number;
  pageHeightPt: number;
  title?: string;
  jpegQuality?: number;
  upscaleFactor?: number;
}

function dataUrlToBytes(dataUrl: string): Uint8Array {
  const base64 = dataUrl.split(',')[1] ?? '';
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function escapePdfString(value: string): string {
  return value.replace(/[^\x20-\x7E]/g, ' ').replace(/([()\\])/g, '\\$1');
}

function concatChunks(chunks: Uint8Array[]): Uint8Array {
  let total = 0;
  for (const c of chunks) total += c.length;
  const out = new Uint8Array(total);
  let offset = 0;
  for (const c of chunks) {
    out.set(c, offset);
    offset += c.length;
  }
  return out;
}

export function canvasToPdfBlob(
  sourceCanvas: HTMLCanvasElement,
  options: CanvasPdfOptions
): Blob {
  const encoder = new TextEncoder();
  const str = (s: string) => encoder.encode(s);

  const scale = options.upscaleFactor ?? 1.5;
  const maxDim = 3200;
  const effectiveScale = Math.min(
    scale,
    maxDim / Math.max(sourceCanvas.width, sourceCanvas.height, 1)
  );
  const pxW = Math.max(1, Math.round(sourceCanvas.width * effectiveScale));
  const pxH = Math.max(1, Math.round(sourceCanvas.height * effectiveScale));

  const renderCanvas = document.createElement('canvas');
  renderCanvas.width = pxW;
  renderCanvas.height = pxH;
  const rctx = renderCanvas.getContext('2d');
  if (rctx) {
    rctx.fillStyle = '#ffffff';
    rctx.fillRect(0, 0, pxW, pxH);
    rctx.imageSmoothingEnabled = true;
    rctx.imageSmoothingQuality = 'high';
    rctx.drawImage(sourceCanvas, 0, 0, pxW, pxH);
  }

  const jpegBytes = dataUrlToBytes(
    renderCanvas.toDataURL('image/jpeg', options.jpegQuality ?? 0.95)
  );

  // Fit canvas image cleanly inside target page preserving aspect ratio (no stretching)
  const pageW = options.pageWidthPt;
  const pageH = options.pageHeightPt;
  const imgAspect = pxW / pxH;
  const pageAspect = pageW / pageH;
  let drawW = pageW;
  let drawH = pageH;
  if (imgAspect > pageAspect) {
    drawH = pageW / imgAspect;
  } else {
    drawW = pageH * imgAspect;
  }
  const drawX = (pageW - drawW) / 2;
  const drawY = (pageH - drawH) / 2;

  const contentStream = `q\n${drawW.toFixed(2)} 0 0 ${drawH.toFixed(2)} ${drawX.toFixed(
    2
  )} ${drawY.toFixed(2)} cm\n/Im0 Do\nQ\n`;
  const contentBytes = str(contentStream);

  const chunks: Uint8Array[] = [];
  const offsets: number[] = [0]; // object 0 is unused
  let bytePos = 0;

  const push = (bytes: Uint8Array) => {
    chunks.push(bytes);
    bytePos += bytes.length;
  };

  // PDF Header + binary marker bytes
  push(new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x34, 0x0a, 0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a]));

  // Obj 1: Catalog
  offsets.push(bytePos);
  push(str('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n'));

  // Obj 2: Pages
  offsets.push(bytePos);
  push(str('2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n'));

  // Obj 3: Page
  offsets.push(bytePos);
  push(
    str(
      `3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageW.toFixed(2)} ${pageH.toFixed(
        2
      )}] /Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>\nendobj\n`
    )
  );

  // Obj 4: JPEG Image XObject
  offsets.push(bytePos);
  push(
    str(
      `4 0 obj\n<< /Type /XObject /Subtype /Image /Width ${pxW} /Height ${pxH} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpegBytes.length} >>\nstream\n`
    )
  );
  push(jpegBytes);
  push(str('\nendstream\nendobj\n'));

  // Obj 5: Content stream
  offsets.push(bytePos);
  push(str(`5 0 obj\n<< /Length ${contentBytes.length} >>\nstream\n`));
  push(contentBytes);
  push(str('endstream\nendobj\n'));

  // Obj 6: Info dictionary
  const titleText = escapePdfString(options.title || 'Infografis BRS');
  offsets.push(bytePos);
  push(str(`6 0 obj\n<< /Title (${titleText}) >>\nendobj\n`));

  // xref table
  const xrefPos = bytePos;
  push(str(`xref\n0 ${offsets.length}\n0000000000 65535 f \n`));
  for (let i = 1; i < offsets.length; i++) {
    push(str(`${String(offsets[i]).padStart(10, '0')} 00000 n \n`));
  }

  push(
    str(
      `trailer\n<< /Size ${offsets.length} /Root 1 0 R /Info 6 0 R >>\nstartxref\n${xrefPos}\n%%EOF\n`
    )
  );

  return new Blob([concatChunks(chunks).buffer as ArrayBuffer], {
    type: 'application/pdf',
  });
}

export function downloadCanvasAsPdf(
  canvas: HTMLCanvasElement,
  fileName: string,
  options: CanvasPdfOptions
): void {
  const blob = canvasToPdfBlob(canvas, options);
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName.endsWith('.pdf') ? fileName : `${fileName}.pdf`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
