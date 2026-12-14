import * as XLSX from 'xlsx';
import type {
  ParsedSheetPreview,
  RegionCoverageSummary,
  RilisColumnField,
  RilisColumnMapping,
  RilisInflasiRecord,
  RilisRegionLevel,
} from '../types/rilisInflasi';
import { BULAN_OPTIONS } from '../data/regions';
import { HIERARCHY_NODES } from '../data/masterHierarchy';
import { parseFlexibleNumber } from './excelParser';

export const PROVINCE_NAME_MAP: Record<string, string> = {
  '00': 'NASIONAL (INDONESIA)',
  '11': 'ACEH',
  '12': 'SUMATERA UTARA',
  '13': 'SUMATERA BARAT',
  '14': 'RIAU',
  '15': 'JAMBI',
  '16': 'SUMATERA SELATAN',
  '17': 'BENGKULU',
  '18': 'LAMPUNG',
  '19': 'KEPULAUAN BANGKA BELITUNG',
  '21': 'KEPULAUAN RIAU',
  '31': 'DKI JAKARTA',
  '32': 'JAWA BARAT',
  '33': 'JAWA TENGAH',
  '34': 'DI YOGYAKARTA',
  '35': 'JAWA TIMUR',
  '36': 'BANTEN',
  '51': 'BALI',
  '52': 'NUSA TENGGARA BARAT',
  '53': 'NUSA TENGGARA TIMUR',
  '61': 'KALIMANTAN BARAT',
  '62': 'KALIMANTAN TENGAH',
  '63': 'KALIMANTAN SELATAN',
  '64': 'KALIMANTAN TIMUR',
  '65': 'KALIMANTAN UTARA',
  '71': 'SULAWESI UTARA',
  '72': 'SULAWESI TENGAH',
  '73': 'SULAWESI SELATAN',
  '74': 'SULAWESI TENGGARA',
  '75': 'GORONTALO',
  '76': 'SULAWESI BARAT',
  '81': 'MALUKU',
  '82': 'MALUKU UTARA',
  '91': 'PAPUA BARAT',
  '92': 'PAPUA BARAT DAYA',
  '94': 'PAPUA',
  '95': 'PAPUA SELATAN',
  '96': 'PAPUA TENGAH',
  '97': 'PAPUA PEGUNUNGAN',
};

export const KELOMPOK_NAME_MAP: Record<string, string> = {
  '0': 'UMUM',
  '01': 'MAKANAN, MINUMAN DAN TEMBAKAU',
  '02': 'PAKAIAN DAN ALAS KAKI',
  '03': 'PERUMAHAN, AIR, LISTRIK, DAN BAHAN BAKAR RUMAH TANGGA',
  '04': 'PERLENGKAPAN, PERALATAN DAN PEMELIHARAAN RUTIN RUMAH TANGGA',
  '05': 'KESEHATAN',
  '06': 'TRANSPORTASI',
  '07': 'INFORMASI, KOMUNIKASI, DAN JASA KEUANGAN',
  '08': 'REKREASI, OLAHRAGA, DAN BUDAYA',
  '09': 'PENDIDIKAN',
  '10': 'PENYEDIAAN MAKANAN DAN MINUMAN/RESTORAN',
  '11': 'PERAWATAN PRIBADI DAN JASA LAINNYA',
};

export const KALBAR_KABKOTA_CODES = new Set(['6106', '6107', '6111', '6171', '6172']);
export const KALBAR_PROVINCE_CODE = '61';

export function isKalbarRilisRegion(
  r: Pick<RilisInflasiRecord, 'kodeKota' | 'provinsiKode'>
): boolean {
  return (
    r.provinsiKode === KALBAR_PROVINCE_CODE ||
    r.kodeKota === KALBAR_PROVINCE_CODE ||
    r.kodeKota === '6100' ||
    KALBAR_KABKOTA_CODES.has(r.kodeKota) ||
    /^61\d{2}$/.test(r.kodeKota)
  );
}

const MASTER_NODE_MAP = new Map(HIERARCHY_NODES.map((n) => [n.kode, n]));

