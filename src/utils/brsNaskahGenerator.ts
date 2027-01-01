import type { RilisInflasiRecord } from '../types/rilisInflasi';
import { formatFullBulanTahun, KALBAR_PROVINCE_CODE } from './rilisInflasiParser';
import {
  type BrsTabel1KelompokRow,
  getBrsKabKotaGeneralTable,
  getBrsTabel1Kelompok,
} from './rilisInflasiAnalytics';
import { BULAN_OPTIONS } from '../data/regions';
import { escapeAndItalicizeHtml } from './brsItalicize';

export interface BrsNaskahOptions {
  nomorBrs?: string;
  tanggalRilis?: string;
  judul?: string;
}

export interface BrsNaskahSubKelompok {
  kode: string;
  nomor: string; // e.g. '1.1'
  judul: string;
  paragraphs: string[];
}

export interface BrsTabel2Row {
  label: string;
  values: Array<number | null>; // [tahun-2, tahun-1, tahun]
}

export interface BrsTabel3Row {
  no: number | null;
  kodeKota: string;
  namaTabel: string;
  namaNarasi: string;
  footnote: string;
  ihk: number;
  infMom: number;
  infYoy: number;
  infYtd: number;
  isProvinsi: boolean;
}

export interface BrsNaskahDocument {
  tahun: number;
  bulan: number;
  activeRegion: string;
  regionDisplayName: string; // e.g. 'Provinsi Kalimantan Barat'
  periodLabel: string;
  prevYear: number;
  prevYearPeriodLabel: string;
  prevMonthPeriodLabel: string;
  nomorBrs: string;
  tanggalRilis: string;
  judul: string;
  coverHighlight: string;
  isProvinceView: boolean;
  hasData: boolean;
  ringkasanBullets: string[];
  bagian1Intro: string;
  tabel1: {
    umum: BrsTabel1KelompokRow | null;
    rows: BrsTabel1KelompokRow[];
  };
  bagian1AfterTabel: string[];
  subBagianKelompok: BrsNaskahSubKelompok[];
  bagian2: {
    intro: string;
    years: [number, number, number];
    rows: BrsTabel2Row[];
  };
  bagian3: {
    intro: string;
    rows: BrsTabel3Row[];
    provRow: BrsTabel3Row | null;
    footnotes: string[];
  } | null;
}

const PRESERVED_ACRONYMS = new Set([
  'SKM',
  'SPM',
  'SKT',
  'LPG',
  'BBM',
  'BPJS',
  'PDAM',
  'PLN',
  'AC',
  'TV',
  'LED',
  'LCD',
  'USB',
  'DVD',
  'CD',
  'SIM',
  'STNK',
  'KTP',
  'KK',
  'SD',
  'SMP',
  'SMA',
  'SMK',
  'TK',
  'PAUD',
  'UHT',
  'AMDK',
  'ATM',
  'HP',
  'PC',
  'KB',
  'RS',
  'UGD',
  'ICU',
  'OBH',
  'P3K',
  'IHK',
  'BPS',
  'WIFI',
  'PBB',
]);

const KALBAR_REGION_META: Record<
  string,
  { namaTabel: string; namaNarasi: string; footnote: string; order: number }
> = {
  '6106': {
    namaTabel: 'Kab. Ketapang',
    namaNarasi: 'Kabupaten Ketapang',
    footnote: '¹⁾',
    order: 1,
  },
  '6107': {
    namaTabel: 'Sintang',
    namaNarasi: 'Sintang',
    footnote: '³⁾',
    order: 2,
  },
  '6111': {
    namaTabel: 'Kab. Kayong Utara',
    namaNarasi: 'Kabupaten Kayong Utara',
    footnote: '¹⁾',
    order: 3,
  },
  '6171': {
    namaTabel: 'Kota Pontianak',
    namaNarasi: 'Kota Pontianak',
    footnote: '²⁾',
    order: 4,
  },
  '6172': {
    namaTabel: 'Kota Singkawang',
    namaNarasi: 'Kota Singkawang',
    footnote: '²⁾',
    order: 5,
  },
};

const INDONESIAN_WORDS: Record<number, string> = {
  0: 'nol',
  1: 'satu',
  2: 'dua',
  3: 'tiga',
  4: 'empat',
  5: 'lima',
  6: 'enam',
  7: 'tujuh',
  8: 'delapan',
  9: 'sembilan',
  10: 'sepuluh',
  11: 'sebelas',
  12: 'dua belas',
};

function toWord(n: number, capitalize = false): string {
  const base = INDONESIAN_WORDS[n] ?? String(n);
  if (!capitalize) return base;
  return base.charAt(0).toUpperCase() + base.slice(1);
}

export function formatIdDecimal(val: number | null, digits = 2): string {
  if (val === null || !Number.isFinite(val)) return '—';
  const threshold = Math.pow(10, -digits) / 2;
  const normalized = Math.abs(val) < threshold ? 0 : val;
  return normalized.toFixed(digits).replace('.', ',');
}

export function formatIdAbs(val: number, digits = 2): string {
  return formatIdDecimal(Math.abs(val), digits);
}

export function formatIdAndilTable(val: number | null): string {
  if (val === null || !Number.isFinite(val)) return '—';
  if (Math.abs(val) < 1e-6) return '0,00';
  if (Math.abs(val) < 0.005) return '~0';
  return formatIdDecimal(val, 2);
}

function getDefaultReleaseDate(tahun: number, bulan: number): string {
  const nextMonth = bulan === 12 ? 1 : bulan + 1;
  const nextYear = bulan === 12 ? tahun + 1 : tahun;
  const label = BULAN_OPTIONS.find((b) => b.value === nextMonth)?.label ?? String(nextMonth);
  return `1 ${label} ${nextYear}`;
}

export function getDefaultNomorBrs(tahun: number, bulan: number): string {
  const releaseMonth = bulan === 12 ? 1 : bulan + 1;
  const mm = String(releaseMonth).padStart(2, '0');
  const thRoman = tahun >= 2026 ? `XXIX` : `XXVIII`;
  return `No. .../${mm}/61/Th. ${thRoman}`;
}

/**
 * Accepts flexible user input for Nomor BRS:
 * - empty => default "No. .../MM/61/Th. XXIX"
 * - digits only (e.g. "73") => "No. 73/MM/61/Th. XXIX"
 * - without "No." prefix (e.g. "73/12/61/Th. XXIX") => "No. 73/12/61/Th. XXIX"
 * - full string starting with "No." => preserved as typed
 */
export function formatNomorBrsInput(raw: string, tahun: number, bulan: number): string {
  const trimmed = raw.trim();
  if (!trimmed) return getDefaultNomorBrs(tahun, bulan);
  if (/^\d+[A-Za-z-]*$/.test(trimmed)) {
    const releaseMonth = bulan === 12 ? 1 : bulan + 1;
    const mm = String(releaseMonth).padStart(2, '0');
    const thRoman = tahun >= 2026 ? `XXIX` : `XXVIII`;
    return `No. ${trimmed}/${mm}/61/Th. ${thRoman}`;
  }
  if (/^no\.?\s+/i.test(trimmed)) {
    return trimmed.replace(/^no\.?\s+/i, 'No. ');
  }
  return `No. ${trimmed}`;
}

function formatRegionDisplayName(kodeKota: string, rawLabel: string): string {
  if (kodeKota === KALBAR_PROVINCE_CODE || kodeKota === '6100') {
    return 'Provinsi Kalimantan Barat';
  }
  const meta = KALBAR_REGION_META[kodeKota];
  if (meta) return meta.namaNarasi;
  return rawLabel
    .toLowerCase()
    .replace(/\bprov\b/gi, 'Provinsi')
    .replace(/\bkab\b\.?/gi, 'Kabupaten')
    .replace(/\b\w/g, (c) => c.toUpperCase())
    .trim();
}

export function getDefaultJudulBrs(
  tahun: number,
  bulan: number,
  activeRegion: string,
  activeRegionLabel: string
): string {
  const regionDisplayName = formatRegionDisplayName(activeRegion, activeRegionLabel);
  const periodLabel = formatFullBulanTahun(tahun, bulan);
  return `Perkembangan Indeks Harga Konsumen ${regionDisplayName} ${periodLabel}`;
}

