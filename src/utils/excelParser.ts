import * as XLSX from 'xlsx';
import type {
  CommodityInputRow,
  HierarchyNodeMeta,
  KabKotaCode,
  MappingChangePreview,
  ParsedValueRow,
  PeriodSelection,
  RespondentCommoditySummary,
  RespondentFrequency,
  RespondentPriceObservation,
  RespondentRHDataset,
  UnmatchedUploadRow,
  UploadFileKind,
  UploadMappingResult,
} from '../types/inflasi';

export function normalizeName(name: string): string {
  return String(name ?? '')
    .toUpperCase()
    .replace(/\s+/g, ' ')
    .replace(/\s*\/\s*/g, '/')
    .trim();
}

export function normalizeCommodityCode(raw: string | number): string {
  const cleaned = String(raw ?? '').trim().replace(/\.0+$/, '');
  if (!cleaned) return '';
  if (/^\d+$/.test(cleaned)) {
    if (cleaned.length === 6 || cleaned.length === 7) {
      return cleaned.padStart(7, '0');
    }
  }
  return cleaned;
}

function normalizeRegionCodeCell(raw: unknown): string {
  const cleaned = String(raw ?? '').trim().replace(/\.0+$/, '');
  if (!cleaned) return '';
  if (/^\d+$/.test(cleaned)) {
    return cleaned;
  }
  return cleaned.toUpperCase();
}

export function parseFlexibleNumber(raw: unknown): number | null {
  if (typeof raw === 'number') {
    return Number.isFinite(raw) ? raw : null;
  }
  let s = String(raw ?? '')
    .replace(/\u00A0/g, ' ')
    .trim();
  if (!s || s === '-' || s === '—' || s === 'N/A' || s.toLowerCase() === 'nan') return null;

  // Strip % suffix if present
  if (s.endsWith('%')) {
    s = s.slice(0, -1).trim();
  }

  // Accounting negative "(123.45)" -> "-123.45"
  let isAccountingNeg = false;
  if (s.startsWith('(') && s.endsWith(')')) {
    isAccountingNeg = true;
    s = s.slice(1, -1).trim();
  }

  // Remove internal whitespace (e.g., "1 234.56")
  s = s.replace(/\s+/g, '');
  if (!s) return null;

  const applySign = (n: number): number | null => {
    if (!Number.isFinite(n)) return null;
    return isAccountingNeg ? -Math.abs(n) : n;
  };

  // Leading dot with optional sign: ".17", "-.17"
  if (/^-?\.\d+$/.test(s)) {
    const normalized = s.startsWith('-.') ? `-0${s.slice(1)}` : `0${s}`;
    return applySign(Number(normalized));
  }
  // Leading comma with optional sign: ",17", "-,17"
  if (/^-?,\d+$/.test(s)) {
    const normalized = s.startsWith('-,') ? `-0.${s.slice(2)}` : `0.${s.slice(1)}`;
    return applySign(Number(normalized));
  }
  // Standard JS number / scientific notation with dot
  if (/^-?\d+(\.\d+)?([eE][+-]?\d+)?$/.test(s)) {
    return applySign(Number(s));
  }
  // Scientific notation with comma decimal: "2,2127E+12"
  if (/^-?\d+(,\d+)?[eE][+-]?\d+$/.test(s)) {
    return applySign(Number(s.replace(',', '.')));
  }
  // English thousand commas with dot decimal: 2,212,703,889,314.46
  if (/^-?\d{1,3}(,\d{3})+(\.\d+)?$/.test(s)) {
    return applySign(Number(s.replace(/,/g, '')));
  }
  // Indonesian thousand dots with optional comma decimal: 2.212.703,46
  if (/^-?\d{1,3}(\.\d{3})+(,\d+)?$/.test(s)) {
    return applySign(Number(s.replace(/\./g, '').replace(',', '.')));
  }
  // Comma decimal fallback: 100,45
  if (/^-?\d+,\d+$/.test(s)) {
    return applySign(Number(s.replace(',', '.')));
  }

  const fallback = Number(s.replace(/,/g, ''));
  return Number.isFinite(fallback) ? applySign(fallback) : null;
}

function splitCsvLine(line: string, delimiter: string): string[] {
  const result: string[] = [];
  let current = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === delimiter && !inQuotes) {
      result.push(current);
      current = '';
    } else {
      current += ch;
    }
  }
  result.push(current);
  return result;
}

function normalizeHeaderCell(raw: unknown): string {
  return String(raw ?? '')
    .replace(/[\uFEFF\u200B-\u200D\u00A0]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

function detectCsvDelimiter(cleanText: string): string {
  const nonEmptyLines = cleanText
    .split(/\r?\n|\r/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0)
    .slice(0, 40);

  if (nonEmptyLines.length === 0) return ';';

  const candidates = [';', ',', '\t', '|'];
  const headerKeywords = [
    'kode',
    'kd',
    'komoditas',
    'komoditi',
    'kelompok',
    'kel',
    'nk',
    'nk0',
    'rh',
    'relatif harga',
    'kota',
    'flag',
    'nama responden',
    'kualitas',
  ];

  let bestDelimiter = ';';
  let bestScore = -1;

  for (const delim of candidates) {
    const colCounts = nonEmptyLines.map((l) => splitCsvLine(l, delim).length);
    const maxCols = Math.max(...colCounts);
    if (maxCols < 2) continue;

    let keywordHits = 0;
    let consistentRows = 0;
    for (const line of nonEmptyLines) {
      const cells = splitCsvLine(line, delim);
      if (cells.length >= 2 && cells.length === maxCols) {
        consistentRows++;
      }
      for (const cell of cells) {
        const norm = normalizeHeaderCell(cell);
        if (headerKeywords.some((kw) => norm === kw || norm.startsWith(`${kw} `) || norm.startsWith(`${kw}=`))) {
          keywordHits++;
        }
      }
    }

    const score = keywordHits * 100 + consistentRows * 10 + maxCols;
    if (score > bestScore) {
      bestScore = score;
      bestDelimiter = delim;
    }
  }

  return bestDelimiter;
}

function tryMatchHeaderInRow(
  row: string[],
  kind: UploadFileKind | 'RESPONDENT'
): number {
  const hasCode = row.some((h) => isCodeHeader(h));
  const hasName = row.some((h) => isNameHeader(h));
  if (kind === 'RESPONDENT') {
    return hasCode && row.includes('nama responden') ? 3 : 0;
  }
  const hasValue =
    kind === 'NK0'
      ? row.some((h) => isNk0Header(h))
      : kind === 'NK_PREV'
      ? row.some((h) => isNkPrevHeader(h))
      : row.some((h) => isRhCurrentHeader(h));

  if ((hasCode || hasName) && hasValue) return 3;
  if (hasValue) return 2;
  if (hasCode && hasName) return 1;
  return 0;
}

function colIndexToLetter(colIdx: number): string {
  let n = colIdx;
  let s = '';
  while (n >= 0) {
    s = String.fromCharCode((n % 26) + 65) + s;
    n = Math.floor(n / 26) - 1;
  }
  return s;
}

function scoreSheetForHint(
  sheetRows: unknown[][],
  hint: UploadFileKind | 'RESPONDENT'
): number {
  const limit = Math.min(sheetRows.length, 200);
  let best = 0;
  for (let i = 0; i < limit; i++) {
    const normalized = (sheetRows[i] ?? []).map(normalizeHeaderCell);
    const s = tryMatchHeaderInRow(normalized, hint);
    if (s === 3) return 3;
    if (s > best) best = s;
    // Also check 2-row merged header
    if (i + 1 < limit) {
      const nextNorm = (sheetRows[i + 1] ?? []).map(normalizeHeaderCell);
      const maxLen = Math.max(normalized.length, nextNorm.length);
      const merged: string[] = [];
      for (let c = 0; c < maxLen; c++) {
        const a = normalized[c] ?? '';
        const b = nextNorm[c] ?? '';
        merged.push(a && b ? `${a} ${b}` : a || b);
      }
      const sMerged = tryMatchHeaderInRow(merged, hint);
      if (sMerged === 3) return 3;
      if (sMerged > best) best = sMerged;
    }
  }
  return best;
}

function parseDelimitedText(textContent: string): unknown[][] {
  const cleanText = textContent.replace(/^\uFEFF/, '');
  const lines = cleanText.split(/\r?\n|\r/).filter((line) => line.length > 0);
  // Handle BPS quoted-tab lines if present
  if (lines.length > 0 && lines[0].startsWith('"') && lines[0].includes('\t')) {
    return lines.map((rawLine) => {
      let line = rawLine.trim();
      if (line.endsWith(',')) line = line.slice(0, -1).trim();
      if (line.startsWith('"') && line.endsWith('"') && line.length >= 2) {
        line = line.slice(1, -1);
      }
      return line.split('\t').map((cell) => cell.replace(/""/g, '"').trim());
    });
  }

  const delimiter = detectCsvDelimiter(cleanText);
  return lines.map((line) => splitCsvLine(line, delimiter));
}

function getSheetStartColOffset(sheet: XLSX.WorkSheet): number {
  const ref = sheet['!ref'];
  if (!ref) return 0;
  try {
    return XLSX.utils.decode_range(ref).s.c;
  } catch {
    return 0;
  }
}

function padRowsWithStartCol(rows: unknown[][], startCol: number): unknown[][] {
  if (startCol <= 0) return rows;
  const pad = Array.from({ length: startCol }, () => '');
  return rows.map((r) => [...pad, ...(r ?? [])]);
}

function isLikelyPlainTextBuffer(bytes: Uint8Array): boolean {
  if (bytes.length < 4) return false;
  // ZIP (.xlsx) magic: PK\x03\x04
  if (bytes[0] === 0x50 && bytes[1] === 0x4b) return false;
  // OLE2 (.xls) magic: D0 CF 11 E0
  if (bytes[0] === 0xd0 && bytes[1] === 0xcf && bytes[2] === 0x11 && bytes[3] === 0xe0) {
    return false;
  }
  const sampleLen = Math.min(bytes.length, 512);
  let textBytes = 0;
  let hasHtmlTag = false;
  for (let i = 0; i < sampleLen; i++) {
    const b = bytes[i];
    if (b === 0x09 || b === 0x0a || b === 0x0d || (b >= 0x20 && b <= 0x7e) || b >= 0xc0) {
      textBytes++;
    }
    if (b === 0x3c) hasHtmlTag = true; // '<'
  }
  if (hasHtmlTag && textBytes / sampleLen > 0.8) {
    // HTML table disguised as .xls — let SheetJS handle it
    const head = new TextDecoder('utf-8', { fatal: false })
      .decode(bytes.slice(0, sampleLen))
      .toLowerCase();
    if (head.includes('<table') || head.includes('<html') || head.includes('<tr') || head.includes('<?xml')) {
      return false;
    }
  }
  return textBytes / sampleLen > 0.9;
}

function isZipBuffer(bytes: Uint8Array): boolean {
  return bytes.length >= 4 && bytes[0] === 0x50 && bytes[1] === 0x4b;
}

function decodeXmlEntities(text: string): string {
  return text
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(parseInt(dec, 10)))
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&');
}

function stripXmlNamespaces(xml: string): string {
  // Turn <x:sst ...> -> <sst ...>, </x:t> -> </t>
  return xml.replace(/<(\/?)[A-Za-z_][\w.-]*:([A-Za-z_][\w.-]*)/g, '<$1$2');
}

interface ZipEntryMeta {
  name: string;
  method: number;
  compSize: number;
  localHeaderOffset: number;
}

function readZipCentralDirectory(bytes: Uint8Array): ZipEntryMeta[] {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  // Find EOCD signature 0x06054b50 from end of file (max comment size 65535)
  const minOffset = Math.max(0, bytes.length - 65557);
  let eocdOffset = -1;
  for (let i = bytes.length - 22; i >= minOffset; i--) {
    if (view.getUint32(i, true) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset === -1) return [];

  const totalEntries = view.getUint16(eocdOffset + 10, true);
  let cdOffset = view.getUint32(eocdOffset + 16, true);
  const decoder = new TextDecoder('utf-8', { fatal: false });
  const entries: ZipEntryMeta[] = [];

  for (let i = 0; i < totalEntries && cdOffset + 46 <= bytes.length; i++) {
    if (view.getUint32(cdOffset, true) !== 0x02014b50) break;
    const method = view.getUint16(cdOffset + 10, true);
    const compSize = view.getUint32(cdOffset + 20, true);
    const nameLen = view.getUint16(cdOffset + 28, true);
    const extraLen = view.getUint16(cdOffset + 30, true);
    const commentLen = view.getUint16(cdOffset + 32, true);
    const localHeaderOffset = view.getUint32(cdOffset + 42, true);
    const nameStart = cdOffset + 46;
    const nameEnd = Math.min(bytes.length, nameStart + nameLen);
    const name = decoder.decode(bytes.subarray(nameStart, nameEnd)).replace(/\\/g, '/');
    entries.push({ name, method, compSize, localHeaderOffset });
    cdOffset = nameStart + nameLen + extraLen + commentLen;
  }
  return entries;
}

async function inflateRawBytes(data: Uint8Array): Promise<Uint8Array> {
  if (typeof DecompressionStream === 'undefined') {
    throw new Error('DecompressionStream unavailable');
  }
  const ds = new DecompressionStream('deflate-raw');
  const writer = ds.writable.getWriter();
  const copy = new Uint8Array(data.byteLength);
  copy.set(data);
  void writer.write(copy).then(() => writer.close());
  const reader = ds.readable.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) {
      chunks.push(value);
      total += value.byteLength;
    }
  }
  const merged = new Uint8Array(total);
  let pos = 0;
  for (const ch of chunks) {
    merged.set(ch, pos);
    pos += ch.byteLength;
  }
  return merged;
}