const MONTH_NAME_MAP: Record<string, number> = {
  jan: 1,
  januari: 1,
  january: 1,
  feb: 2,
  februari: 2,
  february: 2,
  mar: 3,
  maret: 3,
  march: 3,
  apr: 4,
  april: 4,
  mei: 5,
  may: 5,
  jun: 6,
  juni: 6,
  june: 6,
  jul: 7,
  juli: 7,
  july: 7,
  agu: 8,
  agustus: 8,
  ags: 8,
  aug: 8,
  august: 8,
  sep: 9,
  sept: 9,
  september: 9,
  okt: 10,
  oktober: 10,
  oct: 10,
  october: 10,
  nov: 11,
  november: 11,
  nop: 11,
  des: 12,
  desember: 12,
  dec: 12,
  december: 12,
};

export function parseMonthValue(raw: unknown): number | null {
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    const m = Math.trunc(raw);
    return m >= 1 && m <= 12 ? m : null;
  }
  const s = String(raw ?? '').trim().toLowerCase();
  if (!s) return null;
  if (/^\d{1,2}$/.test(s)) {
    const m = Number(s);
    return m >= 1 && m <= 12 ? m : null;
  }
  const clean = s.replace(/[^a-z]/g, '');
  if (MONTH_NAME_MAP[clean]) return MONTH_NAME_MAP[clean];
  for (const [k, v] of Object.entries(MONTH_NAME_MAP)) {
    if (clean.startsWith(k)) return v;
  }
  return null;
}

export function normalizeRilisRegionCode(
  rawCode: string,
  rawName: string
): {
  kodeKota: string;
  rawKodeKota: string;
  namaKota: string;
  provinsiKode: string;
  provinsiNama: string;
  regionLevel: RilisRegionLevel;
} {
  const rawKodeKota = String(rawCode ?? '').trim().replace(/\.0+$/, '');
  const upperName = String(rawName ?? '').trim().toUpperCase();

  // Nasional detection
  if (
    rawKodeKota === '0' ||
    rawKodeKota === '00' ||
    rawKodeKota === '0000' ||
    rawKodeKota === '99' ||
    rawKodeKota === '9900' ||
    upperName === 'INDONESIA' ||
    upperName === 'NASIONAL' ||
    upperName.includes('NASIONAL') ||
    upperName === '90 KOTA' ||
    upperName.includes('150 KAB')
  ) {
    return {
      kodeKota: '00',
      rawKodeKota: rawKodeKota || '00',
      namaKota: upperName || 'INDONESIA (NASIONAL)',
      provinsiKode: '00',
      provinsiNama: 'NASIONAL',
      regionLevel: 'NASIONAL',
    };
  }

  // Province detection: 2-digit code (e.g. '61') or 4-digit ending in '00' (e.g. '6100') or name starts with PROV
  const isFourDigitProv = /^\d{4}$/.test(rawKodeKota) && rawKodeKota.endsWith('00');
  const isTwoDigitProv = /^\d{1,2}$/.test(rawKodeKota);
  const isProvByName = upperName.startsWith('PROV ') || upperName.startsWith('PROV.');

  if (isFourDigitProv || isTwoDigitProv || isProvByName) {
    const provCode = isFourDigitProv
      ? rawKodeKota.slice(0, 2)
      : isTwoDigitProv
      ? rawKodeKota.padStart(2, '0')
      : resolveProvCodeByName(upperName) ?? rawKodeKota.slice(0, 2);
    const provNama = PROVINCE_NAME_MAP[provCode] ?? upperName.replace(/^PROV\.?\s*/i, '').trim();
    return {
      kodeKota: provCode,
      rawKodeKota: rawKodeKota || provCode,
      namaKota: upperName || `PROV ${provNama}`,
      provinsiKode: provCode,
      provinsiNama: provNama,
      regionLevel: 'PROVINSI',
    };
  }

  // Kab/Kota
  const padded = /^\d+$/.test(rawKodeKota) && rawKodeKota.length <= 4 ? rawKodeKota.padStart(4, '0') : rawKodeKota;
  const provCode = /^\d{4}$/.test(padded) ? padded.slice(0, 2) : '61';
  const provNama = PROVINCE_NAME_MAP[provCode] ?? `PROVINSI ${provCode}`;

  return {
    kodeKota: padded,
    rawKodeKota: rawKodeKota || padded,
    namaKota: upperName || padded,
    provinsiKode: provCode,
    provinsiNama: provNama,
    regionLevel: 'KABKOTA',
  };
}

function resolveProvCodeByName(upperName: string): string | null {
  const clean = upperName.replace(/^PROV(INSI)?\.?\s*/i, '').trim();
  for (const [code, name] of Object.entries(PROVINCE_NAME_MAP)) {
    if (clean === name || clean.includes(name)) return code;
  }
  return null;
}