function lowerPreserveAcronyms(text: string): string {
  const cleaned = text.trim().replace(/\s+/g, ' ');
  if (!cleaned) return '';
  return cleaned
    .split(' ')
    .map((token) => {
      // Handle slash-separated words or parenthesized acronyms like (SKM), ikan bandeng/ikan bolu
      return token
        .split(/(\/|\(|\)|,)/)
        .map((part) => {
          if (!part || part === '/' || part === '(' || part === ')' || part === ',') return part;
          const upper = part.toUpperCase();
          if (PRESERVED_ACRONYMS.has(upper)) return upper;
          return part.toLowerCase();
        })
        .join('');
    })
    .join(' ');
}

function joinIndonesianList(items: string[], useSemicolon = false): string {
  if (items.length === 0) return '';
  if (items.length === 1) return items[0];
  if (items.length === 2) {
    return useSemicolon ? `${items[0]}; dan ${items[1]}` : `${items[0]} dan ${items[1]}`;
  }
  const head = items.slice(0, -1).join(useSemicolon ? '; ' : ', ');
  const tail = items[items.length - 1];
  return useSemicolon ? `${head}; dan ${tail}` : `${head}, dan ${tail}`;
}

function getInflasiWord(val: number): 'inflasi' | 'deflasi' | 'stabil' {
  if (val > 0.004999) return 'inflasi';
  if (val < -0.004999) return 'deflasi';
  return 'stabil';
}

function getArahWord(val: number): 'kenaikan' | 'penurunan' | 'stabilitas' {
  if (val > 0.004999) return 'kenaikan';
  if (val < -0.004999) return 'penurunan';
  return 'stabilitas';
}

export function roundAndilTwo(val: number): number {
  if (!Number.isFinite(val)) return 0;
  const rounded = Math.sign(val) * (Math.round((Math.abs(val) + 1e-12) * 100) / 100);
  return Object.is(rounded, -0) || Math.abs(rounded) < 1e-9 ? 0 : rounded;
}

export const ANDIL_POS_EXACT = 0.01 - 1e-9;
export const ANDIL_NEG_EXACT = -0.01 + 1e-9;

export function isAndilHighlightedPos(val: number): boolean {
  return Number.isFinite(val) && val >= ANDIL_POS_EXACT;
}

export function isAndilHighlightedNeg(val: number): boolean {
  return Number.isFinite(val) && val <= ANDIL_NEG_EXACT;
}

function buildGroupedAndilClauses(
  items: RilisInflasiRecord[],
  field: 'andilYoy' | 'andilMom',
  sign: 'pos' | 'neg',
  maxItems = 40
): string {
  const filtered = items
    .filter((r) => {
      const v = r[field];
      return sign === 'pos' ? isAndilHighlightedPos(v) : isAndilHighlightedNeg(v);
    })
    .sort((a, b) => Math.abs(b[field]) - Math.abs(a[field]))
    .slice(0, maxItems);

  if (filtered.length === 0) return '';

  // Group by rounded 2-decimal absolute magnitude preserving descending order
  const groups: Array<{ mag: number; names: string[] }> = [];
  for (const r of filtered) {
    const mag = Math.abs(roundAndilTwo(r[field]));
    const name = lowerPreserveAcronyms(r.namaKomoditas);
    const last = groups[groups.length - 1];
    if (last && Math.abs(last.mag - mag) < 1e-6) {
      last.names.push(name);
    } else {
      groups.push({ mag, names: [name] });
    }
  }

  const clauses = groups.map((g) => {
    const valStr = formatIdDecimal(g.mag, 2);
    if (g.names.length === 1) {
      return `${g.names[0]} sebesar ${valStr} persen`;
    }
    return `${joinIndonesianList(g.names)} masing-masing sebesar ${valStr} persen`;
  });

  return joinIndonesianList(clauses, true);
}

function formatGroupRatesSentence(
  rows: BrsTabel1KelompokRow[],
  field: 'infYoy' | 'andilYoy',
  mode: 'rate' | 'andil'
): string {
  const posRows = rows.filter((r) => r[field] > 0.004999);
  const negRows = rows.filter((r) => r[field] < -0.004999);
  const zeroRows = rows.filter((r) => Math.abs(r[field]) <= 0.004999);

  const labelPhrase = (r: BrsTabel1KelompokRow) =>
    `kelompok ${lowerPreserveAcronyms(r.kelompokNama)} sebesar ${formatIdAbs(r[field], 2)} persen`;

  const parts: string[] = [];
  if (mode === 'rate') {
    if (posRows.length > 0) {
      const lead =
        posRows.length === rows.length
          ? `Inflasi y-on-y terjadi karena adanya kenaikan harga yang ditunjukkan oleh naiknya ${toWord(
              posRows.length
            )} indeks kelompok pengeluaran, yaitu: `
          : `Inflasi y-on-y dipengaruhi oleh kenaikan indeks pada ${toWord(
              posRows.length
            )} kelompok pengeluaran, yaitu: `;
      parts.push(`${lead}${joinIndonesianList(posRows.map(labelPhrase), true)}.`);
    }
    if (negRows.length > 0) {
      const lead =
        posRows.length === 0
          ? `Deflasi y-on-y terjadi karena adanya penurunan harga yang ditunjukkan oleh turunnya ${toWord(
              negRows.length
            )} indeks kelompok pengeluaran, yaitu: `
          : `Sementara itu, kelompok yang mengalami penurunan indeks yaitu: `;
      parts.push(`${lead}${joinIndonesianList(negRows.map(labelPhrase), true)}.`);
    }
    if (zeroRows.length > 0 && (posRows.length > 0 || negRows.length > 0)) {
      const names = zeroRows.map((r) => `kelompok ${lowerPreserveAcronyms(r.kelompokNama)}`);
      parts.push(
        `${toWord(zeroRows.length, true)} kelompok tidak mengalami perubahan indeks, yaitu: ${joinIndonesianList(
          names
        )}.`
      );
    }
  } else {
    if (posRows.length > 0) {
      const lead =
        posRows.length === rows.length
          ? `${toWord(posRows.length)} kelompok pengeluaran memberikan andil/sumbangan inflasi y-on-y, yaitu: `
          : `${toWord(posRows.length)} kelompok pengeluaran memberikan andil/sumbangan inflasi y-on-y, yaitu: `;
      parts.push(`${lead}${joinIndonesianList(posRows.map(labelPhrase), true)}.`);
    }
    if (negRows.length > 0) {
      const lead =
        posRows.length > 0
          ? `Sebaliknya, ${toWord(negRows.length)} kelompok memberikan andil/sumbangan deflasi y-on-y, yaitu: `
          : `${toWord(negRows.length)} kelompok pengeluaran memberikan andil/sumbangan deflasi y-on-y, yaitu: `;
      parts.push(`${lead}${joinIndonesianList(negRows.map(labelPhrase), true)}.`);
    }
    if (zeroRows.length > 0) {
      const names = zeroRows.map((r) => `kelompok ${lowerPreserveAcronyms(r.kelompokNama)}`);
      parts.push(
        `Sementara itu, ${joinIndonesianList(names)} memberikan andil/sumbangan yang relatif kecil atau tidak signifikan terhadap inflasi y-on-y.`
      );
    }
  }

  return parts.join(' ');
}