async function readZipEntryText(bytes: Uint8Array, entry: ZipEntryMeta): Promise<string | null> {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const lh = entry.localHeaderOffset;
  if (lh + 30 > bytes.length || view.getUint32(lh, true) !== 0x04034b50) return null;
  const nameLen = view.getUint16(lh + 26, true);
  const extraLen = view.getUint16(lh + 28, true);
  const dataStart = lh + 30 + nameLen + extraLen;
  const dataEnd = Math.min(bytes.length, dataStart + entry.compSize);
  const payload = bytes.subarray(dataStart, dataEnd);

  let raw: Uint8Array;
  if (entry.method === 0) {
    raw = payload;
  } else if (entry.method === 8) {
    raw = await inflateRawBytes(payload);
  } else {
    return null;
  }
  return new TextDecoder('utf-8', { fatal: false }).decode(raw).replace(/^\uFEFF/, '');
}

function parseSharedStringsXml(xml: string): string[] {
  const clean = stripXmlNamespaces(xml);
  const strings: string[] = [];
  const siRegex = /<si(?:\s[^>]*)?>([\s\S]*?)<\/si>/gi;
  let siMatch: RegExpExecArray | null;
  while ((siMatch = siRegex.exec(clean)) !== null) {
    const inner = siMatch[1];
    // Skip phonetic guide <rPh> blocks
    const withoutPhonetic = inner.replace(/<rPh(?:\s[^>]*)?>[\s\S]*?<\/rPh>/gi, '');
    const tRegex = /<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/gi;
    let tMatch: RegExpExecArray | null;
    let acc = '';
    while ((tMatch = tRegex.exec(withoutPhonetic)) !== null) {
      acc += decodeXmlEntities(tMatch[1]);
    }
    strings.push(acc);
  }
  return strings;
}

function colLettersToIndex(letters: string): number {
  let idx = 0;
  const upper = letters.toUpperCase();
  for (let i = 0; i < upper.length; i++) {
    idx = idx * 26 + (upper.charCodeAt(i) - 64);
  }
  return idx - 1;
}