export function normalizeRilisCommodity(
  rawKode: string,
  rawNama: string,
  rawFlag: unknown,
  rawKelompok?: string
): {
  kodeKomoditas: string;
  rawKodeKomoditas: string;
  namaKomoditas: string;
  flag: 0 | 1 | 2 | 3;
  kelompokKode: string;
  kelompokNama: string;
} {
  const cleaned = String(rawKode ?? '').trim().replace(/\.0+$/, '');
  const upperNama = String(rawNama ?? '').trim().toUpperCase();

  let flagNum = Number(rawFlag);
  if (![0, 1, 2, 3].includes(flagNum)) {
    if (cleaned === '0' || upperNama === 'UMUM') flagNum = 0;
    else if (/^\d{1,2}$/.test(cleaned)) flagNum = 1;
    else if (/^\d{3}$/.test(cleaned)) flagNum = 2;
    else flagNum = 3;
  }
  const flag = flagNum as 0 | 1 | 2 | 3;

  let kodeKomoditas = cleaned;
  if (flag === 0 || cleaned === '0') {
    kodeKomoditas = '0';
  } else if (/^\d+$/.test(cleaned)) {
    if (flag === 1) kodeKomoditas = cleaned.padStart(2, '0');
    else if (flag === 2) kodeKomoditas = cleaned.padStart(3, '0');
    else kodeKomoditas = cleaned.padStart(7, '0');
  }

  const masterMeta = MASTER_NODE_MAP.get(kodeKomoditas);
  const kelompokKode =
    flag === 0
      ? '0'
      : masterMeta?.kelompokCode ??
        (/^\d{2,}/.test(kodeKomoditas) ? kodeKomoditas.slice(0, 2) : '01');

  const kelompokNama =
    rawKelompok && rawKelompok.trim()
      ? rawKelompok.trim().toUpperCase()
      : KELOMPOK_NAME_MAP[kelompokKode] ?? `KELOMPOK ${kelompokKode}`;

  return {
    kodeKomoditas,
    rawKodeKomoditas: cleaned,
    namaKomoditas: upperNama || masterMeta?.nama || kodeKomoditas,
    flag,
    kelompokKode,
    kelompokNama,
  };
}