function buildSubKelompokSentence(subRows: RilisInflasiRecord[]): string {
  if (subRows.length === 0) return '';
  if (subRows.length === 1) {
    const s = subRows[0];
    const name = lowerPreserveAcronyms(s.namaKomoditas);
    const kind = getInflasiWord(s.infYoy);
    if (kind === 'stabil') {
      return `Kelompok ini hanya terdiri dari satu subkelompok, yaitu subkelompok ${name} yang tidak mengalami perubahan indeks.`;
    }
    return `Kelompok ini hanya terdiri dari satu subkelompok, yaitu subkelompok ${name} yang mengalami ${kind} y-on-y sebesar ${formatIdAbs(
      s.infYoy,
      2
    )} persen.`;
  }

  const pos = subRows.filter((s) => s.infYoy > 0.004999).sort((a, b) => b.infYoy - a.infYoy);
  const neg = subRows.filter((s) => s.infYoy < -0.004999).sort((a, b) => a.infYoy - b.infYoy);
  const zero = subRows.filter((s) => Math.abs(s.infYoy) <= 0.004999);
  const total = subRows.length;

  const sentences: string[] = [];

  if (pos.length === total) {
    if (total === 2) {
      sentences.push(
        `Seluruh subkelompok pada kelompok ini mengalami inflasi y-on-y, yaitu subkelompok ${lowerPreserveAcronyms(
          pos[0].namaKomoditas
        )} sebesar ${formatIdAbs(pos[0].infYoy, 2)} persen dan subkelompok ${lowerPreserveAcronyms(
          pos[1].namaKomoditas
        )} sebesar ${formatIdAbs(pos[1].infYoy, 2)} persen.`
      );
    } else {
      sentences.push(
        `Seluruh subkelompok pada kelompok ini mengalami inflasi y-on-y. Subkelompok yang mengalami inflasi y-on-y tertinggi, yaitu subkelompok ${lowerPreserveAcronyms(
          pos[0].namaKomoditas
        )} sebesar ${formatIdAbs(
          pos[0].infYoy,
          2
        )} persen, sedangkan terendah yaitu subkelompok ${lowerPreserveAcronyms(
          pos[pos.length - 1].namaKomoditas
        )} sebesar ${formatIdAbs(pos[pos.length - 1].infYoy, 2)} persen.`
      );
    }
    return sentences.join(' ');
  }

  if (neg.length === total) {
    if (total === 2) {
      sentences.push(
        `Seluruh subkelompok pada kelompok ini mengalami deflasi y-on-y, yaitu subkelompok ${lowerPreserveAcronyms(
          neg[0].namaKomoditas
        )} sebesar ${formatIdAbs(neg[0].infYoy, 2)} persen dan subkelompok ${lowerPreserveAcronyms(
          neg[1].namaKomoditas
        )} sebesar ${formatIdAbs(neg[1].infYoy, 2)} persen.`
      );
    } else {
      sentences.push(
        `Seluruh subkelompok pada kelompok ini mengalami deflasi y-on-y. Subkelompok yang mengalami deflasi y-on-y terdalam, yaitu subkelompok ${lowerPreserveAcronyms(
          neg[0].namaKomoditas
        )} sebesar ${formatIdAbs(
          neg[0].infYoy,
          2
        )} persen, sedangkan terendah yaitu subkelompok ${lowerPreserveAcronyms(
          neg[neg.length - 1].namaKomoditas
        )} sebesar ${formatIdAbs(neg[neg.length - 1].infYoy, 2)} persen.`
      );
    }
    return sentences.join(' ');
  }

  if (pos.length > 0 && neg.length > 0 && zero.length > 0) {
    sentences.push(
      `${toWord(pos.length, true)} dari ${toWord(
        total
      )} subkelompok pada kelompok ini mengalami inflasi y-on-y. ${toWord(
        neg.length,
        true
      )} subkelompok mengalami deflasi y-on-y. Sementara itu, ${toWord(
        zero.length
      )} subkelompok lainnya tidak mengalami perubahan indeks.`
    );
    if (pos.length === 1) {
      sentences.push(
        `Subkelompok yang mengalami inflasi y-on-y yaitu subkelompok ${lowerPreserveAcronyms(
          pos[0].namaKomoditas
        )} sebesar ${formatIdAbs(pos[0].infYoy, 2)} persen.`
      );
    } else {
      sentences.push(
        `Subkelompok yang mengalami inflasi y-on-y tertinggi, yaitu subkelompok ${lowerPreserveAcronyms(
          pos[0].namaKomoditas
        )} sebesar ${formatIdAbs(
          pos[0].infYoy,
          2
        )} persen, sedangkan terendah yaitu subkelompok ${lowerPreserveAcronyms(
          pos[pos.length - 1].namaKomoditas
        )} sebesar ${formatIdAbs(pos[pos.length - 1].infYoy, 2)} persen.`
      );
    }
    const negNames = neg.map(
      (s) =>
        `subkelompok ${lowerPreserveAcronyms(s.namaKomoditas)} sebesar ${formatIdAbs(
          s.infYoy,
          2
        )} persen`
    );
    sentences.push(
      `Subkelompok yang mengalami deflasi y-on-y yaitu ${joinIndonesianList(negNames, true)}.`
    );
    const zeroNames = zero.map((s) => `subkelompok ${lowerPreserveAcronyms(s.namaKomoditas)}`);
    sentences.push(
      `Sementara itu, ${toWord(
        zero.length
      )} subkelompok yang tidak mengalami perubahan indeks yaitu ${joinIndonesianList(zeroNames)}.`
    );
    return sentences.join(' ');
  }

  if (pos.length > 0) {
    if (pos.length === 1) {
      sentences.push(
        `Dari ${toWord(
          total
        )} subkelompok pada kelompok ini, satu subkelompok mengalami inflasi y-on-y, yaitu subkelompok ${lowerPreserveAcronyms(
          pos[0].namaKomoditas
        )} sebesar ${formatIdAbs(pos[0].infYoy, 2)} persen.`
      );
    } else {
      sentences.push(
        `${toWord(pos.length, true)} dari ${toWord(
          total
        )} subkelompok pada kelompok ini mengalami inflasi y-on-y. Subkelompok yang mengalami inflasi y-on-y tertinggi, yaitu subkelompok ${lowerPreserveAcronyms(
          pos[0].namaKomoditas
        )} sebesar ${formatIdAbs(
          pos[0].infYoy,
          2
        )} persen, sedangkan terendah yaitu subkelompok ${lowerPreserveAcronyms(
          pos[pos.length - 1].namaKomoditas
        )} sebesar ${formatIdAbs(pos[pos.length - 1].infYoy, 2)} persen.`
      );
    }
  }

  if (neg.length > 0) {
    const negNames = neg.map(
      (s) =>
        `subkelompok ${lowerPreserveAcronyms(s.namaKomoditas)} sebesar ${formatIdAbs(
          s.infYoy,
          2
        )} persen`
    );
    sentences.push(
      `Sementara itu, ${toWord(
        neg.length
      )} subkelompok mengalami deflasi y-on-y, yaitu ${joinIndonesianList(negNames, true)}.`
    );
  }

  if (zero.length > 0) {
    const zeroNames = zero.map((s) => `subkelompok ${lowerPreserveAcronyms(s.namaKomoditas)}`);
    sentences.push(
      `Sementara itu, ${toWord(
        zero.length
      )} subkelompok yang tidak mengalami perubahan indeks yaitu ${joinIndonesianList(zeroNames)}.`
    );
  }

  return sentences.join(' ');
}