function parseWorksheetXml(xml: string, sharedStrings: string[]): {
  rows: unknown[][];
  stringCount: number;
  numericCount: number;
} {
  const clean = stripXmlNamespaces(xml);
  const rowMap = new Map<number, unknown[]>();
  let maxRow = -1;
  let maxCol = -1;
  let stringCount = 0;
  let numericCount = 0;
  let autoRowIdx = 0;

  const rowRegex = /<row(?:\s[^>]*)?>([\s\S]*?)<\/row>/gi;
  const rowTagRegex = /<row([^>]*)>/gi;
  let rMatch: RegExpExecArray | null;
  while ((rMatch = rowRegex.exec(clean)) !== null) {
    const fullRowStart = clean.slice(rMatch.index, rMatch.index + 200);
    rowTagRegex.lastIndex = 0;
    const rt = rowTagRegex.exec(fullRowStart);
    const rAttr = rt?.[1]?.match(/\br="(\d+)"/i)?.[1];
    const rowIdx = rAttr ? Math.max(0, parseInt(rAttr, 10) - 1) : autoRowIdx;
    autoRowIdx = rowIdx + 1;
    const innerRow = rMatch[1];

    const cells: unknown[] = rowMap.get(rowIdx) ?? [];
    let autoColIdx = 0;
    const cellRegex = /<c([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/gi;
    let cMatch: RegExpExecArray | null;
    while ((cMatch = cellRegex.exec(innerRow)) !== null) {
      const attrs = cMatch[1] ?? '';
      const body = cMatch[2] ?? '';
      const refAttr = attrs.match(/\br="([A-Za-z]+)\d+"/i)?.[1];
      const colIdx = refAttr ? colLettersToIndex(refAttr) : autoColIdx;
      autoColIdx = colIdx + 1;
      const typeAttr = attrs.match(/\bt="([^"]+)"/i)?.[1]?.toLowerCase() ?? '';

      let val: unknown = '';
      if (typeAttr === 's') {
        const vText = body.match(/<v(?:\s[^>]*)?>([\s\S]*?)<\/v>/i)?.[1]?.trim();
        const sIdx = vText !== undefined ? parseInt(vText, 10) : NaN;
        if (Number.isFinite(sIdx) && sIdx >= 0 && sIdx < sharedStrings.length) {
          val = sharedStrings[sIdx];
          if (String(val).trim()) stringCount++;
        }
      } else if (typeAttr === 'inlinestr') {
        const isBlock = body.match(/<is(?:\s[^>]*)?>([\s\S]*?)<\/is>/i)?.[1] ?? body;
        const withoutPhonetic = isBlock.replace(/<rPh(?:\s[^>]*)?>[\s\S]*?<\/rPh>/gi, '');
        const tRegex = /<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/gi;
        let tMatch: RegExpExecArray | null;
        let acc = '';
        while ((tMatch = tRegex.exec(withoutPhonetic)) !== null) {
          acc += decodeXmlEntities(tMatch[1]);
        }
        val = acc;
        if (acc.trim()) stringCount++;
      } else if (typeAttr === 'str' || typeAttr === 'e') {
        const vText = body.match(/<v(?:\s[^>]*)?>([\s\S]*?)<\/v>/i)?.[1];
        if (vText !== undefined && vText !== '') {
          val = decodeXmlEntities(vText);
          if (String(val).trim()) stringCount++;
        } else {
          const fText = body.match(/<f(?:\s[^>]*)?>([\s\S]*?)<\/f>/i)?.[1]?.trim();
          const literal = fText?.match(/^"(.*)"$/);
          if (literal) {
            val = decodeXmlEntities(literal[1]);
            if (String(val).trim()) stringCount++;
          }
        }
      } else if (typeAttr === 'b') {
        const vText = body.match(/<v(?:\s[^>]*)?>([\s\S]*?)<\/v>/i)?.[1]?.trim();
        val = vText === '1' ? 'TRUE' : vText === '0' ? 'FALSE' : '';
      } else {
        const vText = body.match(/<v(?:\s[^>]*)?>([\s\S]*?)<\/v>/i)?.[1]?.trim();
        if (vText !== undefined && vText !== '') {
          const num = Number(vText);
          if (Number.isFinite(num)) {
            val = num;
            numericCount++;
          } else {
            val = decodeXmlEntities(vText);
            stringCount++;
          }
        } else {
          // Handle string literal formulas without cached value
          const fText = body.match(/<f(?:\s[^>]*)?>([\s\S]*?)<\/f>/i)?.[1]?.trim();
          const literal = fText?.match(/^"(.*)"$/);
          if (literal) {
            val = decodeXmlEntities(literal[1]);
            if (String(val).trim()) stringCount++;
          }
        }
      }

      if (val !== '') {
        cells[colIdx] = val;
        if (colIdx > maxCol) maxCol = colIdx;
        if (rowIdx > maxRow) maxRow = rowIdx;
      }
    }
    if (cells.length > 0) {
      rowMap.set(rowIdx, cells);
    }
  }

  if (maxRow < 0) return { rows: [], stringCount, numericCount };
  const dense: unknown[][] = [];
  const colLen = Math.max(1, maxCol + 1);
  for (let r = 0; r <= maxRow; r++) {
    const src = rowMap.get(r);
    const out: unknown[] = new Array(colLen).fill('');
    if (src) {
      for (let c = 0; c < Math.min(colLen, src.length); c++) {
        if (src[c] !== undefined) out[c] = src[c];
      }
    }
    dense.push(out);
  }
  return { rows: dense, stringCount, numericCount };
}

async function tryRecoverXlsxViaNativeZip(
  bytes: Uint8Array,
  hint?: UploadFileKind | 'RESPONDENT'
): Promise<{ rows: unknown[][]; score: number; stringCount: number } | null> {
  try {
    const entries = readZipCentralDirectory(bytes);
    if (entries.length === 0) return null;

    // Locate sharedStrings.xml case-insensitively (even if workbook.xml.rels missed or misnamed it)
    const sstEntry = entries.find((e) => e.name.toLowerCase().endsWith('sharedstrings.xml'));
    let sharedStrings: string[] = [];
    if (sstEntry) {
      const sstXml = await readZipEntryText(bytes, sstEntry);
      if (sstXml) sharedStrings = parseSharedStringsXml(sstXml);
    }

    const wsEntries = entries
      .filter((e) => /worksheets\/[^/]+\.xml$/i.test(e.name))
      .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
    if (wsEntries.length === 0) return null;

    let bestRows: unknown[][] = [];
    let bestScore = -1;
    let bestStrings = -1;
    for (const wsEntry of wsEntries) {
      const wsXml = await readZipEntryText(bytes, wsEntry);
      if (!wsXml) continue;
      const parsed = parseWorksheetXml(wsXml, sharedStrings);
      const score = hint ? scoreSheetForHint(parsed.rows, hint) : parsed.stringCount > 0 ? 1 : 0;
      if (
        score > bestScore ||
        (score === bestScore && parsed.stringCount > bestStrings)
      ) {
        bestScore = score;
        bestStrings = parsed.stringCount;
        bestRows = parsed.rows;
      }
      if (hint && score === 3) break;
    }

    if (bestRows.length === 0) return null;
    return { rows: bestRows, score: bestScore, stringCount: bestStrings };
  } catch {
    return null;
  }
}

export async function readSpreadsheetRows(
  fileOrText: File | string,
  fileName = 'data.csv',
  options?: { hint?: UploadFileKind | 'RESPONDENT' }
): Promise<unknown[][]> {
  const lowerName = fileName.toLowerCase();
  let isTextDelimited = lowerName.endsWith('.csv') || lowerName.endsWith('.tsv') || lowerName.endsWith('.txt');
  let textContent: string | null = null;

  if (typeof fileOrText === 'string') {
    isTextDelimited = true;
    textContent = fileOrText;
  } else if (isTextDelimited) {
    textContent = await fileOrText.text();
  }

  if (isTextDelimited && textContent !== null) {
    return parseDelimitedText(textContent);
  }

  const buffer = await (fileOrText as File).arrayBuffer();
  const bytes = new Uint8Array(buffer);

  // Guard for CSV/TSV files renamed as .xls/.xlsx
  if (isLikelyPlainTextBuffer(bytes)) {
    const decoded = new TextDecoder('utf-8', { fatal: false }).decode(bytes);
    if (decoded.includes(';') || decoded.includes('\t') || decoded.includes(',')) {
      return parseDelimitedText(decoded);
    }
  }

  let bestRows: unknown[][] = [];
  let bestScore = -1;

  try {
    const workbook = XLSX.read(buffer, { type: 'array' });
    if (workbook.SheetNames.length > 0) {
      if (workbook.SheetNames.length === 1 || !options?.hint) {
        const sheet = workbook.Sheets[workbook.SheetNames[0]];
        const raw = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: '', blankrows: true }) as unknown[][];
        bestRows = padRowsWithStartCol(raw, getSheetStartColOffset(sheet));
        bestScore = options?.hint ? scoreSheetForHint(bestRows, options.hint) : bestRows.length > 0 ? 1 : 0;
      } else {
        for (const name of workbook.SheetNames) {
          const sheet = workbook.Sheets[name];
          const raw = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: '', blankrows: true }) as unknown[][];
          const sheetRows = padRowsWithStartCol(raw, getSheetStartColOffset(sheet));
          const sheetScore = scoreSheetForHint(sheetRows, options.hint);
          if (sheetScore === 3) return sheetRows;
          if (sheetScore > bestScore) {
            bestScore = sheetScore;
            bestRows = sheetRows;
          }
        }
      }
    }
  } catch {
    // Fall through to native ZIP/XML recovery below if .xlsx
  }

  // Automatic fallback for .xlsx files where SheetJS 0.18.5 drops sharedStrings/inlineStr
  // (e.g., <x:sst> namespaces, unlinked sharedStrings.xml, case mismatch, or literal string formulas)
  if (isZipBuffer(bytes) && (bestRows.length === 0 || (options?.hint && bestScore < 3))) {
    const recovered = await tryRecoverXlsxViaNativeZip(bytes, options?.hint);
    if (
      recovered &&
      (recovered.score > bestScore ||
        bestRows.length === 0 ||
        (recovered.score === bestScore && recovered.stringCount > 0 && bestRows.every((r) => r.every((c) => typeof c !== 'string' || !c.trim()))))
    ) {
      return recovered.rows;
    }
  }

  return bestRows;
}

function isCodeHeader(h: string): boolean {
  if (!h) return false;
  return (
    h === 'kode komoditas' ||
    h === 'kode_komoditas' ||
    h === 'kd komoditas' ||
    h === 'kd.komoditas' ||
    h === 'kd. komoditas' ||
    h === 'kd_komoditas' ||
    h === 'kode komoditi' ||
    h === 'kd komoditi' ||
    h === 'kode kom' ||
    h === 'kd kom' ||
    h === 'kd_kom' ||
    h === 'kode_kom' ||
    h === 'kode ihk' ||
    h === 'kode_ihk' ||
    h === 'kode komoditas ihk' ||
    h === 'kode barang' ||
    h === 'kode coicop' ||
    h === 'coicop' ||
    h === 'kel' ||
    h === 'kode'
  );
}