function splitDelimitedLine(line: string, delimiter: string): string[] {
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

export function parseCsvTextToMatrix(rawText: string): string[][] {
  const cleanText = rawText.replace(/^\uFEFF/, '');
  const lines = cleanText.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (lines.length === 0) return [];

  const sample = lines.slice(0, Math.min(lines.length, 15));
  const hasTabs = sample.some((l) => l.includes('\t'));

  if (hasTabs) {
    return lines.map((line) => {
      let normalized = line.trim();
      if (normalized.startsWith('"') && normalized.includes('\t')) {
        const withoutTrailingComma = normalized.replace(/,+$/, '').trim();
        if (withoutTrailingComma.startsWith('"') && withoutTrailingComma.endsWith('"')) {
          normalized = withoutTrailingComma.slice(1, -1).replace(/""/g, '"');
        }
      }
      return normalized.split('\t').map((cell) =>
        cell
          .trim()
          .replace(/^"+|"+$/g, '')
          .replace(/""/g, '"')
          .replace(/",\s*"/g, ', ')
          .trim()
      );
    });
  }

  const sampleJoined = sample.join('\n');
  const semiCount = (sampleJoined.match(/;/g) || []).length;
  const commaCount = (sampleJoined.match(/,/g) || []).length;
  const delimiter = semiCount > commaCount ? ';' : ',';

  return lines.map((line) => splitDelimitedLine(line, delimiter));
}

function normalizeHeader(h: unknown): string {
  return String(h ?? '')
    .trim()
    .toLowerCase()
    .replace(/[_().-]+/g, ' ')
    .replace(/\s+/g, ' ');
}

function findHeaderCol(headers: string[], candidates: string[], exactFirst = true): number | null {
  if (exactFirst) {
    for (const c of candidates) {
      const idx = headers.findIndex((h) => h === c);
      if (idx !== -1) return idx;
    }
  }
  for (const c of candidates) {
    const idx = headers.findIndex((h) => h.includes(c));
    if (idx !== -1) return idx;
  }
  return null;
}

export function isKalbarOrNasionalBenchmark(
  r: Pick<RilisInflasiRecord, 'kodeKota' | 'provinsiKode' | 'regionLevel' | 'flag'>
): boolean {
  if (isKalbarRilisRegion(r)) return true;
  return (r.regionLevel === 'NASIONAL' || r.kodeKota === '00') && r.flag === 0;
}

export function inferRilisUploadMode(
  previews: ParsedSheetPreview[],
  parsedRecords: RilisInflasiRecord[]
): 'BASELINE' | 'BULANAN' {
  const uniqueMonths = new Set(parsedRecords.map((r) => `${r.tahun}-${r.bulan}`));
  if (uniqueMonths.size > 1 || previews.length > 1) return 'BASELINE';
  const names = previews.map((p) => p.fileName.toLowerCase()).join(' ');
  if (names.includes('gabungan') || names.includes('baseline') || names.includes('historis')) {
    return 'BASELINE';
  }
  return 'BULANAN';
}

export function autoDetectRilisMapping(matrix: unknown[][]): {
  headerRowIndex: number;
  headers: string[];
  mapping: RilisColumnMapping;
} {
  let headerRowIndex = 0;
  let bestScore = -1;
  let bestHeaders: string[] = [];

  for (let i = 0; i < Math.min(matrix.length, 20); i++) {
    const rawRow = matrix[i] ?? [];
    const normRow = rawRow.map(normalizeHeader);
    let score = 0;
    if (normRow.some((h) => h === 'tahun' || h === 'year' || h === 'thn')) score += 2;
    if (normRow.some((h) => h === 'bulan' || h === 'month' || h === 'bln')) score += 2;
    if (normRow.some((h) => h.includes('kota') || h.includes('wilayah'))) score += 3;
    if (normRow.some((h) => h === 'kode' || h.includes('kode komoditas'))) score += 3;
    if (normRow.some((h) => h === 'nama' || h.includes('komoditas'))) score += 2;
    if (normRow.some((h) => h.includes('inf') && (h.includes('mom') || h.includes('mtm')))) score += 3;
    if (normRow.some((h) => h.includes('andil'))) score += 2;
    if (normRow.some((h) => h === 'ihk')) score += 1;

    if (score > bestScore) {
      bestScore = score;
      headerRowIndex = i;
      bestHeaders = rawRow.map((c) => String(c ?? '').trim());
    }
  }

  const nh = bestHeaders.map(normalizeHeader);

  const mapping: RilisColumnMapping = {
    tahun: findHeaderCol(nh, ['tahun', 'thn', 'year']),
    bulan: findHeaderCol(nh, ['bulan', 'bln', 'month', 'periode']),
    kodeKota: findHeaderCol(nh, ['kode kota', 'kd kota', 'kdkota', 'kode wilayah', 'kdwil', 'kode kab']),
    namaKota: findHeaderCol(nh, [
      'nama kota',
      'namakota',
      'kab kota',
      'kabupaten kota',
      'nama wilayah',
      'wilayah',
      'daerah',
    ]),
    provinsiNama: findHeaderCol(nh, ['provinsi', 'nama provinsi', 'propinsi']),
    kodeKomoditas: findHeaderCol(nh, ['kode komoditas', 'kode', 'kd komoditas', 'kodekom', 'kdkom']),
    namaKomoditas: findHeaderCol(nh, ['nama komoditas', 'komoditas', 'nama', 'uraian', 'namakom']),
    flag: findHeaderCol(nh, ['flag', 'level', 'kode level']),
    kelompokNama: findHeaderCol(nh, ['kelompok pengeluaran', 'kelompok', 'nama kelompok']),
    nk: findHeaderCol(nh, ['nk', 'nilai konsumsi', 'nk0']),
    bobotSbh: findHeaderCol(nh, ['bobot sbh', 'bobot', 'timbangan', 'weight']),
    ihk: findHeaderCol(nh, ['ihk', 'indeks']),
    infMom: findHeaderCol(nh, ['inflasi mtm', 'inf mom', 'inf mtm', 'inflasi mom', 'mtm', 'mom', 'inflasi']),
    infYtd: findHeaderCol(nh, ['inflasi ytd', 'inf ytd', 'ytd']),
    infYoy: findHeaderCol(nh, ['inflasi yoy', 'inf yoy', 'yoy']),
    andilMom: findHeaderCol(nh, ['andil mtm', 'andil mom', 'andil']),
    andilYtd: findHeaderCol(nh, ['andil ytd']),
    andilYoy: findHeaderCol(nh, ['andil yoy']),
  };

  return { headerRowIndex, headers: bestHeaders, mapping };
}

function inferRegionFromText(text: string): { kode: string; nama: string } {
  const clean = text.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim();
  const codeMatch = clean.match(/\b(6100|6106|6107|6111|6171|6172|\d{4})\b/);
  if (codeMatch) {
    const norm = normalizeRilisRegionCode(codeMatch[1], clean);
    return { kode: norm.kodeKota, nama: norm.namaKota };
  }
  const upper = clean.toUpperCase();
  if (upper.includes('PONTIANAK')) return { kode: '6171', nama: 'KOTA PONTIANAK' };
  if (upper.includes('SINGKAWANG')) return { kode: '6172', nama: 'KOTA SINGKAWANG' };
  if (upper.includes('KETAPANG')) return { kode: '6106', nama: 'KAB KETAPANG' };
  if (upper.includes('SINTANG')) return { kode: '6107', nama: 'KAB SINTANG' };
  if (upper.includes('KAYONG')) return { kode: '6111', nama: 'KAB KAYONG UTARA' };
  if (upper.includes('KALBAR') || upper.includes('KALIMANTAN BARAT')) {
    return { kode: '61', nama: 'PROV KALIMANTAN BARAT' };
  }
  return { kode: '', nama: clean ? clean.toUpperCase() : '' };
}

export function getMissingRequiredFields(
  mapping: RilisColumnMapping,
  fallbackTahun: number | null,
  fallbackBulan: number | null,
  fallbackKodeKota: string
): RilisColumnField[] {
  const missing: RilisColumnField[] = [];
  if (mapping.tahun === null && !fallbackTahun) missing.push('tahun');
  if (mapping.bulan === null && !fallbackBulan) missing.push('bulan');
  if (mapping.kodeKota === null && mapping.namaKota === null && !fallbackKodeKota.trim()) {
    missing.push('kodeKota');
  }
  if (mapping.kodeKomoditas === null && mapping.namaKomoditas === null) {
    missing.push('kodeKomoditas');
  }
  if (mapping.infMom === null && mapping.infYoy === null && mapping.andilMom === null && mapping.andilYoy === null) {
    missing.push('infMom');
  }
  return missing;
}

export async function inspectRilisFiles(
  filesOrTexts: Array<{ file?: File; text?: string; fileName: string }>
): Promise<ParsedSheetPreview[]> {
  const previews: ParsedSheetPreview[] = [];

  for (const item of filesOrTexts) {
    const lower = item.fileName.toLowerCase();
    if (item.text !== undefined || lower.endsWith('.csv') || lower.endsWith('.tsv') || lower.endsWith('.txt')) {
      const rawText = item.text !== undefined ? item.text : await item.file!.text();
      const matrix = parseCsvTextToMatrix(rawText);
      if (matrix.length < 2) continue;
      const { headerRowIndex, headers, mapping } = autoDetectRilisMapping(matrix);
      const inferred = inferRegionFromText(item.fileName);
      const dataRows = matrix.slice(headerRowIndex + 1).filter((r) => r.some((c) => String(c ?? '').trim() !== ''));
      const sampleRows = dataRows.slice(0, 4).map((r) => r.map((c) => String(c ?? '')));

      const firstTahun = mapping.tahun !== null ? parseFlexibleNumber(dataRows[0]?.[mapping.tahun]) : null;
      const firstBulan = mapping.bulan !== null ? parseMonthValue(dataRows[0]?.[mapping.bulan]) : null;

      previews.push({
        sheetId: `${item.fileName}::CSV`,
        fileName: item.fileName,
        sheetName: 'CSV',
        headerRowIndex,
        headers,
        sampleRows,
        totalDataRows: dataRows.length,
        matrix,
        mapping,
        fallbackTahun: firstTahun ? Math.trunc(firstTahun) : null,
        fallbackBulan: firstBulan,
        fallbackKodeKota: inferred.kode,
        fallbackNamaKota: inferred.nama,
        missingRequiredFields: getMissingRequiredFields(
          mapping,
          firstTahun ? Math.trunc(firstTahun) : null,
          firstBulan,
          inferred.kode
        ),
      });
    } else if (item.file) {
      const buffer = await item.file.arrayBuffer();
      const workbook = XLSX.read(buffer, { type: 'array' });
      for (const sheetName of workbook.SheetNames) {
        const sheet = workbook.Sheets[sheetName];
        const matrix = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: '' }) as unknown[][];
        if (matrix.length < 2) continue;
        const { headerRowIndex, headers, mapping } = autoDetectRilisMapping(matrix);
        const inferred = inferRegionFromText(`${sheetName} ${item.fileName}`);
        const dataRows = matrix.slice(headerRowIndex + 1).filter((r) => r.some((c) => String(c ?? '').trim() !== ''));
        if (dataRows.length === 0) continue;
        const sampleRows = dataRows.slice(0, 4).map((r) => r.map((c) => String(c ?? '')));

        const firstTahun = mapping.tahun !== null ? parseFlexibleNumber(dataRows[0]?.[mapping.tahun]) : null;
        const firstBulan = mapping.bulan !== null ? parseMonthValue(dataRows[0]?.[mapping.bulan]) : null;

        previews.push({
          sheetId: `${item.fileName}::${sheetName}`,
          fileName: item.fileName,
          sheetName,
          headerRowIndex,
          headers,
          sampleRows,
          totalDataRows: dataRows.length,
          matrix,
          mapping,
          fallbackTahun: firstTahun ? Math.trunc(firstTahun) : null,
          fallbackBulan: firstBulan,
          fallbackKodeKota: inferred.kode,
          fallbackNamaKota: inferred.nama,
          missingRequiredFields: getMissingRequiredFields(
            mapping,
            firstTahun ? Math.trunc(firstTahun) : null,
            firstBulan,
            inferred.kode
          ),
        });
      }
    }
  }

  return previews;
}

