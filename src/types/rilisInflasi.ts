export type RilisRegionLevel = 'NASIONAL' | 'PROVINSI' | 'KABKOTA';
export type RilisIndicator = 'MOM' | 'YOY';
export type RilisExtendedIndicator = 'MOM' | 'YTD' | 'YOY';
export type RilisUploadMode = 'BASELINE' | 'BULANAN';
export type RilisSubTab = 'brs' | 'lintas_wilayah' | 'paparan';

export interface RilisInflasiRecord {
  tahun: number;
  bulan: number; // 1..12
  kodeKota: string; // Canonical: '00' (Nasional), '61' (Prov Kalbar), '6106'..'6172' (Kab/Kota)
  rawKodeKota: string;
  namaKota: string;
  provinsiKode: string; // '00' for Nasional, '61' for Kalbar, etc.
  provinsiNama: string;
  regionLevel: RilisRegionLevel;
  kodeKomoditas: string; // Normalized by flag: '0', '01', '011', '0111001'
  rawKodeKomoditas: string;
  namaKomoditas: string;
  flag: 0 | 1 | 2 | 3;
  kelompokKode: string; // '0' or '01'..'11'
  kelompokNama: string;
  nk: number | null; // Nilai Konsumsi (if provided in LK Gabungan/Bulanan)
  bobotSbh: number | null; // Bobot SBH (%) either explicit or derived from NK / NK_UMUM * 100
  ihk: number;
  infMom: number;
  infYtd: number;
  infYoy: number;
  andilMom: number;
  andilYtd: number;
  andilYoy: number;
}

export interface RilisUploadLogItem {
  id: string;
  uploadedAt: string;
  mode: RilisUploadMode;
  fileNames: string[];
  totalRowsImported: number;
  insertedCount: number;
  overwrittenCount: number;
  periodsCovered: string[]; // e.g. ['2026-10']
}

export interface RilisDatabaseState {
  version: number;
  updatedAt: string;
  records: RilisInflasiRecord[];
  uploadLogs: RilisUploadLogItem[];
  lockedSbhCodes: string[]; // Optional manual override of 20 SBH commodity codes
}

export type RilisColumnField =
  | 'tahun'
  | 'bulan'
  | 'kodeKota'
  | 'namaKota'
  | 'provinsiNama'
  | 'kodeKomoditas'
  | 'namaKomoditas'
  | 'flag'
  | 'kelompokNama'
  | 'nk'
  | 'bobotSbh'
  | 'ihk'
  | 'infMom'
  | 'infYtd'
  | 'infYoy'
  | 'andilMom'
  | 'andilYtd'
  | 'andilYoy';

export type RilisColumnMapping = Record<RilisColumnField, number | null>;

export interface ParsedSheetPreview {
  sheetId: string;
  fileName: string;
  sheetName: string;
  headerRowIndex: number;
  headers: string[];
  sampleRows: string[][];
  totalDataRows: number;
  matrix: unknown[][];
  mapping: RilisColumnMapping;
  fallbackTahun: number | null;
  fallbackBulan: number | null;
  fallbackKodeKota: string;
  fallbackNamaKota: string;
  missingRequiredFields: RilisColumnField[];
}

export interface RegionCoverageSummary {
  kodeKota: string;
  namaKota: string;
  provinsiKode: string;
  provinsiNama: string;
  regionLevel: RilisRegionLevel;
  isKalbar: boolean;
  monthKeys: string[]; // Sorted 'YYYY-MM'
  minPeriodLabel: string;
  maxPeriodLabel: string;
  monthCount: number;
  hasBaselineRange: boolean; // Jan 2024 - Oct 2026 (34 months)
  latestPeriodLabel: string;
  statusLabel: string;
}

export interface GlobalRilisFilter {
  tahun: number;
  bulan: number;
  wilayah: string;
  indicator: RilisIndicator;
}