export function generateBrsNaskah(
  records: RilisInflasiRecord[],
  tahun: number,
  bulan: number,
  activeRegion: string,
  activeRegionLabel: string,
  options: BrsNaskahOptions = {}
): BrsNaskahDocument {
  const isProvinceView = activeRegion === KALBAR_PROVINCE_CODE || activeRegion === '6100';
  const regionDisplayName = formatRegionDisplayName(activeRegion, activeRegionLabel);
  const periodLabel = formatFullBulanTahun(tahun, bulan);
  const prevYear = tahun - 1;
  const prevYearPeriodLabel = formatFullBulanTahun(prevYear, bulan);
  const prevMonthPeriodLabel =
    bulan === 1 ? formatFullBulanTahun(prevYear, 12) : formatFullBulanTahun(tahun, bulan - 1);

  const nomorBrs = formatNomorBrsInput(options.nomorBrs ?? '', tahun, bulan);
  const tanggalRilis = options.tanggalRilis?.trim() || getDefaultReleaseDate(tahun, bulan);

  const tabel1 = getBrsTabel1Kelompok(records, tahun, bulan, activeRegion);
  const umum = tabel1.umum;
  const hasData = Boolean(umum);

  const generalKab = getBrsKabKotaGeneralTable(records, tahun, bulan, KALBAR_PROVINCE_CODE);
  const kalbarKabRows = generalKab.kabKotaRows
    .filter((r) => r.isKalbar)
    .sort((a, b) => {
      const oa = KALBAR_REGION_META[a.kodeKota]?.order ?? 99;
      const ob = KALBAR_REGION_META[b.kodeKota]?.order ?? 99;
      return oa - ob;
    });

  // Regional high/low (for province view)
  let maxKab: (typeof kalbarKabRows)[number] | null = null;
  let minKab: (typeof kalbarKabRows)[number] | null = null;
  if (kalbarKabRows.length > 0) {
    const byYoy = [...kalbarKabRows].sort((a, b) => b.infYoy - a.infYoy);
    maxKab = byYoy[0];
    minKab = byYoy[byYoy.length - 1];
  }

  // Flag 2 & Flag 3 scoped to active period & region
  const scopedCurr = records.filter(
    (r) => r.tahun === tahun && r.bulan === bulan && r.kodeKota === activeRegion
  );
  const flag2Curr = scopedCurr.filter((r) => r.flag === 2);
  const flag3Curr = scopedCurr.filter((r) => r.flag === 3);

  const yoyInfLabel = umum ? getInflasiWord(umum.infYoy) : 'inflasi';
  const momInfLabel = umum ? getInflasiWord(umum.infMom) : 'inflasi';
  const ytdInfLabel = umum ? getInflasiWord(umum.infYtd) : 'inflasi';

  const yoyAbsStr = umum ? formatIdAbs(umum.infYoy, 2) : '—';
  const momAbsStr = umum ? formatIdAbs(umum.infMom, 2) : '—';
  const ytdAbsStr = umum ? formatIdAbs(umum.infYtd, 2) : '—';
  const ihkCurrStr = umum?.ihkCurr != null ? formatIdDecimal(umum.ihkCurr, 2) : '—';
  const ihkPrevStr = umum?.ihkPrevYear != null ? formatIdDecimal(umum.ihkPrevYear, 2) : '—';

  // Cover highlight
  let coverHighlight = `${periodLabel} ${yoyInfLabel} Year on Year (y-on-y) ${regionDisplayName} sebesar ${yoyAbsStr} persen.`;
  if (isProvinceView && maxKab) {
    const maxName = KALBAR_REGION_META[maxKab.kodeKota]?.namaNarasi ?? maxKab.namaKota;
    coverHighlight += ` ${
      maxKab.infYoy >= 0 ? 'Inflasi' : 'Deflasi'
    } tertinggi terjadi di ${maxName} sebesar ${formatIdAbs(maxKab.infYoy, 2)} persen.`;
  }

  // Ringkasan bullets (page 2)
  let bullet1 = `Pada ${periodLabel} terjadi ${yoyInfLabel} year on year (y-on-y) ${regionDisplayName} sebesar ${yoyAbsStr} persen dengan Indeks Harga Konsumen (IHK) sebesar ${ihkCurrStr}.`;
  if (isProvinceView && maxKab && minKab && kalbarKabRows.length > 1) {
    const maxName = KALBAR_REGION_META[maxKab.kodeKota]?.namaNarasi ?? maxKab.namaKota;
    const minName = KALBAR_REGION_META[minKab.kodeKota]?.namaNarasi ?? minKab.namaKota;
    bullet1 += ` Inflasi tertinggi terjadi di ${maxName} sebesar ${formatIdDecimal(
      maxKab.infYoy,
      2
    )} persen dengan IHK sebesar ${formatIdDecimal(
      maxKab.ihk,
      2
    )} dan terendah terjadi di ${minName} sebesar ${formatIdDecimal(
      minKab.infYoy,
      2
    )} persen dengan IHK sebesar ${formatIdDecimal(minKab.ihk, 2)}.`;
  }

  const bullet2 =
    tabel1.rows.length > 0
      ? formatGroupRatesSentence(tabel1.rows, 'infYoy', 'rate')
      : `Rincian inflasi kelompok pengeluaran pada ${periodLabel} belum tersedia.`;

  const bullet3 = `Tingkat ${momInfLabel} ${regionDisplayName} month to month (m-to-m) ${periodLabel} sebesar ${momAbsStr} persen dan tingkat ${ytdInfLabel} year to date (y-to-d) ${periodLabel} sebesar ${ytdAbsStr} persen.`;

  // Bagian 1 intro (page 3)
  const monitoringPhrase = isProvinceView
    ? `Berdasarkan hasil pemantauan BPS ${regionDisplayName} di ${toWord(
        kalbarKabRows.length || 5
      )} kabupaten/kota IHK`
    : `Berdasarkan hasil pemantauan BPS di ${regionDisplayName}`;

  const bagian1Intro = `Perkembangan harga berbagai komoditas pada ${periodLabel} secara umum menunjukkan adanya ${
    umum ? getArahWord(umum.infYoy) : 'perubahan'
  }. ${monitoringPhrase}, pada ${periodLabel} terjadi ${yoyInfLabel} y-on-y sebesar ${yoyAbsStr} persen, atau terjadi ${
    umum ? getArahWord(umum.infYoy) : 'perubahan'
  } Indeks Harga Konsumen (IHK) dari ${ihkPrevStr} pada ${prevYearPeriodLabel} menjadi ${ihkCurrStr} pada ${periodLabel}. Tingkat ${momInfLabel} m-to-m sebesar ${momAbsStr} persen dan tingkat ${ytdInfLabel} y-to-d sebesar ${ytdAbsStr} persen.`;

  // Bagian 1 after Tabel 1 (pages 3-4)
  const bagian1AfterTabel: string[] = [];
  if (tabel1.rows.length > 0) {
    bagian1AfterTabel.push(formatGroupRatesSentence(tabel1.rows, 'infYoy', 'rate'));
  }

  // Dominant YoY commodities (strict unrounded >= 0,0100 / <= -0,0100, top 10 names)
  const yoyPosTop = flag3Curr
    .filter((r) => r.andilYoy >= ANDIL_POS_EXACT)
    .sort((a, b) => b.andilYoy - a.andilYoy)
    .slice(0, 10)
    .map((r) => lowerPreserveAcronyms(r.namaKomoditas));
  const yoyNegTop = flag3Curr
    .filter((r) => r.andilYoy <= ANDIL_NEG_EXACT)
    .sort((a, b) => a.andilYoy - b.andilYoy)
    .slice(0, 10)
    .map((r) => lowerPreserveAcronyms(r.namaKomoditas));

  if (yoyPosTop.length > 0 || yoyNegTop.length > 0) {
    let p = '';
    if (yoyPosTop.length > 0) {
      p += `Komoditas yang dominan memberikan andil/sumbangan inflasi y-on-y pada ${periodLabel}, antara lain: ${joinIndonesianList(
        yoyPosTop
      )}.`;
    }
    if (yoyNegTop.length > 0) {
      p += `${p ? ' Sedangkan ' : ''}komoditas yang memberikan andil/sumbangan deflasi y-on-y, antara lain: ${joinIndonesianList(
        yoyNegTop
      )}.`;
    }
    bagian1AfterTabel.push(p);
  }

  // Dominant MtM commodities (strict unrounded >= 0,0100 / <= -0,0100, put direction matching umum.infMom first)
  const momPosTop = flag3Curr
    .filter((r) => r.andilMom >= ANDIL_POS_EXACT)
    .sort((a, b) => b.andilMom - a.andilMom)
    .slice(0, 10)
    .map((r) => lowerPreserveAcronyms(r.namaKomoditas));
  const momNegTop = flag3Curr
    .filter((r) => r.andilMom <= ANDIL_NEG_EXACT)
    .sort((a, b) => a.andilMom - b.andilMom)
    .slice(0, 10)
    .map((r) => lowerPreserveAcronyms(r.namaKomoditas));

  if (momPosTop.length > 0 || momNegTop.length > 0) {
    const momFirstDeflasi = umum ? umum.infMom < 0 : false;
    let p = '';
    if (momFirstDeflasi) {
      if (momNegTop.length > 0) {
        p += `Sementara komoditas yang dominan memberikan andil/sumbangan deflasi m-to-m pada ${periodLabel}, antara lain: ${joinIndonesianList(
          momNegTop
        )}.`;
      }
      if (momPosTop.length > 0) {
        p += `${
          p ? ' Sedangkan ' : 'Sementara '
        }komoditas yang memberikan andil/sumbangan inflasi m-to-m, antara lain: ${joinIndonesianList(
          momPosTop
        )}.`;
      }
    } else {
      if (momPosTop.length > 0) {
        p += `Sementara komoditas yang dominan memberikan andil/sumbangan inflasi m-to-m pada ${periodLabel}, antara lain: ${joinIndonesianList(
          momPosTop
        )}.`;
      }
      if (momNegTop.length > 0) {
        p += `${
          p ? ' Sedangkan ' : 'Sementara '
        }komoditas yang memberikan andil/sumbangan deflasi m-to-m, antara lain: ${joinIndonesianList(
          momNegTop
        )}.`;
      }
    }
    bagian1AfterTabel.push(p);
  }

  if (tabel1.rows.length > 0) {
    bagian1AfterTabel.push(
      `Pada ${periodLabel}, ${formatGroupRatesSentence(tabel1.rows, 'andilYoy', 'andil')}`
    );
  }

  // Sub-bagian 1.1 – 1.11
  const subBagianKelompok: BrsNaskahSubKelompok[] = tabel1.rows.map((row, idx) => {
    const nomor = `1.${idx + 1}`;
    const paragraphs: string[] = [];

    // P1: index & YoY rate
    const grpYoyKind = getInflasiWord(row.infYoy);
    const grpPrevStr = row.ihkPrevYear != null ? formatIdDecimal(row.ihkPrevYear, 2) : '—';
    const grpCurrStr = row.ihkCurr != null ? formatIdDecimal(row.ihkCurr, 2) : '—';
    if (grpYoyKind === 'stabil') {
      paragraphs.push(
        `Kelompok ini pada ${periodLabel} ${regionDisplayName} tidak mengalami perubahan indeks, yakni sebesar ${grpCurrStr} sama seperti pada ${prevYearPeriodLabel}.`
      );
    } else {
      paragraphs.push(
        `Kelompok ini pada ${periodLabel} ${regionDisplayName} mengalami ${grpYoyKind} y-on-y sebesar ${formatIdAbs(
          row.infYoy,
          2
        )} persen atau terjadi ${getArahWord(
          row.infYoy
        )} indeks dari ${grpPrevStr} pada ${prevYearPeriodLabel} menjadi ${grpCurrStr} pada ${periodLabel}.`
      );
    }

    // P2: Subkelompok (flag === 2)
    const subRows = flag2Curr.filter((r) => r.kelompokKode === row.kelompokKode);
    const subSentence = buildSubKelompokSentence(subRows);
    if (subSentence) {
      paragraphs.push(subSentence);
    }

    // P3: Andil YoY + dominant commodities + Andil MtM + dominant commodities
    const grpItems = flag3Curr.filter((r) => r.kelompokKode === row.kelompokKode);
    const p3Parts: string[] = [];

    if (row.andilYoy >= ANDIL_POS_EXACT || row.andilYoy <= ANDIL_NEG_EXACT) {
      const kind = row.andilYoy >= 0 ? 'inflasi' : 'deflasi';
      p3Parts.push(
        `Kelompok ini pada ${periodLabel} memberikan andil/sumbangan ${kind} y-on-y sebesar ${formatIdAbs(
          row.andilYoy,
          2
        )} persen.`
      );
    } else if (Math.abs(row.andilYoy) < 1e-6) {
      p3Parts.push(
        `Kelompok ini pada ${periodLabel} tidak memberikan andil/sumbangan terhadap inflasi/deflasi y-on-y.`
      );
    } else {
      p3Parts.push(
        `Kelompok ini pada ${periodLabel} memberikan andil/sumbangan yang relatif kecil terhadap inflasi y-on-y.`
      );
    }

    const yoyPosText = buildGroupedAndilClauses(grpItems, 'andilYoy', 'pos');
    const yoyNegText = buildGroupedAndilClauses(grpItems, 'andilYoy', 'neg');
    if (yoyPosText) {
      p3Parts.push(
        `Komoditas yang dominan memberikan andil/sumbangan inflasi y-on-y, yaitu: ${yoyPosText}.`
      );
    }
    if (yoyNegText) {
      p3Parts.push(
        `${
          yoyPosText ? 'Sebaliknya, k' : 'K'
        }omoditas yang dominan memberikan andil/sumbangan deflasi y-on-y, yaitu: ${yoyNegText}.`
      );
    }

    if (row.andilMom >= ANDIL_POS_EXACT || row.andilMom <= ANDIL_NEG_EXACT) {
      const kind = row.andilMom >= 0 ? 'inflasi' : 'deflasi';
      p3Parts.push(
        `Sementara kelompok ini pada ${periodLabel} memberikan andil/sumbangan ${kind} m-to-m sebesar ${formatIdAbs(
          row.andilMom,
          2
        )} persen.`
      );
    } else if (Math.abs(row.andilMom) < 1e-6) {
      p3Parts.push(
        `Sementara kelompok ini pada ${periodLabel} tidak memberikan andil/sumbangan terhadap inflasi/deflasi m-to-m.`
      );
    } else {
      p3Parts.push(
        `Sementara kelompok ini pada ${periodLabel} memberikan andil/sumbangan yang relatif kecil terhadap inflasi m-to-m.`
      );
    }

    const momDefFirst = row.andilMom < 0;
    const momPosText = buildGroupedAndilClauses(grpItems, 'andilMom', 'pos');
    const momNegText = buildGroupedAndilClauses(grpItems, 'andilMom', 'neg');
    if (momDefFirst) {
      if (momNegText) {
        p3Parts.push(
          `Komoditas yang dominan memberikan andil/sumbangan deflasi m-to-m, yaitu: ${momNegText}.`
        );
      }
      if (momPosText) {
        p3Parts.push(
          `${
            momNegText ? 'Sedangkan k' : 'K'
          }omoditas yang dominan memberikan andil/sumbangan inflasi m-to-m, yaitu: ${momPosText}.`
        );
      }
    } else {
      if (momPosText) {
        p3Parts.push(
          `Komoditas yang dominan memberikan andil/sumbangan inflasi m-to-m, yaitu: ${momPosText}.`
        );
      }
      if (momNegText) {
        p3Parts.push(
          `${
            momPosText ? 'Sedangkan k' : 'K'
          }omoditas yang dominan memberikan andil/sumbangan deflasi m-to-m, yaitu: ${momNegText}.`
        );
      }
    }

    paragraphs.push(p3Parts.join(' '));

    return {
      kode: row.kelompokKode,
      nomor,
      judul: row.kelompokNama,
      paragraphs,
    };
  });

  // Bagian 2 — Perbandingan Inflasi Antar Tahun (Tabel 2)
  const years: [number, number, number] = [tahun - 2, tahun - 1, tahun];
  const getUmumForYear = (y: number) =>
    records.find(
      (r) => r.tahun === y && r.bulan === bulan && r.kodeKota === activeRegion && r.flag === 0
    ) ?? null;
  const umumYears = years.map(getUmumForYear);

  const bagian2 = {
    intro: `Pada ${periodLabel}, tingkat ${yoyInfLabel} y-on-y ${regionDisplayName} sebesar ${yoyAbsStr} persen dan tingkat ${ytdInfLabel} y-to-d sebesar ${ytdAbsStr} persen.`,
    years,
    rows: [
      { label: 'Month to Month (m-to-m)', values: umumYears.map((u) => (u ? u.infMom : null)) },
      { label: 'Year to Date (y-to-d)', values: umumYears.map((u) => (u ? u.infYtd : null)) },
      { label: 'Year on Year (y-on-y)', values: umumYears.map((u) => (u ? u.infYoy : null)) },
    ],
  };

  // Bagian 3 — Antarwilayah Cakupan IHK (Tabel 3)
  let bagian3: BrsNaskahDocument['bagian3'] = null;
  if (kalbarKabRows.length > 0) {
    const posKab = kalbarKabRows.filter((r) => r.infYoy > 0.004999);
    const negKab = kalbarKabRows.filter((r) => r.infYoy < -0.004999);
    const introParts: string[] = [];

    if (posKab.length === kalbarKabRows.length) {
      introParts.push(
        `Pada ${periodLabel}, seluruh kota IHK yang berjumlah ${toWord(
          kalbarKabRows.length
        )} kabupaten/kota di Provinsi Kalimantan Barat mengalami inflasi y-on-y.`
      );
    } else if (negKab.length === kalbarKabRows.length) {
      introParts.push(
        `Pada ${periodLabel}, seluruh kota IHK yang berjumlah ${toWord(
          kalbarKabRows.length
        )} kabupaten/kota di Provinsi Kalimantan Barat mengalami deflasi y-on-y.`
      );
    } else {
      introParts.push(
        `Pada ${periodLabel}, dari ${toWord(
          kalbarKabRows.length
        )} kabupaten/kota IHK di Provinsi Kalimantan Barat, ${toWord(
          posKab.length
        )} kabupaten/kota mengalami inflasi y-on-y dan ${toWord(
          negKab.length
        )} kabupaten/kota mengalami deflasi y-on-y.`
      );
    }

    if (maxKab && minKab && kalbarKabRows.length > 1) {
      const maxName = KALBAR_REGION_META[maxKab.kodeKota]?.namaNarasi ?? maxKab.namaKota;
      const minName = KALBAR_REGION_META[minKab.kodeKota]?.namaNarasi ?? minKab.namaKota;
      introParts.push(
        `Inflasi y-on-y tertinggi terjadi di ${maxName} sebesar ${formatIdDecimal(
          maxKab.infYoy,
          2
        )} persen dengan IHK sebesar ${formatIdDecimal(
          maxKab.ihk,
          2
        )}, sedangkan inflasi y-on-y terendah terjadi di ${minName} sebesar ${formatIdDecimal(
          minKab.infYoy,
          2
        )} persen dengan IHK sebesar ${formatIdDecimal(minKab.ihk, 2)} (lihat Tabel 3).`
      );
    }

    const tabel3Rows: BrsTabel3Row[] = kalbarKabRows.map((r, i) => {
      const meta = KALBAR_REGION_META[r.kodeKota];
      return {
        no: i + 1,
        kodeKota: r.kodeKota,
        namaTabel: meta?.namaTabel ?? r.namaKota,
        namaNarasi: meta?.namaNarasi ?? r.namaKota,
        footnote: meta?.footnote ?? '',
        ihk: r.ihk,
        infMom: r.infMom,
        infYoy: r.infYoy,
        infYtd: r.infYtd,
        isProvinsi: false,
      };
    });

    const provRow: BrsTabel3Row | null = generalKab.refProv
      ? {
          no: null,
          kodeKota: KALBAR_PROVINCE_CODE,
          namaTabel: 'PROVINSI',
          namaNarasi: 'Provinsi Kalimantan Barat',
          footnote: '',
          ihk: generalKab.refProv.ihk,
          infMom: generalKab.refProv.infMom,
          infYoy: generalKab.refProv.infYoy,
          infYtd: generalKab.refProv.infYtd,
          isProvinsi: true,
        }
      : null;

    bagian3 = {
      intro: introParts.join(' '),
      rows: tabel3Rows,
      provRow,
      footnotes: [
        '¹⁾ Sampel baru SBH2022, redaksi angka IHK dan inflasinya menggunakan nama kabupaten dari masing-masing wilayah.',
        '²⁾ Sampel lanjutan dari SBH2018, redaksi angka IHK dan inflasinya menggunakan nama kota dari masing-masing wilayah.',
        '³⁾ Sampel lanjutan dari SBH2018, redaksi angka IHK dan inflasinya menggunakan nama ibukota dari masing-masing wilayah.',
      ],
    };
  }

  return {
    tahun,
    bulan,
    activeRegion,
    regionDisplayName,
    periodLabel,
    prevYear,
    prevYearPeriodLabel,
    prevMonthPeriodLabel,
    nomorBrs,
    tanggalRilis,
    judul:
      options.judul?.trim() ||
      `Perkembangan Indeks Harga Konsumen ${regionDisplayName} ${periodLabel}`,
    coverHighlight,
    isProvinceView,
    hasData,
    ringkasanBullets: [bullet1, bullet2, bullet3],
    bagian1Intro,
    tabel1,
    bagian1AfterTabel,
    subBagianKelompok,
    bagian2,
    bagian3,
  };
}