export function parseSheetsWithMapping(previews: ParsedSheetPreview[]): RilisInflasiRecord[] {
  const rawRecords: RilisInflasiRecord[] = [];
  const umumNkLookup = new Map<string, number>(); // `${tahun}|${bulan}|${kodeKota}` -> UMUM NK

  for (const sheet of previews) {
    const m = sheet.mapping;
    const rows = sheet.matrix.slice(sheet.headerRowIndex + 1);

    for (const row of rows) {
      if (!row || row.every((c) => String(c ?? '').trim() === '')) continue;

      const rawTahun = m.tahun !== null ? parseFlexibleNumber(row[m.tahun]) : sheet.fallbackTahun;
      const rawBulan = m.bulan !== null ? parseMonthValue(row[m.bulan]) : sheet.fallbackBulan;
      if (!rawTahun || !rawBulan) continue;

      const tahun = Math.trunc(rawTahun);
      const bulan = Math.trunc(rawBulan);
      if (tahun < 2000 || tahun > 2100 || bulan < 1 || bulan > 12) continue;

      const rawKodeKota = m.kodeKota !== null ? String(row[m.kodeKota] ?? '').trim() : sheet.fallbackKodeKota;
      const rawNamaKota = m.namaKota !== null ? String(row[m.namaKota] ?? '').trim() : sheet.fallbackNamaKota;
      if (!rawKodeKota && !rawNamaKota) continue;

      const regionMeta = normalizeRilisRegionCode(rawKodeKota || rawNamaKota, rawNamaKota || rawKodeKota);
      const explicitProv = m.provinsiNama !== null ? String(row[m.provinsiNama] ?? '').trim().toUpperCase() : '';
      if (explicitProv) {
        regionMeta.provinsiNama = explicitProv.replace(/^PROV(INSI)?\.?\s*/i, '').trim();
      }

      const rawKodeKom = m.kodeKomoditas !== null ? String(row[m.kodeKomoditas] ?? '').trim() : '';
      const rawNamaKom = m.namaKomoditas !== null ? String(row[m.namaKomoditas] ?? '').trim() : '';
      if (!rawKodeKom && !rawNamaKom) continue;

      const rawFlag = m.flag !== null ? row[m.flag] : undefined;
      const rawKelompok = m.kelompokNama !== null ? String(row[m.kelompokNama] ?? '').trim() : undefined;
      const commMeta = normalizeRilisCommodity(rawKodeKom || rawNamaKom, rawNamaKom || rawKodeKom, rawFlag, rawKelompok);

      if (!isKalbarOrNasionalBenchmark({ ...regionMeta, flag: commMeta.flag })) continue;

      const nkVal = m.nk !== null ? parseFlexibleNumber(row[m.nk]) : null;
      const bobotVal = m.bobotSbh !== null ? parseFlexibleNumber(row[m.bobotSbh]) : null;
      const ihk = (m.ihk !== null ? parseFlexibleNumber(row[m.ihk]) : null) ?? 100;
      const infMom = (m.infMom !== null ? parseFlexibleNumber(row[m.infMom]) : null) ?? 0;
      const infYtd = (m.infYtd !== null ? parseFlexibleNumber(row[m.infYtd]) : null) ?? 0;
      const infYoy = (m.infYoy !== null ? parseFlexibleNumber(row[m.infYoy]) : null) ?? 0;
      const andilMom = (m.andilMom !== null ? parseFlexibleNumber(row[m.andilMom]) : null) ?? 0;
      const andilYtd = (m.andilYtd !== null ? parseFlexibleNumber(row[m.andilYtd]) : null) ?? 0;
      const andilYoy = (m.andilYoy !== null ? parseFlexibleNumber(row[m.andilYoy]) : null) ?? 0;

      if (commMeta.flag === 0 && nkVal !== null && nkVal > 0) {
        umumNkLookup.set(`${tahun}|${bulan}|${regionMeta.kodeKota}`, nkVal);
      }

      rawRecords.push({
        tahun,
        bulan,
        kodeKota: regionMeta.kodeKota,
        rawKodeKota: regionMeta.rawKodeKota,
        namaKota: regionMeta.namaKota,
        provinsiKode: regionMeta.provinsiKode,
        provinsiNama: regionMeta.provinsiNama,
        regionLevel: regionMeta.regionLevel,
        kodeKomoditas: commMeta.kodeKomoditas,
        rawKodeKomoditas: commMeta.rawKodeKomoditas,
        namaKomoditas: commMeta.namaKomoditas,
        flag: commMeta.flag,
        kelompokKode: commMeta.kelompokKode,
        kelompokNama: commMeta.kelompokNama,
        nk: nkVal,
        bobotSbh: bobotVal,
        ihk,
        infMom,
        infYtd,
        infYoy,
        andilMom,
        andilYtd,
        andilYoy,
      });
    }
  }

  // Derive bobotSbh from NK / NK_UMUM * 100 when bobotSbh is missing and NK is available
  for (const r of rawRecords) {
    if ((r.bobotSbh === null || r.bobotSbh === 0) && r.nk !== null && r.nk > 0) {
      const umumNk = umumNkLookup.get(`${r.tahun}|${r.bulan}|${r.kodeKota}`);
      if (umumNk && umumNk > 0) {
        r.bobotSbh = (r.nk / umumNk) * 100;
      }
    }
  }

  return rawRecords;
}