function isNameHeader(h: string): boolean {
  if (!h) return false;
  return (
    h === 'nama komoditas' ||
    h === 'nama_komoditas' ||
    h === 'nm komoditas' ||
    h === 'nm. komoditas' ||
    h === 'nama komoditi' ||
    h === 'nama kom' ||
    h === 'kelompok' ||
    h === 'kelompok/komoditas' ||
    h === 'komoditas' ||
    h === 'komoditas/kualitas' ||
    h === 'komoditi' ||
    h === 'uraian' ||
    h === 'uraian komoditas' ||
    h === 'deskripsi'
  );
}

function isNk0Header(h: string): boolean {
  if (!h) return false;
  return h === 'nk0=sbh2022' || h === 'nk0=sbh' || h === 'nk0' || h.startsWith('nk0');
}

function isNkPrevHeader(h: string): boolean {
  if (!h) return false;
  if (h.includes('%') || h.includes('thd') || h.startsWith('nk0')) return false;
  if (
    h === 'nk' ||
    h === 'nk (n-1)' ||
    h === 'nk(n-1)' ||
    h === 'nk_n-1' ||
    h === 'nk_prev' ||
    h === 'nk bulan sebelumnya' ||
    h === 'nk bulan lalu'
  ) {
    return true;
  }
  // Any "nk <month/period>" header (e.g., "nk september", "nk oktober", "nk okt", "nk nov")
  if (/^nk[\s_(-]+[a-z0-9]+/.test(h)) {
    return true;
  }
  return false;
}

function isRhCurrentHeader(h: string): boolean {
  if (!h) return false;
  if (
    h.includes('thd total') ||
    h.startsWith('%nk') ||
    h.includes('andil') ||
    h.includes('inflasi') ||
    h.includes('perubahan') ||
    h.includes('sebelum') ||
    h.includes('n-1') ||
    h.includes('lalu') ||
    h.includes('prev')
  ) {
    return false;
  }
  const compact = h.replace(/\(\s*%\s*\)|%/g, '').replace(/[.\s_-]+/g, '');
  if (
    h === 'rh' ||
    h === 'rh (n)' ||
    h === 'rh(n)' ||
    h === 'rh (%)' ||
    h === 'rh%' ||
    h === 'rh_n' ||
    h === 'rh_current' ||
    h === 'rh bulan berjalan' ||
    h === 'rh bulan ini' ||
    h === 'rh komoditas' ||
    h === 'relatif harga' ||
    h === 'harga relatif' ||
    h === 'nilai rh' ||
    h === 'indeks rh' ||
    h === 'rata-rata rh' ||
    h === 'rata2 rh' ||
    compact === 'rh' ||
    compact === 'rhn' ||
    compact === 'rh100' ||
    compact === 'relatifharga' ||
    compact === 'hargarelatif'
  ) {
    return true;
  }
  if (/^r\.?h\.?(?:[\s_(:=-]+[a-z0-9%]|\d)/.test(h)) {
    return true;
  }
  if (/\(\s*rh\s*\)/.test(h)) {
    return true;
  }
  return false;
}

function findValueIdx(row: string[], kind: UploadFileKind): number {
  if (kind === 'NK0') return row.findIndex((h) => isNk0Header(h));
  if (kind === 'NK_PREV') return row.findIndex((h) => isNkPrevHeader(h));
  return row.findIndex((h) => isRhCurrentHeader(h));
}

function findHeaderRow(rows: unknown[][], kind: UploadFileKind): {
  headerIndex: number;
  codeIdx: number;
  nameIdx: number;
  flagIdx: number;
  valueIdx: number;
  kuesIdx: number;
  regionCodeIdx: number;
  ihkIdx: number;
} {
  const scanLimit = Math.min(rows.length, 200);
  const normalizedRows = rows.slice(0, scanLimit).map((r) => (r ?? []).map(normalizeHeaderCell));

  const extractMeta = (row: string[]) => ({
    codeIdx: row.findIndex((h) => isCodeHeader(h)),
    nameIdx: row.findIndex((h) => isNameHeader(h)),
    flagIdx: row.findIndex((h) => h === 'flag' || h === 'in'),
    kuesIdx: row.findIndex((h) => h === 'kuesioner'),
    regionCodeIdx: row.findIndex(
      (h) =>
        h === 'kode kota' ||
        h === 'kode_kota' ||
        h === 'kd.kota' ||
        h === 'kd kota' ||
        h === 'kdkota' ||
        h === 'kode wilayah' ||
        h === 'kode_wilayah'
    ),
    ihkIdx: row.findIndex(
      (h) => h === 'ihk' || h === 'ihk (n-1)' || h.startsWith('ihk ') || h.startsWith('ihk_')
    ),
    valueIdx: findValueIdx(row, kind),
  });

  // Pass 1: single header row
  for (let i = 0; i < normalizedRows.length; i++) {
    const m = extractMeta(normalizedRows[i]);
    if ((m.codeIdx !== -1 || m.nameIdx !== -1) && m.valueIdx !== -1) {
      return { headerIndex: i, ...m };
    }
  }

  // Pass 2: 2-row merged header (e.g. "Kode Komoditas" on row i, "RH" on row i+1)
  for (let i = 0; i < normalizedRows.length - 1; i++) {
    const top = normalizedRows[i];
    const bot = normalizedRows[i + 1];
    const maxLen = Math.max(top.length, bot.length);
    const merged: string[] = [];
    for (let c = 0; c < maxLen; c++) {
      const a = top[c] ?? '';
      const b = bot[c] ?? '';
      merged.push(a && b ? `${a} ${b}` : a || b);
    }
    const mTop = extractMeta(top);
    const mBot = extractMeta(bot);
    const mMerged = extractMeta(merged);
    const codeIdx = mBot.codeIdx !== -1 ? mBot.codeIdx : mTop.codeIdx !== -1 ? mTop.codeIdx : mMerged.codeIdx;
    const nameIdx = mBot.nameIdx !== -1 ? mBot.nameIdx : mTop.nameIdx !== -1 ? mTop.nameIdx : mMerged.nameIdx;
    const valueIdx = mBot.valueIdx !== -1 ? mBot.valueIdx : mTop.valueIdx !== -1 ? mTop.valueIdx : mMerged.valueIdx;
    if ((codeIdx !== -1 || nameIdx !== -1) && valueIdx !== -1) {
      return {
        headerIndex: i + 1,
        codeIdx,
        nameIdx,
        flagIdx: mBot.flagIdx !== -1 ? mBot.flagIdx : mTop.flagIdx,
        valueIdx,
        kuesIdx: mBot.kuesIdx !== -1 ? mBot.kuesIdx : mTop.kuesIdx,
        regionCodeIdx: mBot.regionCodeIdx !== -1 ? mBot.regionCodeIdx : mTop.regionCodeIdx,
        ihkIdx: mBot.ihkIdx !== -1 ? mBot.ihkIdx : mTop.ihkIdx,
      };
    }
  }

  // Friendly diagnostic when user uploads the wrong template (e.g. Respondent table into RH Komoditas)
  const looksLikeRespondent = normalizedRows.some((r) => r.includes('nama responden'));
  if (looksLikeRespondent && kind !== 'NK0') {
    throw new Error(
      'File ini tampaknya adalah Tabel Harga per Responden (bukan Tabel RH/NK per Komoditas). Silakan unggah melalui tab "2. Harga Responden (M / DM / B)".'
    );
  }

  let sampleRowIdx = -1;
  let samplePairs: Array<{ col: string; val: string }> = [];
  for (let i = 0; i < normalizedRows.length; i++) {
    const row = rows[i] ?? [];
    const pairs: Array<{ col: string; val: string }> = [];
    for (let c = 0; c < row.length; c++) {
      const v = String(row[c] ?? '').replace(/\s+/g, ' ').trim();
      if (v) pairs.push({ col: colIndexToLetter(c), val: v });
    }
    const norm = normalizedRows[i];
    if (norm.some((h) => isCodeHeader(h) || isNameHeader(h))) {
      sampleRowIdx = i;
      samplePairs = pairs;
      break;
    }
    if (samplePairs.length === 0 && pairs.length >= 2) {
      sampleRowIdx = i;
      samplePairs = pairs;
    }
  }

  const looksNumericOnly =
    samplePairs.length >= 2 &&
    samplePairs.every((p) => parseFlexibleNumber(p.val) !== null);

  const headerHint =
    samplePairs.length > 0
      ? ` Baris ${sampleRowIdx + 1} (${rows.length} baris): ${samplePairs
          .slice(0, 8)
          .map((p) => `${p.col}="${p.val}"`)
          .join(', ')}.`
      : ` (${rows.length} baris terbaca, tidak ada baris header >= 2 kolom).`;

  const numericAdvice = looksNumericOnly
    ? ' Baris yang terbaca hanya berisi angka (tanpa kolom Kode Komoditas & judul kolom). Pastikan file tidak terpotong di kolom A–C dan memiliki baris header "Kode Komoditas" & "RH" (gunakan tombol Template RH sebagai acuan).'
    : '';

  if (kind === 'NK0') {
    throw new Error(
      `Header kolom "Kel"/"Kode Komoditas" dan "NK0=SBH2022"/"NK0" tidak ditemukan pada file.${headerHint}${numericAdvice}`
    );
  }
  throw new Error(
    kind === 'NK_PREV'
      ? `Header kolom "Kode Komoditas" dan "NK" tidak ditemukan pada file.${headerHint}${numericAdvice}`
      : `Header kolom "Kode Komoditas" dan "RH" tidak ditemukan pada file.${headerHint}${numericAdvice}`
  );
}

export function mapUploadedRowsToRegion(
  rawRows: unknown[][],
  kind: UploadFileKind,
  fileName: string,
  currentInputs: Record<string, CommodityInputRow>,
  allNodes: HierarchyNodeMeta[],
  options?: {
    fillEmptyRhWith100?: boolean;
    targetRegion?: KabKotaCode;
    syncPakomFromNk?: boolean;
  }
): UploadMappingResult {
  const fillEmptyRhWith100 = options?.fillEmptyRhWith100 ?? true;
  const targetRegion = options?.targetRegion;
  const syncPakomFromNk = kind === 'NK_PREV' && Boolean(options?.syncPakomFromNk);

  const {
    headerIndex,
    codeIdx,
    nameIdx,
    flagIdx,
    valueIdx,
    kuesIdx,
    regionCodeIdx,
    ihkIdx,
  } = findHeaderRow(rawRows, kind);

  // Scan region codes if column exists so we can validate/filter cleanly
  const detectedRegionSet = new Set<string>();
  if (regionCodeIdx >= 0) {
    for (let r = headerIndex + 1; r < rawRows.length; r++) {
      const cells = rawRows[r];
      if (!cells) continue;
      const rc = normalizeRegionCodeCell(cells[regionCodeIdx]);
      if (rc && /^\d{4}$/.test(rc)) {
        detectedRegionSet.add(rc);
      }
    }
  }
  const detectedRegionCodes = Array.from(detectedRegionSet).sort();

  if (targetRegion && detectedRegionCodes.length > 0 && !detectedRegionCodes.includes(targetRegion)) {
    throw new Error(
      `File ini berisi data wilayah ${detectedRegionCodes.join(', ')}, tidak sesuai dengan wilayah target aktif (${targetRegion}). Pilih wilayah yang sesuai pada filter di atas atau unggah file untuk ${targetRegion}.`
    );
  }

  const shouldFilterByRegion = Boolean(targetRegion && regionCodeIdx >= 0 && detectedRegionCodes.length > 0);

  const commodityNodes = allNodes.filter((n) => n.flag === 3);
  const byPaddedCode = new Map(commodityNodes.map((n) => [n.kode, n]));
  const byNormName = new Map(commodityNodes.map((n) => [normalizeName(n.nama), n]));
  const existingNodeMap = new Map(allNodes.map((n) => [n.kode, n]));

  const parsedRows: ParsedValueRow[] = [];
  const unmatchedRows: UnmatchedUploadRow[] = [];
  const changes: MappingChangePreview[] = [];
  const updatesMap: Record<string, number> = {};
  const derivedNk0Map: Record<string, number> = {};
  const newHierarchyNodes: HierarchyNodeMeta[] = [];
  const pakomCodes: string[] = [];
  const seenPakom = new Set<string>();
  let replacedEmptyCount = 0;

  // Capture Flag 1 & Flag 2 labels so new subkelompok/kelompok get proper names
  const extraGroupNames = new Map<string, { nama: string; flag: 1 | 2 }>();

  const ensureNodeInHierarchy = (
    normalizedCode: string,
    namaKomoditas: string,
    kuesioner?: string
  ): HierarchyNodeMeta => {
    const existingMeta = byPaddedCode.get(normalizedCode);
    if (existingMeta) return existingMeta;

    const alreadyQueued = newHierarchyNodes.find((n) => n.kode === normalizedCode);
    if (alreadyQueued) return alreadyQueued;

    const kelCode = normalizedCode.slice(0, 2);
    const subCode = normalizedCode.slice(0, 3);

    if (!existingNodeMap.has(kelCode) && !newHierarchyNodes.some((n) => n.kode === kelCode)) {
      const grp = extraGroupNames.get(kelCode);
      newHierarchyNodes.push({
        kode: kelCode,
        lkKode: kelCode,
        nama: grp?.nama ?? `KELOMPOK ${kelCode}`,
        flag: 1,
        parentCode: '0',
        kelompokCode: kelCode,
        subkelompokCode: null,
        kuesioner: null,
      });
    }

    if (!existingNodeMap.has(subCode) && !newHierarchyNodes.some((n) => n.kode === subCode)) {
      const subGrp = extraGroupNames.get(subCode);
      newHierarchyNodes.push({
        kode: subCode,
        lkKode: subCode,
        nama: subGrp?.nama ?? `SUBKELOMPOK ${subCode}`,
        flag: 2,
        parentCode: kelCode,
        kelompokCode: kelCode,
        subkelompokCode: subCode,
        kuesioner: null,
      });
    }

    const created: HierarchyNodeMeta = {
      kode: normalizedCode,
      lkKode: normalizedCode.replace(/^0+/, '') || normalizedCode,
      nama: namaKomoditas || `KOMODITAS ${normalizedCode}`,
      flag: 3,
      parentCode: subCode,
      kelompokCode: kelCode,
      subkelompokCode: subCode,
      kuesioner: kuesioner ?? null,
    };
    newHierarchyNodes.push(created);
    return created;
  };

  for (let r = headerIndex + 1; r < rawRows.length; r++) {
    const cells = rawRows[r];
    if (!cells || cells.every((c) => String(c ?? '').trim() === '')) continue;

    if (shouldFilterByRegion && targetRegion) {
      const rowRegion = normalizeRegionCodeCell(cells[regionCodeIdx]);
      if (rowRegion && rowRegion !== targetRegion) continue;
    }

    const rawCode = codeIdx >= 0 ? String(cells[codeIdx] ?? '').trim() : '';
    const namaKomoditas = nameIdx >= 0 ? String(cells[nameIdx] ?? '').trim() : '';
    const rawFlag = flagIdx >= 0 ? parseFlexibleNumber(cells[flagIdx]) : null;
    const rawVal = parseFlexibleNumber(cells[valueIdx]);
    const ihkVal = ihkIdx >= 0 ? parseFlexibleNumber(cells[ihkIdx]) : null;
    const kuesioner = kuesIdx >= 0 ? String(cells[kuesIdx] ?? '').trim() : undefined;

    if (!rawCode && !namaKomoditas) continue;

    const digitsOnly = rawCode.replace(/\.0+$/, '');
    const isSummaryFlag =
      (rawFlag !== null && rawFlag !== 3) ||
      (/^\d{1,3}$/.test(digitsOnly) && digitsOnly.length <= 3) ||
      namaKomoditas.toUpperCase() === 'UMUM' ||
      namaKomoditas.toUpperCase() === 'TOTAL';

    if (isSummaryFlag) {
      if ((kind === 'NK0' || syncPakomFromNk) && (rawFlag === 1 || rawFlag === 2) && digitsOnly) {
        const paddedGroup = rawFlag === 1 ? digitsOnly.padStart(2, '0') : digitsOnly.padStart(3, '0');
        extraGroupNames.set(paddedGroup, { nama: namaKomoditas, flag: rawFlag });
      }
      continue;
    }

    const isEmptyOrZeroRh = kind === 'RH_CURRENT' && (rawVal === null || rawVal <= 0);
    let effectiveVal = rawVal;
    let replacedEmpty = false;

    if (isEmptyOrZeroRh && fillEmptyRhWith100) {
      effectiveVal = 100;
      replacedEmpty = true;
    }

    if (effectiveVal === null) {
      unmatchedRows.push({
        sourceRowIndex: r + 1,
        rawCode,
        namaKomoditas,
        value: NaN,
        reason: `Nilai kolom ${kind === 'NK0' ? 'NK0' : kind === 'NK_PREV' ? 'NK' : 'RH'} kosong atau tidak valid`,
      });
      continue;
    }

    const normalizedCode = normalizeCommodityCode(rawCode);
    parsedRows.push({
      rawCode,
      normalizedCode,
      namaKomoditas,
      flag: rawFlag ?? undefined,
      value: effectiveVal,
      sourceRowIndex: r + 1,
      kuesioner,
    });

    if (kind === 'NK0') {
      if (!normalizedCode) {
        unmatchedRows.push({
          sourceRowIndex: r + 1,
          rawCode,
          namaKomoditas,
          value: effectiveVal,
          reason: 'Kode komoditas kosong pada file NK0',
        });
        continue;
      }

      if (!seenPakom.has(normalizedCode)) {
        seenPakom.add(normalizedCode);
        pakomCodes.push(normalizedCode);
      }

      const meta = ensureNodeInHierarchy(normalizedCode, namaKomoditas, kuesioner);
      const existingInput = currentInputs[normalizedCode];
      const oldValue = existingInput ? existingInput.nk0 : null;
      const newValue = effectiveVal;
      const diff = oldValue !== null ? newValue - oldValue : newValue;
      const diffPct = oldValue && oldValue !== 0 ? (diff / oldValue) * 100 : 0;

      updatesMap[normalizedCode] = newValue;
      const existingChangeIdx = changes.findIndex((c) => c.kode === normalizedCode);
      const entry: MappingChangePreview = {
        kode: normalizedCode,
        nama: meta.nama || namaKomoditas || normalizedCode,
        matchedBy: existingInput ? 'CODE' : 'NEW_PAKOM',
        oldValue,
        newValue,
        diff,
        diffPct,
        pakomStatus: existingInput ? 'TETAP' : 'BARU',
      };
      if (existingChangeIdx >= 0) changes[existingChangeIdx] = entry;
      else changes.push(entry);
      continue;
    }

    // NK_PREV or RH_CURRENT mapping
    let matchedNode = normalizedCode ? byPaddedCode.get(normalizedCode) : undefined;
    let matchedBy: 'CODE' | 'NAME' | 'NEW_PAKOM' = 'CODE';

    if (!matchedNode && namaKomoditas) {
      matchedNode = byNormName.get(normalizeName(namaKomoditas));
      matchedBy = 'NAME';
    }

    if (syncPakomFromNk && normalizedCode) {
      if (!matchedNode) {
        matchedNode = ensureNodeInHierarchy(normalizedCode, namaKomoditas, kuesioner);
        matchedBy = 'NEW_PAKOM';
      }
      if (!seenPakom.has(matchedNode.kode)) {
        seenPakom.add(matchedNode.kode);
        pakomCodes.push(matchedNode.kode);
      }
      const existingInput = currentInputs[matchedNode.kode];
      const derivedNk0 =
        existingInput?.nk0 ??
        (ihkVal !== null && ihkVal > 0 ? Number(((effectiveVal / ihkVal) * 100).toFixed(2)) : effectiveVal);
      derivedNk0Map[matchedNode.kode] = derivedNk0;

      const oldValue = existingInput ? existingInput.nkPrev : null;
      const newValue = effectiveVal;
      const diff = oldValue !== null ? newValue - oldValue : newValue;
      const diffPct = oldValue && oldValue !== 0 ? (diff / oldValue) * 100 : 0;

      updatesMap[matchedNode.kode] = newValue;
      const existingChangeIdx = changes.findIndex((c) => c.kode === matchedNode!.kode);
      const entry: MappingChangePreview = {
        kode: matchedNode.kode,
        nama: matchedNode.nama,
        matchedBy: existingInput ? matchedBy : 'NEW_PAKOM',
        oldValue,
        newValue,
        diff,
        diffPct,
        pakomStatus: existingInput ? 'TETAP' : 'BARU',
      };
      if (existingChangeIdx >= 0) changes[existingChangeIdx] = entry;
      else changes.push(entry);
      continue;
    }

    if (!matchedNode) {
      unmatchedRows.push({
        sourceRowIndex: r + 1,
        rawCode,
        namaKomoditas,
        value: effectiveVal,
        reason: 'Kode/nama komoditas tidak terdaftar pada master katalog IHK',
      });
      continue;
    }

    const existing = currentInputs[matchedNode.kode];
    if (!existing) {
      unmatchedRows.push({
        sourceRowIndex: r + 1,
        rawCode: matchedNode.kode,
        namaKomoditas: matchedNode.nama,
        value: effectiveVal,
        reason: 'Komoditas tidak termasuk dalam Pakom (NK0) wilayah ini',
      });
      continue;
    }

    if (replacedEmpty) replacedEmptyCount++;

    const oldValue = kind === 'NK_PREV' ? existing.nkPrev : existing.rhCurrent;
    const newValue = effectiveVal;
    const diff = newValue - oldValue;
    const diffPct = oldValue !== 0 ? (diff / oldValue) * 100 : 0;

    updatesMap[matchedNode.kode] = newValue;
    const existingChangeIdx = changes.findIndex((c) => c.kode === matchedNode!.kode);
    const entry: MappingChangePreview = {
      kode: matchedNode.kode,
      nama: matchedNode.nama,
      matchedBy,
      oldValue,
      newValue,
      diff,
      diffPct,
      ...(replacedEmpty ? { replacedEmpty: true } : {}),
    };
    if (existingChangeIdx >= 0) changes[existingChangeIdx] = entry;
    else changes.push(entry);
  }

  let addedToPakomCount = 0;
  let removedFromPakomCount = 0;
  if (kind === 'NK0' || syncPakomFromNk) {
    addedToPakomCount = pakomCodes.filter((k) => !currentInputs[k]).length;
    const newSet = new Set(pakomCodes);
    for (const [kode, row] of Object.entries(currentInputs)) {
      if (!newSet.has(kode)) {
        removedFromPakomCount++;
        const nodeMeta = byPaddedCode.get(kode);
        changes.push({
          kode,
          nama: nodeMeta?.nama ?? kode,
          matchedBy: 'CODE',
          oldValue: kind === 'NK0' ? row.nk0 : row.nkPrev,
          newValue: 0,
          diff: -(kind === 'NK0' ? row.nk0 : row.nkPrev),
          diffPct: -100,
          pakomStatus: 'DIHAPUS',
        });
      }
    }
  }

  return {
    kind,
    fileName,
    detectedHeaderRow: headerIndex + 1,
    totalParsedRows: parsedRows.length,
    matchedCount: Object.keys(updatesMap).length,
    unmatchedCount: unmatchedRows.length,
    changes,
    unmatchedRows,
    updatesMap,
    ...(detectedRegionCodes.length > 0 ? { detectedRegionCodes } : {}),
    ...(shouldFilterByRegion && targetRegion ? { filteredRegionCode: targetRegion } : {}),
    ...(kind === 'RH_CURRENT' ? { replacedEmptyCount } : {}),
    ...(kind === 'NK0' || syncPakomFromNk
      ? {
          pakomCodes,
          addedToPakomCount,
          removedFromPakomCount,
          newHierarchyNodes,
          ...(syncPakomFromNk ? { derivedNk0Map } : {}),
        }
      : {}),
  };
}

export function fillMissingPakomRhWith100(
  currentMapping: UploadMappingResult | null,
  currentInputs: Record<string, CommodityInputRow>,
  allNodes: HierarchyNodeMeta[]
): UploadMappingResult {
  const nodeByCode = new Map(allNodes.filter((n) => n.flag === 3).map((n) => [n.kode, n]));
  const baseUpdates = currentMapping ? { ...currentMapping.updatesMap } : {};
  const baseChanges = currentMapping ? [...currentMapping.changes] : [];
  let replacedCount = currentMapping?.replacedEmptyCount ?? 0;

  for (const [kode, row] of Object.entries(currentInputs)) {
    const existingUpdate = baseUpdates[kode];
    if (existingUpdate === undefined || !Number.isFinite(existingUpdate) || existingUpdate <= 0) {
      const oldValue = row.rhCurrent;
      const newValue = 100;
      baseUpdates[kode] = newValue;
      replacedCount++;

      const idx = baseChanges.findIndex((c) => c.kode === kode);
      const changeEntry: MappingChangePreview = {
        kode,
        nama: nodeByCode.get(kode)?.nama ?? kode,
        matchedBy: 'CODE',
        oldValue,
        newValue,
        diff: newValue - oldValue,
        diffPct: oldValue !== 0 ? ((newValue - oldValue) / oldValue) * 100 : 0,
        replacedEmpty: true,
      };
      if (idx >= 0) {
        baseChanges[idx] = changeEntry;
      } else {
        baseChanges.push(changeEntry);
      }
    }
  }

  return {
    kind: 'RH_CURRENT',
    fileName: currentMapping?.fileName ?? 'Replace_RH_Kosong_100',
    detectedHeaderRow: currentMapping?.detectedHeaderRow ?? 1,
    totalParsedRows: Math.max(currentMapping?.totalParsedRows ?? 0, Object.keys(baseUpdates).length),
    matchedCount: Object.keys(baseUpdates).length,
    unmatchedCount: currentMapping?.unmatchedCount ?? 0,
    changes: baseChanges,
    unmatchedRows: currentMapping?.unmatchedRows ?? [],
    updatesMap: baseUpdates,
    replacedEmptyCount: replacedCount,
    ...(currentMapping?.detectedRegionCodes
      ? { detectedRegionCodes: currentMapping.detectedRegionCodes }
      : {}),
    ...(currentMapping?.filteredRegionCode
      ? { filteredRegionCode: currentMapping.filteredRegionCode }
      : {}),
  };
}

// ============================================================================
// MODULAR STAGE-2 PARSER: RESPONDENT PRICE OBSERVATIONS
// ============================================================================

function geometricMean(values: number[]): number | null {
  const valid = values.filter((v) => Number.isFinite(v) && v > 0);
  if (valid.length === 0) return null;
  const sumLog = valid.reduce((acc, v) => acc + Math.log(v), 0);
  return Math.exp(sumLog / valid.length);
}

function weightedGeometricMean(items: Array<{ val: number | null; weight: number }>): number | null {
  const valid = items.filter(
    (item): item is { val: number; weight: number } =>
      item.val !== null && Number.isFinite(item.val) && item.val > 0
  );
  if (valid.length === 0) return null;

  const positiveWeighted = valid.filter((item) => Number.isFinite(item.weight) && item.weight > 0);
  if (positiveWeighted.length === 0) {
    return geometricMean(valid.map((item) => item.val));
  }

  const totalWeight = positiveWeighted.reduce((acc, item) => acc + item.weight, 0);
  if (totalWeight <= 0) {
    return geometricMean(valid.map((item) => item.val));
  }

  const weightedLogSum = positiveWeighted.reduce(
    (acc, item) => acc + (item.weight / totalWeight) * Math.log(item.val),
    0
  );
  return Math.exp(weightedLogSum);
}

export function parseRespondentObservations(
  rawRows: unknown[][],
  frequency: RespondentFrequency,
  targetRegion?: KabKotaCode
): RespondentPriceObservation[] {
  let headerIdx = -1;
  for (let i = 0; i < Math.min(rawRows.length, 15); i++) {
    const row = rawRows[i].map((c) => String(c ?? '').trim().toLowerCase());
    if (
      (row.includes('kode komoditas') || row.includes('kd komoditas')) &&
      row.includes('nama responden')
    ) {
      headerIdx = i;
      break;
    }
  }
  if (headerIdx === -1) {
    throw new Error('Header template harga responden (Kode Komoditas / Nama Responden) tidak ditemukan.');
  }

  const headers = rawRows[headerIdx].map((c) => String(c ?? '').trim());
  const idx = (names: string | string[]) => {
    const candidates = Array.isArray(names) ? names : [names];
    return headers.findIndex((h) => candidates.some((c) => h.toLowerCase() === c.toLowerCase()));
  };

  const colRegion = idx(['Kode Kota', 'Kode_Kota', 'Kd.Kota', 'Kd Kota', 'Kode Wilayah']);
  const colKode = idx(['Kode Komoditas', 'Kd Komoditas', 'Kode_Komoditas']);
  const colKomoditas = idx(['Komoditas', 'Nama Komoditas', 'Komoditi']);
  const colKodeKual = idx(['Kode Kualitas', 'Kd Kualitas']);
  const colBobotKual = idx('Bobot Kualitas');
  const colKual = idx('Kualitas');
  const colBobotJenis = idx('Bobot Jenis Pasar');
  const colJenis = idx('Jenis Pasar');
  const colBobotPasar = idx('Bobot Pasar');
  const colPasar = idx('Pasar');
  const colResp = idx('Nama Responden');

  // Optional region verification & filtering if Kode Kota column exists
  let shouldFilterByRegion = false;
  if (colRegion >= 0 && targetRegion) {
    const regionCodes = new Set<string>();
    for (let r = headerIdx + 1; r < rawRows.length; r++) {
      const rc = normalizeRegionCodeCell(rawRows[r]?.[colRegion]);
      if (rc && /^\d{4}$/.test(rc)) regionCodes.add(rc);
    }
    if (regionCodes.size > 0) {
      if (!regionCodes.has(targetRegion)) {
        throw new Error(
          `File responden ini berisi data wilayah ${Array.from(regionCodes).join(', ')}, tidak cocok dengan wilayah aktif (${targetRegion}).`
        );
      }
      shouldFilterByRegion = true;
    }
  }

  const priceStartIdx = colResp + 1;
  const priceColsPerPeriod = frequency === 'MINGGUAN' ? 5 : frequency === 'DWIMINGGUAN' ? 2 : 1;

  const observations: RespondentPriceObservation[] = [];

  for (let r = headerIdx + 1; r < rawRows.length; r++) {
    const row = rawRows[r];
    if (!row || row.every((c) => String(c ?? '').trim() === '')) continue;

    if (shouldFilterByRegion && targetRegion && colRegion >= 0) {
      const rc = normalizeRegionCodeCell(row[colRegion]);
      if (rc && rc !== targetRegion) continue;
    }

    const kodeKomoditas = normalizeCommodityCode(String(row[colKode] ?? ''));
    if (!kodeKomoditas) continue;

    const prevPrices: (number | null)[] = [];
    const currPrices: (number | null)[] = [];

    for (let p = 0; p < priceColsPerPeriod; p++) {
      const pv = parseFlexibleNumber(row[priceStartIdx + p]);
      prevPrices.push(pv && pv > 0 ? pv : null);
      const cv = parseFlexibleNumber(row[priceStartIdx + priceColsPerPeriod + p]);
      currPrices.push(cv && cv > 0 ? cv : null);
    }

    const prevAvgPrice = geometricMean(prevPrices.filter((v): v is number => v !== null));
    const currAvgPrice = geometricMean(currPrices.filter((v): v is number => v !== null));
    const priceRelative =
      prevAvgPrice && currAvgPrice && prevAvgPrice > 0
        ? (currAvgPrice / prevAvgPrice) * 100
        : null;

    observations.push({
      id: `${frequency}-${r}-${kodeKomoditas}-${String(row[colKodeKual] ?? '')}`,
      kodeKomoditas,
      komoditas: String(row[colKomoditas] ?? '').trim(),
      kodeKualitas: String(row[colKodeKual] ?? '').trim(),
      bobotKualitas: parseFlexibleNumber(row[colBobotKual]) ?? 0,
      kualitas: String(row[colKual] ?? '').trim(),
      bobotJenisPasar: parseFlexibleNumber(row[colBobotJenis]) ?? 0,
      jenisPasar: String(row[colJenis] ?? '').trim(),
      bobotPasar: parseFlexibleNumber(row[colBobotPasar]) ?? 0,
      pasar: String(row[colPasar] ?? '').trim(),
      namaResponden: String(row[colResp] ?? '').trim(),
      frequency,
      prevPrices,
      currPrices,
      prevAvgPrice,
      currAvgPrice,
      priceRelative,
    });
  }

  return observations;
}

function arePriceArraysEqual(a: (number | null)[], b: (number | null)[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    const va = a[i] ?? null;
    const vb = b[i] ?? null;
    if (va === null && vb === null) continue;
    if (va === null || vb === null) return false;
    if (Math.abs(va - vb) > 0.0001) return false;
  }
  return true;
}

export function recalculateRespondentObservation(
  obs: RespondentPriceObservation,
  nextCurrPricesRaw: (number | null)[]
): RespondentPriceObservation {
  const baseline = obs.originalCurrPrices ?? [...obs.currPrices];
  const currPrices = nextCurrPricesRaw.map((v) =>
    v !== null && Number.isFinite(v) && v > 0 ? v : null
  );
  const currAvgPrice = geometricMean(currPrices.filter((v): v is number => v !== null));
  const priceRelative =
    obs.prevAvgPrice && currAvgPrice && obs.prevAvgPrice > 0
      ? (currAvgPrice / obs.prevAvgPrice) * 100
      : null;
  const changed = !arePriceArraysEqual(currPrices, baseline);

  return {
    ...obs,
    currPrices,
    currAvgPrice,
    priceRelative,
    hargaDiperbaiki: changed,
    originalCurrPrices: changed ? baseline : undefined,
  };
}

/**
 * BPS Hierarchical Geometric Mean RH Aggregation:
 * Respondent RH -> Pasar (geom mean) -> Jenis Pasar (weighted by Bobot Pasar)
 * -> Kualitas (weighted by Bobot Jenis Pasar) -> Komoditas (weighted by Bobot Kualitas).
 * At each weighted level, falls back to equal geometric mean only if all weights in that group are 0.
 */
export function summarizeRespondentRH(
  observations: RespondentPriceObservation[],
  frequency: RespondentFrequency
): RespondentCommoditySummary[] {
  const byCommodity = new Map<string, RespondentPriceObservation[]>();
  for (const obs of observations) {
    const arr = byCommodity.get(obs.kodeKomoditas) ?? [];
    arr.push(obs);
    byCommodity.set(obs.kodeKomoditas, arr);
  }

  const summaries: RespondentCommoditySummary[] = [];
  for (const [kodeKomoditas, list] of byCommodity.entries()) {
    const activeRelatives = list
      .map((o) => o.priceRelative)
      .filter((v): v is number => v !== null && v > 0);
    const qualities = new Set(list.map((o) => o.kodeKualitas || o.kualitas));

    // Group Level 1: Kualitas
    const byKualitas = new Map<string, { weight: number; items: RespondentPriceObservation[] }>();
    for (const o of list) {
      const kKey = o.kodeKualitas || o.kualitas || 'DEFAULT';
      const entry = byKualitas.get(kKey) ?? { weight: o.bobotKualitas, items: [] };
      if (o.bobotKualitas > 0 && entry.weight <= 0) entry.weight = o.bobotKualitas;
      entry.items.push(o);
      byKualitas.set(kKey, entry);
    }

    const kualitasEntries: Array<{ val: number | null; weight: number }> = [];
    for (const kualGroup of byKualitas.values()) {
      // Group Level 2: Jenis Pasar
      const byJenis = new Map<string, { weight: number; items: RespondentPriceObservation[] }>();
      for (const o of kualGroup.items) {
        const jKey = o.jenisPasar || 'DEFAULT';
        const entry = byJenis.get(jKey) ?? { weight: o.bobotJenisPasar, items: [] };
        if (o.bobotJenisPasar > 0 && entry.weight <= 0) entry.weight = o.bobotJenisPasar;
        entry.items.push(o);
        byJenis.set(jKey, entry);
      }

      const jenisEntries: Array<{ val: number | null; weight: number }> = [];
      for (const jenisGroup of byJenis.values()) {
        // Group Level 3: Pasar
        const byPasar = new Map<string, { weight: number; items: RespondentPriceObservation[] }>();
        for (const o of jenisGroup.items) {
          const pKey = o.pasar || 'DEFAULT';
          const entry = byPasar.get(pKey) ?? { weight: o.bobotPasar, items: [] };
          if (o.bobotPasar > 0 && entry.weight <= 0) entry.weight = o.bobotPasar;
          entry.items.push(o);
          byPasar.set(pKey, entry);
        }

        const pasarEntries: Array<{ val: number | null; weight: number }> = [];
        for (const pasarGroup of byPasar.values()) {
          const pasarRh = geometricMean(
            pasarGroup.items
              .map((o) => o.priceRelative)
              .filter((v): v is number => v !== null && v > 0)
          );
          pasarEntries.push({ val: pasarRh, weight: pasarGroup.weight });
        }

        jenisEntries.push({
          val: weightedGeometricMean(pasarEntries),
          weight: jenisGroup.weight,
        });
      }

      kualitasEntries.push({
        val: weightedGeometricMean(jenisEntries),
        weight: kualGroup.weight,
      });
    }

    const calculatedRH = weightedGeometricMean(kualitasEntries);

    summaries.push({
      kodeKomoditas,
      komoditas: list[0]?.komoditas ?? kodeKomoditas,
      frequency,
      observationCount: list.length,
      activeObservationCount: activeRelatives.length,
      qualityCount: qualities.size,
      calculatedRH,
      observations: list,
    });
  }

  return summaries.sort((a, b) => a.kodeKomoditas.localeCompare(b.kodeKomoditas));
}

export const AUTO_N1_FILE_PREFIX = 'Auto (N-1 dari ';

export function getPreviousPeriod(period: PeriodSelection): PeriodSelection {
  return period.month === 1
    ? { year: period.year - 1, month: 12 }
    : { year: period.year, month: period.month - 1 };
}

function buildObsIdentityKey(obs: RespondentPriceObservation): string {
  return [
    obs.kodeKomoditas,
    (obs.kodeKualitas || obs.kualitas).trim().toUpperCase(),
    obs.pasar.trim().toUpperCase(),
    obs.namaResponden.trim().toUpperCase(),
  ].join('|');
}

/**
 * Extracts N-1 (previous month) prices from an uploaded Respondent RH dataset
 * and converts them into a standalone RespondentRHDataset for the N-1 period.
 */
export function buildPreviousPeriodRespondentDataset(
  currentDataset: RespondentRHDataset
): RespondentRHDataset | null {
  const prevPeriod = getPreviousPeriod(currentDataset.period);
  const priceColsPerPeriod =
    currentDataset.frequency === 'MINGGUAN'
      ? 5
      : currentDataset.frequency === 'DWIMINGGUAN'
      ? 2
      : 1;

  const prevObservations: RespondentPriceObservation[] = [];

  for (let i = 0; i < currentDataset.observations.length; i++) {
    const obs = currentDataset.observations[i];
    const hasValidPrev = (obs.prevPrices ?? []).some(
      (v) => v !== null && Number.isFinite(v) && v > 0
    );
    const derivedPrevAvg =
      obs.prevAvgPrice && obs.prevAvgPrice > 0
        ? obs.prevAvgPrice
        : geometricMean(
            (obs.prevPrices ?? []).filter((v): v is number => v !== null && v > 0)
          );

    if (!hasValidPrev && !(derivedPrevAvg && derivedPrevAvg > 0)) {
      continue;
    }

    const currPrices: (number | null)[] = Array.from(
      { length: priceColsPerPeriod },
      (_, idx) => {
        const v = obs.prevPrices?.[idx] ?? null;
        return v !== null && Number.isFinite(v) && v > 0 ? v : null;
      }
    );

    // If only scalar prevAvgPrice existed without slot breakdown, populate slot 0
    if (!hasValidPrev && derivedPrevAvg && derivedPrevAvg > 0 && currPrices.length > 0) {
      currPrices[0] = derivedPrevAvg;
    }

    prevObservations.push({
      id: `${currentDataset.frequency}-n1-${i}-${obs.kodeKomoditas}-${obs.kodeKualitas}`,
      kodeKomoditas: obs.kodeKomoditas,
      komoditas: obs.komoditas,
      kodeKualitas: obs.kodeKualitas,
      bobotKualitas: obs.bobotKualitas,
      kualitas: obs.kualitas,
      bobotJenisPasar: obs.bobotJenisPasar,
      jenisPasar: obs.jenisPasar,
      bobotPasar: obs.bobotPasar,
      pasar: obs.pasar,
      namaResponden: obs.namaResponden,
      frequency: currentDataset.frequency,
      prevPrices: Array.from({ length: priceColsPerPeriod }, () => null),
      currPrices,
      prevAvgPrice: null,
      currAvgPrice: derivedPrevAvg,
      priceRelative: null,
    });
  }

  if (prevObservations.length === 0) {
    return null;
  }

  return {
    regionCode: currentDataset.regionCode,
    period: prevPeriod,
    frequency: currentDataset.frequency,
    fileName: `${AUTO_N1_FILE_PREFIX}${currentDataset.fileName || 'Upload'})`,
    loadedAt: currentDataset.loadedAt,
    observations: prevObservations,
    commoditySummaries: summarizeRespondentRH(prevObservations, currentDataset.frequency),
  };
}

export function mergePreviousPeriodDataset(
  incomingPrev: RespondentRHDataset,
  existingPrev: RespondentRHDataset | null
): {
  merged: RespondentRHDataset;
  status: 'CREATED' | 'UPDATED_AUTO' | 'MERGED_EXISTING';
} {
  if (!existingPrev || existingPrev.observations.length === 0) {
    return { merged: incomingPrev, status: 'CREATED' };
  }

  const incomingByKey = new Map<string, RespondentPriceObservation>();
  for (const obs of incomingPrev.observations) {
    incomingByKey.set(buildObsIdentityKey(obs), obs);
  }

  // Case A: Existing N-1 dataset was itself auto-populated from N-1 earlier -> refresh with latest N-1
  // while preserving any manual price fixes or notes already recorded on N-1.
  if (existingPrev.fileName?.startsWith(AUTO_N1_FILE_PREFIX)) {
    const existingByKey = new Map<string, RespondentPriceObservation>();
    for (const obs of existingPrev.observations) {
      existingByKey.set(buildObsIdentityKey(obs), obs);
    }

    const updatedObs = incomingPrev.observations.map((inc) => {
      const old = existingByKey.get(buildObsIdentityKey(inc));
      if (!old) return inc;
      if (old.hargaDiperbaiki) {
        return {
          ...inc,
          currPrices: [...old.currPrices],
          currAvgPrice: old.currAvgPrice,
          priceRelative: old.priceRelative,
          hargaDiperbaiki: true,
          originalCurrPrices: inc.currPrices,
          catatan: old.catatan,
          perluPerbaikan: old.perluPerbaikan,
        };
      }
      if (old.catatan || old.perluPerbaikan) {
        return {
          ...inc,
          catatan: old.catatan,
          perluPerbaikan: old.perluPerbaikan,
        };
      }
      return inc;
    });

    return {
      merged: {
        ...incomingPrev,
        observations: updatedObs,
        commoditySummaries: summarizeRespondentRH(updatedObs, incomingPrev.frequency),
      },
      status: 'UPDATED_AUTO',
    };
  }

  // Case B: Existing N-1 dataset was a real dedicated upload -> preserve all existing prices, N-2, RH, & edits;
  // only fill missing currPrices or append rows that were missing in the previous dataset.
  const seenKeys = new Set<string>();
  const mergedObs = existingPrev.observations.map((old) => {
    const key = buildObsIdentityKey(old);
    seenKeys.add(key);
    const inc = incomingByKey.get(key);
    if (!inc) return old;

    const oldHasCurr =
      (old.currAvgPrice !== null && old.currAvgPrice > 0) ||
      (old.currPrices ?? []).some((v) => v !== null && v > 0);
    if (oldHasCurr) return old;

    const nextCurrAvg = inc.currAvgPrice;
    const nextRh =
      old.prevAvgPrice && nextCurrAvg && old.prevAvgPrice > 0
        ? (nextCurrAvg / old.prevAvgPrice) * 100
        : old.priceRelative;

    return {
      ...old,
      currPrices: [...inc.currPrices],
      currAvgPrice: nextCurrAvg,
      priceRelative: nextRh,
    };
  });

  for (const inc of incomingPrev.observations) {
    const key = buildObsIdentityKey(inc);
    if (!seenKeys.has(key)) {
      mergedObs.push(inc);
    }
  }

  return {
    merged: {
      ...existingPrev,
      loadedAt: incomingPrev.loadedAt,
      observations: mergedObs,
      commoditySummaries: summarizeRespondentRH(mergedObs, existingPrev.frequency),
    },
    status: 'MERGED_EXISTING',
  };
}