export function buildPlainTextNaskah(doc: BrsNaskahDocument, includeSubKelompok = true): string {
  const lines: string[] = [];
  lines.push('BERITA RESMI STATISTIK');
  lines.push(doc.judul);
  lines.push(`${doc.nomorBrs}, ${doc.tanggalRilis}`);
  lines.push('');
  lines.push('RINGKASAN');
  for (const b of doc.ringkasanBullets) {
    lines.push(`• ${b}`);
  }
  lines.push('');
  lines.push('1. Indeks Harga Konsumen/Inflasi Menurut Kelompok');
  lines.push(doc.bagian1Intro);
  lines.push('');
  lines.push(
    `Tabel 1. IHK dan Tingkat Inflasi Month to Month (m-to-m), Year to Date (y-to-d), dan Year on Year (y-on-y) ${doc.regionDisplayName} Menurut Kelompok Pengeluaran (2022=100), ${doc.periodLabel}`
  );
  lines.push(
    [
      'Kelompok Pengeluaran',
      `IHK ${doc.prevYearPeriodLabel}`,
      `IHK ${doc.periodLabel}`,
      'Inf m-to-m (%)',
      'Inf y-to-d (%)',
      'Inf y-on-y (%)',
      'Andil m-to-m (%)',
      'Andil y-on-y (%)',
    ].join('\t')
  );
  const t1All = [...(doc.tabel1.umum ? [doc.tabel1.umum] : []), ...doc.tabel1.rows];
  for (const r of t1All) {
    lines.push(
      [
        r.kelompokNama,
        formatIdDecimal(r.ihkPrevYear, 2),
        formatIdDecimal(r.ihkCurr, 2),
        formatIdDecimal(r.infMom, 2),
        formatIdDecimal(r.infYtd, 2),
        formatIdDecimal(r.infYoy, 2),
        formatIdAndilTable(r.andilMom),
        formatIdAndilTable(r.andilYoy),
      ].join('\t')
    );
  }
  lines.push('Keterangan:');
  lines.push(`1) Persentase perubahan IHK ${doc.periodLabel} terhadap IHK ${doc.prevMonthPeriodLabel}`);
  lines.push(`2) Persentase perubahan IHK ${doc.periodLabel} terhadap IHK Desember ${doc.prevYear}`);
  lines.push(`3) Persentase perubahan IHK ${doc.periodLabel} terhadap IHK ${doc.prevYearPeriodLabel}`);
  lines.push('~0 = Data sangat kecil mendekati nol');
  lines.push('');
  for (const p of doc.bagian1AfterTabel) {
    lines.push(p);
    lines.push('');
  }

  if (includeSubKelompok) {
    for (const sub of doc.subBagianKelompok) {
      lines.push(`${sub.nomor}. ${sub.judul}`);
      for (const p of sub.paragraphs) {
        lines.push(p);
      }
      lines.push('');
    }
  }

  lines.push('2. Perbandingan Inflasi Antar Tahun');
  lines.push(doc.bagian2.intro);
  lines.push('');
  lines.push(
    `Tabel 2. Tingkat Inflasi Month to Month (m-to-m), Year to Date (y-to-d), dan Year on Year (y-on-y) ${doc.regionDisplayName}, ${doc.bagian2.years[0]}–${doc.bagian2.years[2]} (Persen)`
  );
  lines.push(['Tingkat Inflasi', ...doc.bagian2.years.map(String)].join('\t'));
  for (const row of doc.bagian2.rows) {
    lines.push([row.label, ...row.values.map((v) => formatIdDecimal(v, 2))].join('\t'));
  }
  lines.push('');

  if (doc.bagian3) {
    lines.push('3. Indeks Harga Konsumen dan Inflasi Antarwilayah Cakupan IHK');
    lines.push(doc.bagian3.intro);
    lines.push('');
    lines.push(
      `Tabel 3. Perbandingan IHK dan Tingkat Inflasi Kabupaten/Kota Cakupan IHK di Provinsi Kalimantan Barat (2022=100), ${doc.periodLabel}`
    );
    lines.push(
      ['KABUPATEN/KOTA', 'IHK', 'Inflasi m-to-m (%)', 'Inflasi y-on-y (%)', 'Inflasi y-to-d (%)'].join(
        '\t'
      )
    );
    for (const r of doc.bagian3.rows) {
      lines.push(
        [
          `${r.no}. ${r.namaTabel} ${r.footnote}`.trim(),
          formatIdDecimal(r.ihk, 2),
          formatIdDecimal(r.infMom, 2),
          formatIdDecimal(r.infYoy, 2),
          formatIdDecimal(r.infYtd, 2),
        ].join('\t')
      );
    }
    if (doc.bagian3.provRow) {
      const p = doc.bagian3.provRow;
      lines.push(
        [
          p.namaTabel,
          formatIdDecimal(p.ihk, 2),
          formatIdDecimal(p.infMom, 2),
          formatIdDecimal(p.infYoy, 2),
          formatIdDecimal(p.infYtd, 2),
        ].join('\t')
      );
    }
    lines.push('Keterangan:');
    for (const fn of doc.bagian3.footnotes) {
      lines.push(fn);
    }
  }

  return lines.join('\n');
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export interface BrsWordChartImagesPayload {
  gambar1YoyPng?: string;
  qrCodeDataUrl?: string;
}

export function buildWordDocHtml(
  doc: BrsNaskahDocument,
  includeSubKelompok = true,
  chartImages?: BrsWordChartImagesPayload
): string {
  const renderImg = (src: string | undefined, alt: string) =>
    src
      ? `<div style="margin:14px 0 16px;text-align:center;"><img src="${src}" alt="${escapeHtml(
          alt
        )}" style="max-width:100%;height:auto;" /></div>`
      : '';
  const t1RowsHtml = [...(doc.tabel1.umum ? [doc.tabel1.umum] : []), ...doc.tabel1.rows]
    .map((r, idx) => {
      const isUmum = r.kelompokKode === '0';
      const bg = isUmum ? '#ffffff' : idx % 2 === 1 ? '#fff7ed' : '#ffffff';
      const weight = isUmum ? 'font-weight:bold;' : '';
      return `<tr style="background:${bg};${weight}">
        <td style="padding:5px 7px;border-bottom:1px solid #fed7aa;">${escapeAndItalicizeHtml(r.kelompokNama)}</td>
        <td style="padding:5px 7px;text-align:right;border-bottom:1px solid #fed7aa;">${formatIdDecimal(r.ihkPrevYear, 2)}</td>
        <td style="padding:5px 7px;text-align:right;border-bottom:1px solid #fed7aa;">${formatIdDecimal(r.ihkCurr, 2)}</td>
        <td style="padding:5px 7px;text-align:right;border-bottom:1px solid #fed7aa;">${formatIdDecimal(r.infMom, 2)}</td>
        <td style="padding:5px 7px;text-align:right;border-bottom:1px solid #fed7aa;">${formatIdDecimal(r.infYtd, 2)}</td>
        <td style="padding:5px 7px;text-align:right;border-bottom:1px solid #fed7aa;">${formatIdDecimal(r.infYoy, 2)}</td>
        <td style="padding:5px 7px;text-align:right;border-bottom:1px solid #fed7aa;">${formatIdAndilTable(r.andilMom)}</td>
        <td style="padding:5px 7px;text-align:right;border-bottom:1px solid #fed7aa;">${formatIdAndilTable(r.andilYoy)}</td>
      </tr>`;
    })
    .join('');

  const subHtml = includeSubKelompok
    ? doc.subBagianKelompok
        .map(
          (sub) => `
      <h3 style="color:#f48238;font-size:12pt;font-weight:bold;margin:14px 0 4px;">${escapeAndItalicizeHtml(
        sub.nomor
      )}. ${escapeAndItalicizeHtml(sub.judul)}</h3>
      ${sub.paragraphs
        .map((p) => `<p style="text-align:justify;margin:0 0 7px;line-height:1.28;font-size:12pt;">${escapeAndItalicizeHtml(p)}</p>`)
        .join('')}`
        )
        .join('')
    : '';

  const t2RowsHtml = doc.bagian2.rows
    .map(
      (r, idx) => `<tr style="background:${idx % 2 === 0 ? '#fffaf0' : '#fef0cf'};">
        <td style="padding:5px 7px;border-bottom:1px solid #fed7aa;font-size:9pt;">${escapeAndItalicizeHtml(r.label)}</td>
        ${r.values
          .map(
            (v) =>
              `<td style="padding:5px 7px;text-align:center;border-bottom:1px solid #fed7aa;font-size:8.5pt;">${formatIdDecimal(
                v,
                2
              )}</td>`
          )
          .join('')}
      </tr>`
    )
    .join('');

  const b3Html = doc.bagian3
    ? `
    <h2 style="color:#f48238;font-size:14pt;font-weight:bold;margin:18px 0 6px;">3. Indeks Harga Konsumen dan Inflasi Antarwilayah Cakupan IHK</h2>
    <p style="text-align:justify;margin:0 0 10px;line-height:1.28;font-size:12pt;">${escapeAndItalicizeHtml(doc.bagian3.intro)}</p>
    <p style="color:#f48238;font-size:12pt;font-weight:bold;margin:8px 0 6px;">Tabel 3. Perbandingan IHK dan Tingkat Inflasi Kabupaten/Kota Cakupan IHK di Provinsi Kalimantan Barat (2022=100), ${escapeHtml(
      doc.periodLabel
    )}</p>
    <table style="width:100%;border-collapse:collapse;font-size:8.5pt;margin-bottom:6px;">
      <thead>
        <tr style="background:#f48238;color:#ffffff;font-weight:bold;font-size:8.5pt;">
          <th style="padding:6px 7px;text-align:center;">KABUPATEN/KOTA</th>
          <th style="padding:6px 7px;text-align:center;">IHK</th>
          <th style="padding:6px 7px;text-align:center;">Inflasi <i>m-to-m</i> (%)</th>
          <th style="padding:6px 7px;text-align:center;">Inflasi <i>y-on-y</i> (%)</th>
          <th style="padding:6px 7px;text-align:center;">Inflasi <i>y-to-d</i> (%)</th>
        </tr>
        <tr style="background:#f7c96b;color:#1f2937;font-size:8.5pt;">
          <th style="padding:3px;text-align:center;">(1)</th>
          <th style="padding:3px;text-align:center;">(2)</th>
          <th style="padding:3px;text-align:center;">(3)</th>
          <th style="padding:3px;text-align:center;">(4)</th>
          <th style="padding:3px;text-align:center;">(5)</th>
        </tr>
      </thead>
      <tbody>
        ${doc.bagian3.rows
          .map(
            (r, idx) => `<tr style="background:${idx % 2 === 0 ? '#fff7ed' : '#ffffff'};">
              <td style="padding:5px 7px;border-bottom:1px solid #fed7aa;">${r.no}. ${escapeHtml(
                r.namaTabel
              )} ${escapeHtml(r.footnote)}</td>
              <td style="padding:5px 7px;text-align:right;border-bottom:1px solid #fed7aa;">${formatIdDecimal(r.ihk, 2)}</td>
              <td style="padding:5px 7px;text-align:right;border-bottom:1px solid #fed7aa;">${formatIdDecimal(r.infMom, 2)}</td>
              <td style="padding:5px 7px;text-align:right;border-bottom:1px solid #fed7aa;">${formatIdDecimal(r.infYoy, 2)}</td>
              <td style="padding:5px 7px;text-align:right;border-bottom:1px solid #fed7aa;">${formatIdDecimal(r.infYtd, 2)}</td>
            </tr>`
          )
          .join('')}
        ${
          doc.bagian3.provRow
            ? `<tr style="background:#fed7aa;font-weight:bold;">
              <td style="padding:5px 7px;">${escapeHtml(doc.bagian3.provRow.namaTabel)}</td>
              <td style="padding:5px 7px;text-align:right;">${formatIdDecimal(doc.bagian3.provRow.ihk, 2)}</td>
              <td style="padding:5px 7px;text-align:right;">${formatIdDecimal(doc.bagian3.provRow.infMom, 2)}</td>
              <td style="padding:5px 7px;text-align:right;">${formatIdDecimal(doc.bagian3.provRow.infYoy, 2)}</td>
              <td style="padding:5px 7px;text-align:right;">${formatIdDecimal(doc.bagian3.provRow.infYtd, 2)}</td>
            </tr>`
            : ''
        }
      </tbody>
    </table>
    <div style="font-size:8pt;color:#111827;line-height:1.3;">
      <div>Keterangan:</div>
      ${doc.bagian3.footnotes.map((fn) => `<div>${escapeAndItalicizeHtml(fn)}</div>`).join('')}
    </div>`
    : '';

  return `<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" xmlns="http://www.w3.org/TR/REC-html40">
<head>
<meta charset="utf-8" />
<title>${escapeHtml(doc.judul)}</title>
<style>
  @page { size: A4; margin: 1.8cm 1.6cm 1.8cm 1.6cm; }
  body { font-family: Lato, Calibri, Arial, sans-serif; font-size: 12pt; color: #111827; line-height: 1.28; }
</style>
</head>
<body>
  ${
    chartImages?.qrCodeDataUrl
      ? `<table style="width:100%;border-collapse:collapse;margin-bottom:6px;">
    <tr>
      <td style="vertical-align:top;">
        <div style="color:#f48238;font-weight:900;font-size:15pt;letter-spacing:0.5px;">BERITA RESMI STATISTIK</div>
        <div style="font-size:10pt;color:#111827;margin-top:2px;">${escapeHtml(
          doc.nomorBrs
        )}, ${escapeHtml(doc.tanggalRilis)}</div>
      </td>
      <td style="width:76px;text-align:right;vertical-align:top;">
        <img src="${chartImages.qrCodeDataUrl}" alt="QR Code BRS" style="width:66px;height:66px;object-fit:contain;" />
      </td>
    </tr>
  </table>`
      : `<div style="color:#f48238;font-weight:900;font-size:15pt;letter-spacing:0.5px;">BERITA RESMI STATISTIK</div>
  <div style="font-size:10pt;color:#111827;margin-bottom:8px;">${escapeHtml(
    doc.nomorBrs
  )}, ${escapeHtml(doc.tanggalRilis)}</div>`
  }
  <h1 style="color:#f48238;font-size:28pt;font-weight:900;margin:0 0 12px;border-bottom:2px solid #f7b733;padding-bottom:6px;">${escapeAndItalicizeHtml(
    doc.judul
  )}</h1>

  <ul style="padding-left:18px;margin:0 0 14px;font-size:13pt;">
    ${doc.ringkasanBullets
      .map(
        (b) =>
          `<li style="text-align:justify;margin-bottom:7px;line-height:1.35;">${escapeAndItalicizeHtml(b)}</li>`
      )
      .join('')}
  </ul>

  <h2 style="color:#f48238;font-size:14pt;font-weight:bold;margin:16px 0 6px;">1. Indeks Harga Konsumen/Inflasi Menurut Kelompok</h2>
  <p style="text-align:justify;margin:0 0 10px;line-height:1.28;font-size:12pt;">${escapeAndItalicizeHtml(
    doc.bagian1Intro
  )}</p>

  <p style="color:#f48238;font-size:12pt;font-weight:bold;margin:8px 0 6px;">Tabel 1. IHK dan Tingkat Inflasi <i>Month to Month</i> (<i>m-to-m</i>), <i>Year to Date</i> (<i>y-to-d</i>), dan <i>Year on Year</i> (<i>y-on-y</i>) ${escapeHtml(
    doc.regionDisplayName
  )} Menurut Kelompok Pengeluaran (2022=100), ${escapeHtml(doc.periodLabel)}</p>
  <table style="width:100%;border-collapse:collapse;font-size:8.5pt;margin-bottom:6px;">
    <thead>
      <tr style="background:#f48238;color:#ffffff;font-weight:bold;font-size:8pt;">
        <th style="padding:6px 7px;text-align:center;">Kelompok Pengeluaran</th>
        <th style="padding:6px 7px;text-align:center;">IHK ${escapeHtml(doc.prevYearPeriodLabel)}</th>
        <th style="padding:6px 7px;text-align:center;">IHK ${escapeHtml(doc.periodLabel)}</th>
        <th style="padding:6px 7px;text-align:center;">Inflasi <i>m-to-m</i> (%)</th>
        <th style="padding:6px 7px;text-align:center;">Inflasi <i>y-to-d</i> (%)</th>
        <th style="padding:6px 7px;text-align:center;">Inflasi <i>y-on-y</i> (%)</th>
        <th style="padding:6px 7px;text-align:center;">Andil <i>m-to-m</i> (%)</th>
        <th style="padding:6px 7px;text-align:center;">Andil <i>y-on-y</i> (%)</th>
      </tr>
      <tr style="background:#f7c96b;color:#1f2937;font-size:8pt;">
        <th style="padding:3px;text-align:center;">(1)</th>
        <th style="padding:3px;text-align:center;">(2)</th>
        <th style="padding:3px;text-align:center;">(3)</th>
        <th style="padding:3px;text-align:center;">(4)</th>
        <th style="padding:3px;text-align:center;">(5)</th>
        <th style="padding:3px;text-align:center;">(6)</th>
        <th style="padding:3px;text-align:center;">(7)</th>
        <th style="padding:3px;text-align:center;">(8)</th>
      </tr>
    </thead>
    <tbody>${t1RowsHtml}</tbody>
  </table>
  <div style="font-size:8pt;color:#111827;line-height:1.3;margin-bottom:12px;">
    <div>Keterangan:</div>
    <div><strong>¹⁾ Persentase perubahan IHK ${escapeHtml(doc.periodLabel)} terhadap IHK ${escapeHtml(doc.prevMonthPeriodLabel)}</strong></div>
    <div><strong>²⁾ Persentase perubahan IHK ${escapeHtml(doc.periodLabel)} terhadap IHK Desember ${doc.prevYear}</strong></div>
    <div><strong>³⁾ Persentase perubahan IHK ${escapeHtml(doc.periodLabel)} terhadap IHK ${escapeHtml(doc.prevYearPeriodLabel)}</strong></div>
    <div><strong>~0 = Data sangat kecil mendekati nol</strong></div>
  </div>

  ${doc.bagian1AfterTabel
    .map((p) => `<p style="text-align:justify;margin:0 0 8px;line-height:1.28;font-size:12pt;">${escapeAndItalicizeHtml(p)}</p>`)
    .join('')}

  ${subHtml}

  <h2 style="color:#f48238;font-size:14pt;font-weight:bold;margin:18px 0 6px;">2. Perbandingan Inflasi Antar Tahun</h2>
  <p style="text-align:justify;margin:0 0 10px;line-height:1.28;font-size:12pt;">${escapeAndItalicizeHtml(doc.bagian2.intro)}</p>
  <p style="color:#f48238;font-size:12pt;font-weight:bold;margin:8px 0 6px;">Tabel 2. Tingkat Inflasi <i>Month to Month</i> (<i>m-to-m</i>), <i>Year to Date</i> (<i>y-to-d</i>), dan <i>Year on Year</i> (<i>y-on-y</i>) ${escapeHtml(
    doc.regionDisplayName
  )}, ${doc.bagian2.years[0]}–${doc.bagian2.years[2]} (Persen)</p>
  <table style="width:100%;border-collapse:collapse;font-size:8.5pt;margin-bottom:10px;">
    <thead>
      <tr style="background:#f48238;color:#ffffff;font-weight:bold;font-size:8pt;">
        <th style="padding:6px 7px;text-align:center;">Tingkat Inflasi</th>
        ${doc.bagian2.years
          .map((y) => `<th style="padding:6px 7px;text-align:center;">${y}</th>`)
          .join('')}
      </tr>
      <tr style="background:#f7c96b;color:#1f2937;font-size:8pt;">
        <th style="padding:3px;text-align:center;">(1)</th>
        <th style="padding:3px;text-align:center;">(2)</th>
        <th style="padding:3px;text-align:center;">(3)</th>
        <th style="padding:3px;text-align:center;">(4)</th>
      </tr>
    </thead>
    <tbody>${t2RowsHtml}</tbody>
  </table>

  ${renderImg(chartImages?.gambar1YoyPng, 'Gambar 1. Tingkat Inflasi Year on Year (y-on-y)')}

  ${b3Html}
</body>
</html>`;
}