export function buildRecordCompositeKey(r: Pick<RilisInflasiRecord, 'tahun' | 'bulan' | 'kodeKota' | 'flag' | 'kodeKomoditas'>): string {
  return `${r.tahun}|${r.bulan}|${r.kodeKota}|${r.flag}|${r.kodeKomoditas}`;
}

export function mergeRilisRecords(
  existing: RilisInflasiRecord[],
  incoming: RilisInflasiRecord[]
): {
  merged: RilisInflasiRecord[];
  insertedCount: number;
  overwrittenCount: number;
  periodsCovered: string[];
} {
  const map = new Map<string, RilisInflasiRecord>();
  const latestSbhByRegionComm = new Map<string, { nk: number | null; bobotSbh: number | null }>();

  for (const r of existing) {
    map.set(buildRecordCompositeKey(r), r);
    if ((r.nk !== null && r.nk > 0) || (r.bobotSbh !== null && r.bobotSbh > 0)) {
      latestSbhByRegionComm.set(`${r.kodeKota}|${r.flag}|${r.kodeKomoditas}`, {
        nk: r.nk,
        bobotSbh: r.bobotSbh,
      });
    }
  }

  let insertedCount = 0;
  let overwrittenCount = 0;
  const periodsSet = new Set<string>();

  for (const r of incoming) {
    const key = buildRecordCompositeKey(r);
    const prev = map.get(key);
    const fallbackSbh = latestSbhByRegionComm.get(`${r.kodeKota}|${r.flag}|${r.kodeKomoditas}`);

    const resolvedNk = r.nk !== null ? r.nk : prev?.nk ?? fallbackSbh?.nk ?? null;
    const resolvedBobot = r.bobotSbh !== null ? r.bobotSbh : prev?.bobotSbh ?? fallbackSbh?.bobotSbh ?? null;

    if (prev) {
      overwrittenCount++;
    } else {
      insertedCount++;
    }

    map.set(key, {
      ...r,
      nk: resolvedNk,
      bobotSbh: resolvedBobot,
    });
    periodsSet.add(`${r.tahun}-${String(r.bulan).padStart(2, '0')}`);
  }

  const merged = Array.from(map.values()).sort((a, b) => {
    if (a.tahun !== b.tahun) return a.tahun - b.tahun;
    if (a.bulan !== b.bulan) return a.bulan - b.bulan;
    if (a.kodeKota !== b.kodeKota) return a.kodeKota.localeCompare(b.kodeKota);
    if (a.flag !== b.flag) return a.flag - b.flag;
    return a.kodeKomoditas.localeCompare(b.kodeKomoditas);
  });

  return {
    merged,
    insertedCount,
    overwrittenCount,
    periodsCovered: Array.from(periodsSet).sort(),
  };
}

export function formatShortBulanTahun(year: number, month: number): string {
  const label = BULAN_OPTIONS.find((b) => b.value === month)?.label ?? String(month);
  return `${label.slice(0, 3)} ${year}`;
}

export function formatFullBulanTahun(year: number, month: number): string {
  const label = BULAN_OPTIONS.find((b) => b.value === month)?.label ?? String(month);
  return `${label} ${year}`;
}

export function computeCoverageMatrix(records: RilisInflasiRecord[]): RegionCoverageSummary[] {
  const byRegion = new Map<
    string,
    {
      kodeKota: string;
      namaKota: string;
      provinsiKode: string;
      provinsiNama: string;
      regionLevel: RilisRegionLevel;
      months: Set<string>;
    }
  >();

  for (const r of records) {
    let entry = byRegion.get(r.kodeKota);
    if (!entry) {
      entry = {
        kodeKota: r.kodeKota,
        namaKota: r.namaKota,
        provinsiKode: r.provinsiKode,
        provinsiNama: r.provinsiNama,
        regionLevel: r.regionLevel,
        months: new Set(),
      };
      byRegion.set(r.kodeKota, entry);
    }
    entry.months.add(`${r.tahun}-${String(r.bulan).padStart(2, '0')}`);
  }

  const summaries: RegionCoverageSummary[] = [];
  for (const entry of byRegion.values()) {
    const sortedKeys = Array.from(entry.months).sort();
    const first = sortedKeys[0] ?? '';
    const last = sortedKeys[sortedKeys.length - 1] ?? '';

    const parseYM = (ym: string) => {
      const [y, m] = ym.split('-').map(Number);
      return formatShortBulanTahun(y, m);
    };

    // Check baseline Jan 2024 - Oct 2026 (34 months)
    let baselineMatched = 0;
    for (let serial = 2024 * 12 + 0; serial <= 2026 * 12 + 9; serial++) {
      const y = Math.floor(serial / 12);
      const m = (serial % 12) + 1;
      if (entry.months.has(`${y}-${String(m).padStart(2, '0')}`)) baselineMatched++;
    }
    const hasBaselineRange = baselineMatched === 34;

    const minLabel = first ? parseYM(first) : '—';
    const maxLabel = last ? parseYM(last) : '—';
    const rangeStr = first === last ? minLabel : `${minLabel} – ${maxLabel}`;
    const statusLabel = hasBaselineRange
      ? `${rangeStr} (Lengkap ${sortedKeys.length} bln)`
      : `${rangeStr} (${sortedKeys.length} bln tersedia)`;

    summaries.push({
      kodeKota: entry.kodeKota,
      namaKota: entry.namaKota,
      provinsiKode: entry.provinsiKode,
      provinsiNama: entry.provinsiNama,
      regionLevel: entry.regionLevel,
      isKalbar: entry.provinsiKode === KALBAR_PROVINCE_CODE || entry.kodeKota === KALBAR_PROVINCE_CODE,
      monthKeys: sortedKeys,
      minPeriodLabel: minLabel,
      maxPeriodLabel: maxLabel,
      monthCount: sortedKeys.length,
      hasBaselineRange,
      latestPeriodLabel: maxLabel,
      statusLabel,
    });
  }

  return summaries.sort((a, b) => {
    if (a.isKalbar !== b.isKalbar) return a.isKalbar ? -1 : 1;
    if (a.regionLevel !== b.regionLevel) {
      const order: Record<RilisRegionLevel, number> = { NASIONAL: 0, PROVINSI: 1, KABKOTA: 2 };
      return order[a.regionLevel] - order[b.regionLevel];
    }
    return a.kodeKota.localeCompare(b.kodeKota);
  });
}
