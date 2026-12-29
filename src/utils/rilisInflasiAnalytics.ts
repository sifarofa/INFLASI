import type {
  RilisExtendedIndicator,
  RilisIndicator,
  RilisInflasiRecord,
  RilisRegionLevel,
} from '../types/rilisInflasi';
import {
  formatShortBulanTahun,
  isKalbarRilisRegion,
  KALBAR_PROVINCE_CODE,
  KELOMPOK_NAME_MAP,
  PROVINCE_NAME_MAP,
} from './rilisInflasiParser';

export interface AvailablePeriodItem {
  tahun: number;
  bulan: number;
  label: string;
}

export interface RegionOptionItem {
  kodeKota: string;
  namaKota: string;
  provinsiKode: string;
  provinsiNama: string;
  regionLevel: RilisRegionLevel;
  isKalbar: boolean;
}

export interface ProvinceOptionItem {
  kode: string;
  nama: string;
  kabKotaCount: number;
}

export interface CommodityCatalogEntry {
  kodeKomoditas: string;
  namaKomoditas: string;
  kelompokKode: string;
  kelompokNama: string;
  avgBobotSbh: number | null;
  avgAbsAndil: number;
}

export function getRilisIndicatorLabel(indicator: RilisExtendedIndicator): string {
  if (indicator === 'MOM') return 'MtM';
  if (indicator === 'YTD') return 'YtD';
  return 'YoY';
}

export function getAndilByIndicator(
  r: RilisInflasiRecord,
  indicator: RilisExtendedIndicator
): number {
  if (indicator === 'MOM') return r.andilMom;
  if (indicator === 'YTD') return r.andilYtd;
  return r.andilYoy;
}

export function getInfByIndicator(
  r: RilisInflasiRecord,
  indicator: RilisExtendedIndicator
): number {
  if (indicator === 'MOM') return r.infMom;
  if (indicator === 'YTD') return r.infYtd;
  return r.infYoy;
}

export function getAvailablePeriods(records: RilisInflasiRecord[]): AvailablePeriodItem[] {
  const map = new Map<string, AvailablePeriodItem>();
  for (const r of records) {
    const key = `${r.tahun}-${r.bulan}`;
    if (!map.has(key)) {
      map.set(key, {
        tahun: r.tahun,
        bulan: r.bulan,
        label: formatShortBulanTahun(r.tahun, r.bulan),
      });
    }
  }
  return Array.from(map.values()).sort((a, b) =>
    b.tahun !== a.tahun ? b.tahun - a.tahun : b.bulan - a.bulan
  );
}

export function getRegionsInDatabase(records: RilisInflasiRecord[]): RegionOptionItem[] {
  const map = new Map<string, RegionOptionItem>();
  for (const r of records) {
    if (!map.has(r.kodeKota)) {
      map.set(r.kodeKota, {
        kodeKota: r.kodeKota,
        namaKota: r.namaKota,
        provinsiKode: r.provinsiKode,
        provinsiNama: r.provinsiNama,
        regionLevel: r.regionLevel,
        isKalbar: r.provinsiKode === KALBAR_PROVINCE_CODE || r.kodeKota === KALBAR_PROVINCE_CODE,
      });
    }
  }
  return Array.from(map.values()).sort((a, b) => {
    if (a.isKalbar !== b.isKalbar) return a.isKalbar ? -1 : 1;
    const order: Record<RilisRegionLevel, number> = { NASIONAL: 0, PROVINSI: 1, KABKOTA: 2 };
    if (a.regionLevel !== b.regionLevel) return order[a.regionLevel] - order[b.regionLevel];
    return a.kodeKota.localeCompare(b.kodeKota);
  });
}

export function getProvincesInDatabase(records: RilisInflasiRecord[]): ProvinceOptionItem[] {
  const map = new Map<string, { kode: string; nama: string; kabSet: Set<string> }>();
  for (const r of records) {
    if (r.regionLevel === 'NASIONAL') continue;
    let entry = map.get(r.provinsiKode);
    if (!entry) {
      entry = {
        kode: r.provinsiKode,
        nama: PROVINCE_NAME_MAP[r.provinsiKode] ?? r.provinsiNama,
        kabSet: new Set(),
      };
      map.set(r.provinsiKode, entry);
    }
    if (r.regionLevel === 'KABKOTA') {
      entry.kabSet.add(r.kodeKota);
    }
  }
  return Array.from(map.values())
    .map((e) => ({ kode: e.kode, nama: e.nama, kabKotaCount: e.kabSet.size }))
    .sort((a, b) => {
      if (a.kode === KALBAR_PROVINCE_CODE) return -1;
      if (b.kode === KALBAR_PROVINCE_CODE) return 1;
      return a.kode.localeCompare(b.kode);
    });
}

export function getKalbarRegionsInDatabase(records: RilisInflasiRecord[]): RegionOptionItem[] {
  const all = getRegionsInDatabase(records);
  return all.filter((r) => r.isKalbar);
}

// ============================================================================
// SUB-MENU 1: BRS (BERITA RESMI STATISTIK)
// ============================================================================

export interface BrsKelompokRow {
  kelompokKode: string;
  kelompokNama: string;
  infMom: number;
  andilPosMom: number;
  andilNegMom: number;
  andilNetoMom: number;
  infYoy: number;
  andilPosYoy: number;
  andilNegYoy: number;
  andilNetoYoy: number;
}

export interface BrsGeneralKabKotaRow {
  kodeKota: string;
  namaKota: string;
  provinsiKode: string;
  provinsiNama: string;
  regionLevel: RilisRegionLevel;
  isKalbar: boolean;
  ihk: number;
  infMom: number;
  infYtd: number;
  infYoy: number;
  diffVsProvMom: number | null;
  diffVsProvYoy: number | null;
  diffVsNasMom: number | null;
  diffVsNasYoy: number | null;
}

export function getBrsSummary(
  records: RilisInflasiRecord[],
  tahun: number,
  bulan: number,
  kodeKota: string,
  indicator: RilisExtendedIndicator
): {
  umum: RilisInflasiRecord | null;
  inflationDrivers: RilisInflasiRecord[];
  deflationDrivers: RilisInflasiRecord[];
} {
  const scoped = records.filter(
    (r) => r.tahun === tahun && r.bulan === bulan && r.kodeKota === kodeKota
  );
  const umum = scoped.find((r) => r.flag === 0) ?? null;
  const flag3 = scoped.filter((r) => r.flag === 3);

  const inflationDrivers = flag3
    .filter((r) => getAndilByIndicator(r, indicator) > 0.000001)
    .sort((a, b) => getAndilByIndicator(b, indicator) - getAndilByIndicator(a, indicator));

  const deflationDrivers = flag3
    .filter((r) => getAndilByIndicator(r, indicator) < -0.000001)
    .sort((a, b) => getAndilByIndicator(a, indicator) - getAndilByIndicator(b, indicator));

  return { umum, inflationDrivers, deflationDrivers };
}

export function getBrsKelompokBreakdown(
  records: RilisInflasiRecord[],
  tahun: number,
  bulan: number,
  kodeKota: string
): { rows: BrsKelompokRow[]; umum: BrsKelompokRow | null } {
  const scoped = records.filter(
    (r) => r.tahun === tahun && r.bulan === bulan && r.kodeKota === kodeKota
  );
  const flag1Map = new Map<string, RilisInflasiRecord>();
  const flag3ByGroup = new Map<string, RilisInflasiRecord[]>();
  let umumRec: RilisInflasiRecord | null = null;

  for (const r of scoped) {
    if (r.flag === 0) {
      umumRec = r;
    } else if (r.flag === 1) {
      flag1Map.set(r.kelompokKode, r);
    } else if (r.flag === 3) {
      const list = flag3ByGroup.get(r.kelompokKode) ?? [];
      list.push(r);
      flag3ByGroup.set(r.kelompokKode, list);
    }
  }

  const allCodes = Array.from(
    new Set([...Object.keys(KELOMPOK_NAME_MAP).filter((k) => k !== '0'), ...flag1Map.keys(), ...flag3ByGroup.keys()])
  ).sort();

  const rows: BrsKelompokRow[] = [];
  let sumPosMom = 0;
  let sumNegMom = 0;
  let sumPosYoy = 0;
  let sumNegYoy = 0;

  for (const kCode of allCodes) {
    const f1 = flag1Map.get(kCode);
    const items = flag3ByGroup.get(kCode) ?? [];
    if (!f1 && items.length === 0) continue;

    let posMom = 0;
    let negMom = 0;
    let netItemsMom = 0;
    let posYoy = 0;
    let negYoy = 0;
    let netItemsYoy = 0;

    for (const it of items) {
      if (it.andilMom > 0) posMom += it.andilMom;
      if (it.andilMom < 0) negMom += it.andilMom;
      netItemsMom += it.andilMom;

      if (it.andilYoy > 0) posYoy += it.andilYoy;
      if (it.andilYoy < 0) negYoy += it.andilYoy;
      netItemsYoy += it.andilYoy;
    }

    sumPosMom += posMom;
    sumNegMom += negMom;
    sumPosYoy += posYoy;
    sumNegYoy += negYoy;

    rows.push({
      kelompokKode: kCode,
      kelompokNama: f1?.namaKomoditas || KELOMPOK_NAME_MAP[kCode] || `KELOMPOK ${kCode}`,
      infMom: f1?.infMom ?? 0,
      andilPosMom: posMom,
      andilNegMom: negMom,
      andilNetoMom: f1 ? f1.andilMom : netItemsMom,
      infYoy: f1?.infYoy ?? 0,
      andilPosYoy: posYoy,
      andilNegYoy: negYoy,
      andilNetoYoy: f1 ? f1.andilYoy : netItemsYoy,
    });
  }

  const umum: BrsKelompokRow | null = umumRec
    ? {
        kelompokKode: '0',
        kelompokNama: 'UMUM (TOTAL)',
        infMom: umumRec.infMom,
        andilPosMom: sumPosMom,
        andilNegMom: sumNegMom,
        andilNetoMom: umumRec.andilMom || umumRec.infMom,
        infYoy: umumRec.infYoy,
        andilPosYoy: sumPosYoy,
        andilNegYoy: sumNegYoy,
        andilNetoYoy: umumRec.andilYoy || umumRec.infYoy,
      }
    : null;

  return { rows, umum };
}

export interface BrsTabel1KelompokRow {
  kelompokKode: string;
  kelompokNama: string;
  ihkPrevYear: number | null;
  ihkCurr: number | null;
  infMom: number;
  infYtd: number;
  infYoy: number;
  andilMom: number;
  andilYtd: number;
  andilYoy: number;
}

const KELOMPOK_TITLE_MAP: Record<string, string> = {
  '0': 'Umum (Headline)',
  '01': 'Makanan, Minuman, dan Tembakau',
  '02': 'Pakaian dan Alas Kaki',
  '03': 'Perumahan, Air, Listrik, dan Bahan Bakar Rumah Tangga',
  '04': 'Perlengkapan, Peralatan, dan Pemeliharaan Rutin Rumah Tangga',
  '05': 'Kesehatan',
  '06': 'Transportasi',
  '07': 'Informasi, Komunikasi, dan Jasa Keuangan',
  '08': 'Rekreasi, Olahraga, dan Budaya',
  '09': 'Pendidikan',
  '10': 'Penyediaan Makanan dan Minuman/Restoran',
  '11': 'Perawatan Pribadi dan Jasa Lainnya',
};

export function getBrsTabel1Kelompok(
  records: RilisInflasiRecord[],
  tahun: number,
  bulan: number,
  kodeKota: string
): { rows: BrsTabel1KelompokRow[]; umum: BrsTabel1KelompokRow | null } {
  const flag1Curr = new Map<string, RilisInflasiRecord>();
  const flag1PrevYear = new Map<string, RilisInflasiRecord>();
  const flag3CurrByGroup = new Map<string, RilisInflasiRecord[]>();
  let umumCurr: RilisInflasiRecord | null = null;
  let umumPrevYear: RilisInflasiRecord | null = null;

  for (const r of records) {
    if (r.kodeKota !== kodeKota || r.bulan !== bulan) continue;
    if (r.tahun === tahun) {
      if (r.flag === 0) {
        umumCurr = r;
      } else if (r.flag === 1) {
        flag1Curr.set(r.kelompokKode, r);
      } else if (r.flag === 3) {
        const list = flag3CurrByGroup.get(r.kelompokKode) ?? [];
        list.push(r);
        flag3CurrByGroup.set(r.kelompokKode, list);
      }
    } else if (r.tahun === tahun - 1) {
      if (r.flag === 0) {
        umumPrevYear = r;
      } else if (r.flag === 1) {
        flag1PrevYear.set(r.kelompokKode, r);
      }
    }
  }

  const allCodes = Array.from(
    new Set([
      ...Object.keys(KELOMPOK_NAME_MAP).filter((k) => k !== '0'),
      ...flag1Curr.keys(),
      ...flag3CurrByGroup.keys(),
    ])
  ).sort();

  const rows: BrsTabel1KelompokRow[] = [];

  for (const kCode of allCodes) {
    const f1 = flag1Curr.get(kCode);
    const f1Prev = flag1PrevYear.get(kCode);
    const items = flag3CurrByGroup.get(kCode) ?? [];
    if (!f1 && items.length === 0) continue;

    let netItemsMom = 0;
    let netItemsYtd = 0;
    let netItemsYoy = 0;
    for (const it of items) {
      netItemsMom += it.andilMom;
      netItemsYtd += it.andilYtd;
      netItemsYoy += it.andilYoy;
    }

    rows.push({
      kelompokKode: kCode,
      kelompokNama:
        KELOMPOK_TITLE_MAP[kCode] ??
        f1?.namaKomoditas ??
        KELOMPOK_NAME_MAP[kCode] ??
        `Kelompok ${kCode}`,
      ihkPrevYear: f1Prev && Number.isFinite(f1Prev.ihk) && f1Prev.ihk > 0 ? f1Prev.ihk : null,
      ihkCurr: f1 && Number.isFinite(f1.ihk) && f1.ihk > 0 ? f1.ihk : null,
      infMom: f1?.infMom ?? 0,
      infYtd: f1?.infYtd ?? 0,
      infYoy: f1?.infYoy ?? 0,
      andilMom: f1 ? f1.andilMom : netItemsMom,
      andilYtd: f1 ? f1.andilYtd : netItemsYtd,
      andilYoy: f1 ? f1.andilYoy : netItemsYoy,
    });
  }

  const umum: BrsTabel1KelompokRow | null = umumCurr
    ? {
        kelompokKode: '0',
        kelompokNama: KELOMPOK_TITLE_MAP['0'],
        ihkPrevYear:
          umumPrevYear && Number.isFinite(umumPrevYear.ihk) && umumPrevYear.ihk > 0
            ? umumPrevYear.ihk
            : null,
        ihkCurr: Number.isFinite(umumCurr.ihk) && umumCurr.ihk > 0 ? umumCurr.ihk : null,
        infMom: umumCurr.infMom,
        infYtd: umumCurr.infYtd,
        infYoy: umumCurr.infYoy,
        andilMom: umumCurr.andilMom || umumCurr.infMom,
        andilYtd: umumCurr.andilYtd || umumCurr.infYtd,
        andilYoy: umumCurr.andilYoy || umumCurr.infYoy,
      }
    : null;

  return { rows, umum };
}

export interface BrsSubKelompokRow {
  kodeSubkelompok: string;
  namaSubkelompok: string;
  kelompokKode: string;
  kelompokNama: string;
  ihkPrevYear: number | null;
  ihkCurr: number;
  infMom: number;
  infYtd: number;
  infYoy: number;
  andilMom: number;
  andilYtd: number;
  andilYoy: number;
  commodityCount: number;
}

export function getBrsSubKelompokBreakdown(
  records: RilisInflasiRecord[],
  tahun: number,
  bulan: number,
  kodeKota: string
): {
  rows: BrsSubKelompokRow[];
  kelompokHeaders: Map<string, BrsTabel1KelompokRow>;
} {
  const tabel1 = getBrsTabel1Kelompok(records, tahun, bulan, kodeKota);
  const kelompokHeaders = new Map<string, BrsTabel1KelompokRow>();
  for (const k of tabel1.rows) {
    kelompokHeaders.set(k.kelompokKode, k);
  }

  const prevYearSubMap = new Map<string, RilisInflasiRecord>();
  const currSubList: RilisInflasiRecord[] = [];
  const currFlag3List: RilisInflasiRecord[] = [];

  for (const r of records) {
    if (r.kodeKota !== kodeKota || r.bulan !== bulan) continue;
    if (r.tahun === tahun) {
      if (r.flag === 2) currSubList.push(r);
      else if (r.flag === 3) currFlag3List.push(r);
    } else if (r.tahun === tahun - 1 && r.flag === 2) {
      prevYearSubMap.set(r.kodeKomoditas, r);
    }
  }

  // Count matching flag === 3 commodities per 3-digit subkelompok prefix
  const commCountBySub = new Map<string, number>();
  for (const c of currFlag3List) {
    const cleanCode = c.kodeKomoditas.replace(/\D/g, '');
    if (cleanCode.length >= 3) {
      const subPrefix = cleanCode.slice(0, 3);
      commCountBySub.set(subPrefix, (commCountBySub.get(subPrefix) ?? 0) + 1);
    }
  }

  // Deduplicate by subkelompok code (keep last if duplicate)
  const uniqueSubMap = new Map<string, RilisInflasiRecord>();
  for (const s of currSubList) {
    uniqueSubMap.set(s.kodeKomoditas, s);
  }

  const rows: BrsSubKelompokRow[] = Array.from(uniqueSubMap.values())
    .map((s) => {
      const cleanSub = s.kodeKomoditas.replace(/\D/g, '').padStart(3, '0').slice(0, 3);
      const kKode = s.kelompokKode && s.kelompokKode !== '0'
        ? s.kelompokKode.padStart(2, '0').slice(0, 2)
        : cleanSub.slice(0, 2);
      const prev = prevYearSubMap.get(s.kodeKomoditas) ?? prevYearSubMap.get(cleanSub) ?? null;
      return {
        kodeSubkelompok: cleanSub,
        namaSubkelompok: s.namaKomoditas,
        kelompokKode: kKode,
        kelompokNama:
          KELOMPOK_TITLE_MAP[kKode] ??
          kelompokHeaders.get(kKode)?.kelompokNama ??
          s.kelompokNama ??
          KELOMPOK_NAME_MAP[kKode] ??
          `Kelompok ${kKode}`,
        ihkPrevYear: prev && Number.isFinite(prev.ihk) && prev.ihk > 0 ? prev.ihk : null,
        ihkCurr: Number.isFinite(s.ihk) ? s.ihk : 0,
        infMom: Number.isFinite(s.infMom) ? s.infMom : 0,
        infYtd: Number.isFinite(s.infYtd) ? s.infYtd : 0,
        infYoy: Number.isFinite(s.infYoy) ? s.infYoy : 0,
        andilMom: Number.isFinite(s.andilMom) ? s.andilMom : 0,
        andilYtd: Number.isFinite(s.andilYtd) ? s.andilYtd : 0,
        andilYoy: Number.isFinite(s.andilYoy) ? s.andilYoy : 0,
        commodityCount: commCountBySub.get(cleanSub) ?? 0,
      };
    })
    .sort((a, b) => {
      const kc = a.kelompokKode.localeCompare(b.kelompokKode);
      if (kc !== 0) return kc;
      return a.kodeSubkelompok.localeCompare(b.kodeSubkelompok);
    });

  return { rows, kelompokHeaders };
}

export interface BrsTrendPoint {
  tahun: number;
  bulan: number;
  label: string;
  ihk: number;
  infMom: number;
  infYtd: number;
  infYoy: number;
}

export function getBrsInflationTrendSeries(
  records: RilisInflasiRecord[],
  tahun: number,
  bulan: number,
  kodeKota: string,
  maxMonths = 13
): BrsTrendPoint[] {
  const endSerial = tahun * 12 + (bulan - 1);
  const startSerial = endSerial - (maxMonths - 1);
  const map = new Map<number, RilisInflasiRecord>();

  for (const r of records) {
    if (r.kodeKota !== kodeKota || r.flag !== 0) continue;
    const serial = r.tahun * 12 + (r.bulan - 1);
    if (serial < startSerial || serial > endSerial) continue;
    map.set(serial, r);
  }

  return Array.from(map.entries())
    .sort((a, b) => a[0] - b[0])
    .map(([, r]) => ({
      tahun: r.tahun,
      bulan: r.bulan,
      label: formatShortBulanTahun(r.tahun, r.bulan),
      ihk: Number.isFinite(r.ihk) ? r.ihk : 0,
      infMom: Number.isFinite(r.infMom) ? r.infMom : 0,
      infYtd: Number.isFinite(r.infYtd) ? r.infYtd : 0,
      infYoy: Number.isFinite(r.infYoy) ? r.infYoy : 0,
    }));
}

export interface BrsYoyMonthComparisonPoint {
  bulan: number;
  label: string; // 'Jan', ..., 'Ags', ..., 'Des'
  y0: number | null; // tahun - 2
  y1: number | null; // tahun - 1
  y2: number | null; // tahun (only <= active bulan)
}

export interface BrsYoyMonthlyComparisonSeries {
  years: [number, number, number];
  points: BrsYoyMonthComparisonPoint[];
  hasAnyData: boolean;
}

const BRS_MONTH_SHORT_LABELS = [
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
] as const;

export function getBrsGambar1YoyMonthlyComparison(
  records: RilisInflasiRecord[],
  tahun: number,
  bulan: number,
  kodeKota: string
): BrsYoyMonthlyComparisonSeries {
  const y0 = tahun - 2;
  const y1 = tahun - 1;
  const y2 = tahun;
  const lookup = new Map<string, number>();

  for (const r of records) {
    if (r.kodeKota !== kodeKota || r.flag !== 0) continue;
    if (r.tahun !== y0 && r.tahun !== y1 && r.tahun !== y2) continue;
    if (r.tahun === y2 && r.bulan > bulan) continue;
    if (r.bulan < 1 || r.bulan > 12) continue;
    if (!Number.isFinite(r.infYoy)) continue;
    lookup.set(`${r.tahun}-${r.bulan}`, r.infYoy);
  }

  let hasAnyData = false;
  const points: BrsYoyMonthComparisonPoint[] = [];
  for (let m = 1; m <= 12; m++) {
    const v0 = lookup.get(`${y0}-${m}`) ?? null;
    const v1 = lookup.get(`${y1}-${m}`) ?? null;
    const v2 = m <= bulan ? (lookup.get(`${y2}-${m}`) ?? null) : null;
    if (v0 !== null || v1 !== null || v2 !== null) hasAnyData = true;
    points.push({
      bulan: m,
      label: BRS_MONTH_SHORT_LABELS[m - 1],
      y0: v0,
      y1: v1,
      y2: v2,
    });
  }

  return {
    years: [y0, y1, y2],
    points,
    hasAnyData,
  };
}

export function getBrsKabKotaGeneralTable(
  records: RilisInflasiRecord[],
  tahun: number,
  bulan: number,
  refProvCode = KALBAR_PROVINCE_CODE
): {
  nasional: BrsGeneralKabKotaRow | null;
  refProv: BrsGeneralKabKotaRow | null;
  provinces: BrsGeneralKabKotaRow[];
  kabKotaRows: BrsGeneralKabKotaRow[];
} {
  const umumRows = records.filter(
    (r) => r.tahun === tahun && r.bulan === bulan && r.flag === 0
  );

  const nasRec = umumRows.find((r) => r.regionLevel === 'NASIONAL') ?? null;
  const provRec =
    umumRows.find((r) => r.regionLevel === 'PROVINSI' && r.kodeKota === refProvCode) ?? null;

  const toRow = (r: RilisInflasiRecord): BrsGeneralKabKotaRow => ({
    kodeKota: r.kodeKota,
    namaKota: r.namaKota,
    provinsiKode: r.provinsiKode,
    provinsiNama: r.provinsiNama,
    regionLevel: r.regionLevel,
    isKalbar: r.provinsiKode === KALBAR_PROVINCE_CODE || r.kodeKota === KALBAR_PROVINCE_CODE,
    ihk: r.ihk,
    infMom: r.infMom,
    infYtd: r.infYtd,
    infYoy: r.infYoy,
    diffVsProvMom: provRec ? r.infMom - provRec.infMom : null,
    diffVsProvYoy: provRec ? r.infYoy - provRec.infYoy : null,
    diffVsNasMom: nasRec ? r.infMom - nasRec.infMom : null,
    diffVsNasYoy: nasRec ? r.infYoy - nasRec.infYoy : null,
  });

  const provinces = umumRows
    .filter((r) => r.regionLevel === 'PROVINSI')
    .map(toRow)
    .sort((a, b) => {
      if (a.isKalbar !== b.isKalbar) return a.isKalbar ? -1 : 1;
      return a.kodeKota.localeCompare(b.kodeKota);
    });

  const kabKotaRows = umumRows
    .filter((r) => r.regionLevel === 'KABKOTA')
    .map(toRow)
    .sort((a, b) => {
      if (a.isKalbar !== b.isKalbar) return a.isKalbar ? -1 : 1;
      return a.kodeKota.localeCompare(b.kodeKota);
    });

  return {
    nasional: nasRec ? toRow(nasRec) : null,
    refProv: provRec ? toRow(provRec) : null,
    provinces,
    kabKotaRows,
  };
}

// ============================================================================
// SUB-MENU 2: ANALISIS LINTAS WILAYAH
// ============================================================================

export function getKabKotaTop10(
  records: RilisInflasiRecord[],
  tahun: number,
  bulan: number,
  kodeKota: string,
  indicator: RilisExtendedIndicator,
  limit: number | 'ALL' = 10
): {
  topInflation: RilisInflasiRecord[];
  topDeflation: RilisInflasiRecord[];
  allCommodities: RilisInflasiRecord[];
} {
  const { inflationDrivers, deflationDrivers } = getBrsSummary(
    records,
    tahun,
    bulan,
    kodeKota,
    indicator
  );
  const allCommodities = records
    .filter(
      (r) =>
        r.tahun === tahun &&
        r.bulan === bulan &&
        r.kodeKota === kodeKota &&
        r.flag === 3
    )
    .sort((a, b) => getAndilByIndicator(b, indicator) - getAndilByIndicator(a, indicator));

  return {
    topInflation: limit === 'ALL' ? inflationDrivers : inflationDrivers.slice(0, limit),
    topDeflation: limit === 'ALL' ? deflationDrivers : deflationDrivers.slice(0, limit),
    allCommodities,
  };
}

export interface JejerTop10Cell {
  kodeKomoditas: string;
  namaKomoditas: string;
  andil: number;
  inflasi: number;
}

export interface JejerTop10Row {
  rank: number; // 1..10
  direction: 'INFLASI' | 'DEFLASI';
  cells: Record<string, JejerTop10Cell | null>; // keyed by kodeKota
}

export function getJejerTop10Matrix(
  records: RilisInflasiRecord[],
  tahun: number,
  bulan: number,
  provinsiKode: string,
  indicator: RilisIndicator
): {
  columns: RegionOptionItem[];
  inflationRows: JejerTop10Row[];
  deflationRows: JejerTop10Row[];
} {
  const periodRows = records.filter(
    (r) =>
      r.tahun === tahun &&
      r.bulan === bulan &&
      (r.provinsiKode === provinsiKode || r.kodeKota === provinsiKode)
  );

  const colMap = new Map<string, RegionOptionItem>();
  for (const r of periodRows) {
    if (!colMap.has(r.kodeKota)) {
      colMap.set(r.kodeKota, {
        kodeKota: r.kodeKota,
        namaKota: r.namaKota,
        provinsiKode: r.provinsiKode,
        provinsiNama: r.provinsiNama,
        regionLevel: r.regionLevel,
        isKalbar: r.provinsiKode === KALBAR_PROVINCE_CODE || r.kodeKota === KALBAR_PROVINCE_CODE,
      });
    }
  }

  const columns = Array.from(colMap.values()).sort((a, b) => {
    if (a.regionLevel !== b.regionLevel) {
      return a.regionLevel === 'PROVINSI' ? -1 : 1;
    }
    return a.kodeKota.localeCompare(b.kodeKota);
  });

  const topByCol = new Map<
    string,
    { inf: RilisInflasiRecord[]; def: RilisInflasiRecord[] }
  >();

  for (const col of columns) {
    const flag3 = periodRows.filter((r) => r.kodeKota === col.kodeKota && r.flag === 3);
    const inf = flag3
      .filter((r) => getAndilByIndicator(r, indicator) > 0.000001)
      .sort((a, b) => getAndilByIndicator(b, indicator) - getAndilByIndicator(a, indicator))
      .slice(0, 10);
    const def = flag3
      .filter((r) => getAndilByIndicator(r, indicator) < -0.000001)
      .sort((a, b) => getAndilByIndicator(a, indicator) - getAndilByIndicator(b, indicator))
      .slice(0, 10);
    topByCol.set(col.kodeKota, { inf, def });
  }

  const inflationRows: JejerTop10Row[] = [];
  const deflationRows: JejerTop10Row[] = [];

  for (let i = 0; i < 10; i++) {
    const infCells: Record<string, JejerTop10Cell | null> = {};
    const defCells: Record<string, JejerTop10Cell | null> = {};
    for (const col of columns) {
      const bucket = topByCol.get(col.kodeKota);
      const rInf = bucket?.inf[i];
      infCells[col.kodeKota] = rInf
        ? {
            kodeKomoditas: rInf.kodeKomoditas,
            namaKomoditas: rInf.namaKomoditas,
            andil: getAndilByIndicator(rInf, indicator),
            inflasi: getInfByIndicator(rInf, indicator),
          }
        : null;

      const rDef = bucket?.def[i];
      defCells[col.kodeKota] = rDef
        ? {
            kodeKomoditas: rDef.kodeKomoditas,
            namaKomoditas: rDef.namaKomoditas,
            andil: getAndilByIndicator(rDef, indicator),
            inflasi: getInfByIndicator(rDef, indicator),
          }
        : null;
    }
    inflationRows.push({ rank: i + 1, direction: 'INFLASI', cells: infCells });
    deflationRows.push({ rank: i + 1, direction: 'DEFLASI', cells: defCells });
  }

  return { columns, inflationRows, deflationRows };
}

export interface JejerAnchoredColumn extends RegionOptionItem {
  displayCode: string;
  shortName: string;
}

export interface JejerAnchoredCell {
  andil: number;
  inflasi: number;
}

export interface JejerAnchoredRow {
  rank: number;
  direction: 'DEFLASI' | 'INFLASI';
  kodeKomoditas: string;
  namaKomoditas: string;
  kelompokNama: string;
  anchorAndil: number;
  cells: Record<string, JejerAnchoredCell | null>;
}

const KALBAR_SHORT_NAMES: Record<string, string> = {
  '61': 'Kalbar',
  '6100': 'Kalbar',
  '6106': 'Ketapang',
  '6107': 'Sintang',
  '6111': 'Kayong Utara',
  '6171': 'Pontianak',
  '6172': 'Singkawang',
};

export function getJejerAnchored20Matrix(
  records: RilisInflasiRecord[],
  tahun: number,
  bulan: number,
  indicator: RilisExtendedIndicator,
  limit: number | 'ALL' = 20
): {
  anchorCode: string;
  columns: JejerAnchoredColumn[];
  deflationRows: JejerAnchoredRow[];
  inflationRows: JejerAnchoredRow[];
} {
  const allKalbarRegions = getKalbarRegionsInDatabase(records);
  const columns: JejerAnchoredColumn[] = allKalbarRegions.map((reg) => {
    const displayCode = reg.kodeKota === KALBAR_PROVINCE_CODE ? '6100' : reg.kodeKota;
    const fallbackShort = reg.namaKota
      .replace(/^PROV\s+/i, '')
      .replace(/^KAB\.?\s+/i, '')
      .replace(/^KOTA\s+/i, '');
    return {
      ...reg,
      displayCode,
      shortName: KALBAR_SHORT_NAMES[reg.kodeKota] ?? fallbackShort,
    };
  });

  const periodFlag3 = records.filter(
    (r) => r.tahun === tahun && r.bulan === bulan && r.flag === 3 && isKalbarRilisRegion(r)
  );

  const anchorCol =
    columns.find(
      (c) =>
        c.kodeKota === KALBAR_PROVINCE_CODE &&
        periodFlag3.some((r) => r.kodeKota === c.kodeKota)
    ) ??
    columns.find((c) => periodFlag3.some((r) => r.kodeKota === c.kodeKota)) ??
    columns[0];

  const anchorCode = anchorCol?.kodeKota ?? KALBAR_PROVINCE_CODE;

  const lookup = new Map<string, RilisInflasiRecord>();
  for (const r of periodFlag3) {
    lookup.set(`${r.kodeKota}|${r.kodeKomoditas}`, r);
  }

  const anchorRows = periodFlag3.filter((r) => r.kodeKota === anchorCode);

  const sortedDef = anchorRows
    .filter((r) => getAndilByIndicator(r, indicator) < -1e-6)
    .sort((a, b) => getAndilByIndicator(a, indicator) - getAndilByIndicator(b, indicator));
  const selectedDef = limit === 'ALL' ? sortedDef : sortedDef.slice(0, limit);

  const sortedInf = anchorRows
    .filter((r) => getAndilByIndicator(r, indicator) > 1e-6)
    .sort((a, b) => getAndilByIndicator(b, indicator) - getAndilByIndicator(a, indicator));
  const selectedInf = (limit === 'ALL' ? sortedInf : sortedInf.slice(0, limit)).sort(
    (a, b) => getAndilByIndicator(a, indicator) - getAndilByIndicator(b, indicator)
  );

  const mapRows = (
    items: RilisInflasiRecord[],
    direction: 'DEFLASI' | 'INFLASI'
  ): JejerAnchoredRow[] =>
    items.map((item, idx) => {
      const cells: Record<string, JejerAnchoredCell | null> = {};
      for (const col of columns) {
        const rec = lookup.get(`${col.kodeKota}|${item.kodeKomoditas}`);
        cells[col.kodeKota] = rec
          ? {
              andil: getAndilByIndicator(rec, indicator),
              inflasi: getInfByIndicator(rec, indicator),
            }
          : null;
      }
      return {
        rank: idx + 1,
        direction,
        kodeKomoditas: item.kodeKomoditas,
        namaKomoditas: item.namaKomoditas,
        kelompokNama: item.kelompokNama,
        anchorAndil: getAndilByIndicator(item, indicator),
        cells,
      };
    });

  return {
    anchorCode,
    columns,
    deflationRows: mapRows(selectedDef, 'DEFLASI'),
    inflationRows: mapRows(selectedInf, 'INFLASI'),
  };
}

export function getCommodityCatalog(records: RilisInflasiRecord[]): CommodityCatalogEntry[] {
  const agg = new Map<
    string,
    {
      kodeKomoditas: string;
      namaKomoditas: string;
      kelompokKode: string;
      kelompokNama: string;
      bobotSum: number;
      bobotCount: number;
      andilAbsSum: number;
      rowCount: number;
    }
  >();

  for (const r of records) {
    if (r.flag !== 3) continue;
    let entry = agg.get(r.kodeKomoditas);
    if (!entry) {
      entry = {
        kodeKomoditas: r.kodeKomoditas,
        namaKomoditas: r.namaKomoditas,
        kelompokKode: r.kelompokKode,
        kelompokNama: r.kelompokNama,
        bobotSum: 0,
        bobotCount: 0,
        andilAbsSum: 0,
        rowCount: 0,
      };
      agg.set(r.kodeKomoditas, entry);
    }
    if (r.bobotSbh !== null && r.bobotSbh > 0) {
      entry.bobotSum += r.bobotSbh;
      entry.bobotCount++;
    }
    entry.andilAbsSum += Math.max(Math.abs(r.andilYoy), Math.abs(r.andilMom));
    entry.rowCount++;
  }

  return Array.from(agg.values())
    .map((e) => ({
      kodeKomoditas: e.kodeKomoditas,
      namaKomoditas: e.namaKomoditas,
      kelompokKode: e.kelompokKode,
      kelompokNama: e.kelompokNama,
      avgBobotSbh: e.bobotCount > 0 ? e.bobotSum / e.bobotCount : null,
      avgAbsAndil: e.rowCount > 0 ? e.andilAbsSum / e.rowCount : 0,
    }))
    .sort((a, b) => {
      if (a.avgBobotSbh !== null && b.avgBobotSbh !== null) {
        return b.avgBobotSbh - a.avgBobotSbh;
      }
      if (a.avgBobotSbh !== null) return -1;
      if (b.avgBobotSbh !== null) return 1;
      return b.avgAbsAndil - a.avgAbsAndil;
    });
}

export function detectTop20SbhCommodities(
  records: RilisInflasiRecord[],
  lockedCodes: string[]
): { items: CommodityCatalogEntry[]; basisLabel: string; isManual: boolean } {
  const catalog = getCommodityCatalog(records);
  if (lockedCodes.length > 0) {
    const catalogMap = new Map(catalog.map((c) => [c.kodeKomoditas, c]));
    const items = lockedCodes
      .map((code) => catalogMap.get(code))
      .filter((x): x is CommodityCatalogEntry => Boolean(x))
      .slice(0, 20);
    if (items.length > 0) {
      return {
        items,
        basisLabel: `Daftar Terkunci Manual (${items.length} komoditas)`,
        isManual: true,
      };
    }
  }

  const hasBobot = catalog.some((c) => c.avgBobotSbh !== null && c.avgBobotSbh > 0);
  const top20 = catalog.slice(0, 20);
  return {
    items: top20,
    basisLabel: hasBobot
      ? 'Otomatis: 20 Bobot SBH / NK Tertinggi'
      : 'Otomatis: 20 Rata-rata Andil Absolut Terbesar',
    isManual: false,
  };
}

export interface JejerSbhCell {
  andil: number;
  inflasi: number;
  ihk: number;
  bobotSbh: number | null;
}

export interface JejerSbhRow {
  rank: number;
  commodity: CommodityCatalogEntry;
  cells: Record<string, JejerSbhCell | null>;
}

export function getJejer20SbhMatrix(
  records: RilisInflasiRecord[],
  tahun: number,
  bulan: number,
  provinsiKode: string,
  indicator: RilisExtendedIndicator,
  top20Items: CommodityCatalogEntry[]
): {
  columns: RegionOptionItem[];
  rows: JejerSbhRow[];
} {
  const periodRows = records.filter(
    (r) =>
      r.tahun === tahun &&
      r.bulan === bulan &&
      (r.provinsiKode === provinsiKode || r.kodeKota === provinsiKode)
  );

  const colMap = new Map<string, RegionOptionItem>();
  const lookup = new Map<string, RilisInflasiRecord>();

  for (const r of periodRows) {
    if (!colMap.has(r.kodeKota)) {
      colMap.set(r.kodeKota, {
        kodeKota: r.kodeKota,
        namaKota: r.namaKota,
        provinsiKode: r.provinsiKode,
        provinsiNama: r.provinsiNama,
        regionLevel: r.regionLevel,
        isKalbar: r.provinsiKode === KALBAR_PROVINCE_CODE || r.kodeKota === KALBAR_PROVINCE_CODE,
      });
    }
    if (r.flag === 3) {
      lookup.set(`${r.kodeKota}|${r.kodeKomoditas}`, r);
    }
  }

  const columns = Array.from(colMap.values()).sort((a, b) => {
    if (a.regionLevel !== b.regionLevel) {
      return a.regionLevel === 'PROVINSI' ? -1 : 1;
    }
    return a.kodeKota.localeCompare(b.kodeKota);
  });

  const rows: JejerSbhRow[] = top20Items.map((comm, idx) => {
    const cells: Record<string, JejerSbhCell | null> = {};
    for (const col of columns) {
      const rec = lookup.get(`${col.kodeKota}|${comm.kodeKomoditas}`);
      cells[col.kodeKota] = rec
        ? {
            andil: getAndilByIndicator(rec, indicator),
            inflasi: getInfByIndicator(rec, indicator),
            ihk: rec.ihk,
            bobotSbh: rec.bobotSbh,
          }
        : null;
    }
    return {
      rank: idx + 1,
      commodity: comm,
      cells,
    };
  });

  return { columns, rows };
}

// ============================================================================
// SUB-MENU 3: PAPARAN ANGKA KALBAR
// ============================================================================

export interface MultiYearMonthRow {
  bulan: number;
  byYear: Record<number, { ihk: number; infMom: number; infYtd: number; infYoy: number } | null>;
}

export function getKalbarMultiYearSeries(
  records: RilisInflasiRecord[],
  kodeKota: string
): {
  years: number[];
  rows: MultiYearMonthRow[];
} {
  const umum = records.filter((r) => r.kodeKota === kodeKota && r.flag === 0);
  const yearsSet = new Set<number>();
  const map = new Map<string, RilisInflasiRecord>();

  for (const r of umum) {
    yearsSet.add(r.tahun);
    map.set(`${r.tahun}-${r.bulan}`, r);
  }

  const years = Array.from(yearsSet).sort((a, b) => a - b);
  const rows: MultiYearMonthRow[] = [];
  for (let m = 1; m <= 12; m++) {
    const byYear: MultiYearMonthRow['byYear'] = {};
    for (const y of years) {
      const rec = map.get(`${y}-${m}`);
      byYear[y] = rec
        ? {
            ihk: rec.ihk,
            infMom: rec.infMom,
            infYtd: rec.infYtd,
            infYoy: rec.infYoy,
          }
        : null;
    }
    rows.push({ bulan: m, byYear });
  }

  return { years, rows };
}

export interface AnnualCommodityDriverRow {
  kodeKomoditas: string;
  namaKomoditas: string;
  kelompokNama: string;
  monthlyAndil: Record<number, number | null>; // 1..12
  akumulasi: number;
  rataRata: number;
  activeMonths: number;
}

export function getAnnualCommodityDrivers(
  records: RilisInflasiRecord[],
  tahun: number,
  kodeKota: string,
  indicator: RilisIndicator,
  direction: 'INF' | 'DEF' | 'NET'
): AnnualCommodityDriverRow[] {
  const scoped = records.filter(
    (r) => r.tahun === tahun && r.kodeKota === kodeKota && r.flag === 3
  );
  const byComm = new Map<
    string,
    {
      kodeKomoditas: string;
      namaKomoditas: string;
      kelompokNama: string;
      monthly: Record<number, number | null>;
    }
  >();

  for (const r of scoped) {
    let entry = byComm.get(r.kodeKomoditas);
    if (!entry) {
      entry = {
        kodeKomoditas: r.kodeKomoditas,
        namaKomoditas: r.namaKomoditas,
        kelompokNama: r.kelompokNama,
        monthly: {},
      };
      byComm.set(r.kodeKomoditas, entry);
    }
    entry.monthly[r.bulan] = getAndilByIndicator(r, indicator);
  }

  const rows: AnnualCommodityDriverRow[] = [];
  for (const e of byComm.values()) {
    let sum = 0;
    let count = 0;
    for (let m = 1; m <= 12; m++) {
      const v = e.monthly[m];
      if (v !== undefined && v !== null) {
        sum += v;
        count++;
      }
    }
    if (count === 0) continue;
    if (direction === 'INF' && sum <= 0.00001) continue;
    if (direction === 'DEF' && sum >= -0.00001) continue;

    rows.push({
      kodeKomoditas: e.kodeKomoditas,
      namaKomoditas: e.namaKomoditas,
      kelompokNama: e.kelompokNama,
      monthlyAndil: e.monthly,
      akumulasi: sum,
      rataRata: sum / count,
      activeMonths: count,
    });
  }

  return rows.sort((a, b) => {
    if (direction === 'DEF') return a.akumulasi - b.akumulasi;
    if (direction === 'INF') return b.akumulasi - a.akumulasi;
    return Math.abs(b.akumulasi) - Math.abs(a.akumulasi);
  });
}

export interface CommodityFrequencyRow {
  kodeKomoditas: string;
  namaKomoditas: string;
  kelompokNama: string;
  infCount: number;
  defCount: number;
  totalCount: number;
  pctMonths: number;
  avgAndil: number;
  maxPositiveAndil: number;
  deepestNegativeAndil: number;
  akumulasiAndil: number;
  infMonths: string[];
  defMonths: string[];
  allMonths: string[];
  dominantDirection: 'INFLASI' | 'DEFLASI' | 'CAMPURAN';
}

export function getCommodityFrequencyAnalysis(
  records: RilisInflasiRecord[],
  kodeKota: string,
  indicator: RilisIndicator,
  startSerial: number,
  endSerial: number,
  topNPerMonth = 10
): {
  totalAvailableMonths: number;
  rows: CommodityFrequencyRow[];
} {
  const scoped = records.filter((r) => {
    if (r.kodeKota !== kodeKota || r.flag !== 3) return false;
    const s = r.tahun * 12 + (r.bulan - 1);
    return s >= startSerial && s <= endSerial;
  });

  const byMonth = new Map<string, { tahun: number; bulan: number; items: RilisInflasiRecord[] }>();
  for (const r of scoped) {
    const key = `${r.tahun}-${String(r.bulan).padStart(2, '0')}`;
    let bucket = byMonth.get(key);
    if (!bucket) {
      bucket = { tahun: r.tahun, bulan: r.bulan, items: [] };
      byMonth.set(key, bucket);
    }
    bucket.items.push(r);
  }

  const totalAvailableMonths = byMonth.size;
  if (totalAvailableMonths === 0) {
    return { totalAvailableMonths: 0, rows: [] };
  }

  const stats = new Map<
    string,
    {
      kodeKomoditas: string;
      namaKomoditas: string;
      kelompokNama: string;
      infCount: number;
      defCount: number;
      andilSumOnAppear: number;
      maxPos: number;
      minNeg: number;
      infMonths: string[];
      defMonths: string[];
      allMonths: string[];
    }
  >();

  const ensureEntry = (r: RilisInflasiRecord) => {
    let e = stats.get(r.kodeKomoditas);
    if (!e) {
      e = {
        kodeKomoditas: r.kodeKomoditas,
        namaKomoditas: r.namaKomoditas,
        kelompokNama: r.kelompokNama,
        infCount: 0,
        defCount: 0,
        andilSumOnAppear: 0,
        maxPos: 0,
        minNeg: 0,
        infMonths: [],
        defMonths: [],
        allMonths: [],
      };
      stats.set(r.kodeKomoditas, e);
    }
    return e;
  };

  const sortedMonthKeys = Array.from(byMonth.keys()).sort();
  for (const mKey of sortedMonthKeys) {
    const bucket = byMonth.get(mKey)!;
    const label = formatShortBulanTahun(bucket.tahun, bucket.bulan);

    const topInf = bucket.items
      .filter((r) => getAndilByIndicator(r, indicator) > 0.000001)
      .sort((a, b) => getAndilByIndicator(b, indicator) - getAndilByIndicator(a, indicator))
      .slice(0, topNPerMonth);

    const topDef = bucket.items
      .filter((r) => getAndilByIndicator(r, indicator) < -0.000001)
      .sort((a, b) => getAndilByIndicator(a, indicator) - getAndilByIndicator(b, indicator))
      .slice(0, topNPerMonth);

    const seenInMonth = new Set<string>();

    for (const r of topInf) {
      const val = getAndilByIndicator(r, indicator);
      const e = ensureEntry(r);
      e.infCount++;
      e.andilSumOnAppear += val;
      if (val > e.maxPos) e.maxPos = val;
      e.infMonths.push(label);
      if (!seenInMonth.has(r.kodeKomoditas)) {
        e.allMonths.push(label);
        seenInMonth.add(r.kodeKomoditas);
      }
    }

    for (const r of topDef) {
      const val = getAndilByIndicator(r, indicator);
      const e = ensureEntry(r);
      e.defCount++;
      e.andilSumOnAppear += val;
      if (val < e.minNeg) e.minNeg = val;
      e.defMonths.push(label);
      if (!seenInMonth.has(r.kodeKomoditas)) {
        e.allMonths.push(label);
        seenInMonth.add(r.kodeKomoditas);
      }
    }
  }

  const rows: CommodityFrequencyRow[] = Array.from(stats.values())
    .map((e) => {
      const totalCount = e.infCount + e.defCount;
      const dominantDirection: CommodityFrequencyRow['dominantDirection'] =
        e.infCount > 0 && e.defCount === 0
          ? 'INFLASI'
          : e.defCount > 0 && e.infCount === 0
          ? 'DEFLASI'
          : e.infCount >= e.defCount
          ? 'CAMPURAN'
          : 'CAMPURAN';
      return {
        kodeKomoditas: e.kodeKomoditas,
        namaKomoditas: e.namaKomoditas,
        kelompokNama: e.kelompokNama,
        infCount: e.infCount,
        defCount: e.defCount,
        totalCount,
        pctMonths: (totalCount / totalAvailableMonths) * 100,
        avgAndil: totalCount > 0 ? e.andilSumOnAppear / totalCount : 0,
        maxPositiveAndil: e.maxPos,
        deepestNegativeAndil: e.minNeg,
        akumulasiAndil: e.andilSumOnAppear,
        infMonths: e.infMonths,
        defMonths: e.defMonths,
        allMonths: e.allMonths,
        dominantDirection,
      };
    })
    .sort((a, b) => {
      if (b.totalCount !== a.totalCount) return b.totalCount - a.totalCount;
      return Math.abs(b.akumulasiAndil) - Math.abs(a.akumulasiAndil);
    });

  return { totalAvailableMonths, rows };
}

export interface CustomCommoditySeriesRow {
  tahun: number;
  bulan: number;
  periodLabel: string;
  kodeKomoditas: string;
  namaKomoditas: string;
  ihk: number;
  infMom: number;
  andilMom: number;
  infYoy: number;
  andilYoy: number;
}

export function getCustomCommodityTimeSeries(
  records: RilisInflasiRecord[],
  kodeKota: string,
  commodityCodes: string[]
): CustomCommoditySeriesRow[] {
  if (commodityCodes.length === 0) return [];
  const codeSet = new Set(commodityCodes);
  return records
    .filter((r) => r.kodeKota === kodeKota && r.flag === 3 && codeSet.has(r.kodeKomoditas))
    .map((r) => ({
      tahun: r.tahun,
      bulan: r.bulan,
      periodLabel: formatShortBulanTahun(r.tahun, r.bulan),
      kodeKomoditas: r.kodeKomoditas,
      namaKomoditas: r.namaKomoditas,
      ihk: r.ihk,
      infMom: r.infMom,
      andilMom: r.andilMom,
      infYoy: r.infYoy,
      andilYoy: r.andilYoy,
    }))
    .sort((a, b) => {
      if (a.tahun !== b.tahun) return a.tahun - b.tahun;
      if (a.bulan !== b.bulan) return a.bulan - b.bulan;
      return a.kodeKomoditas.localeCompare(b.kodeKomoditas);
    });
}

export type PyramidThresholdBasis = 'ANY' | 'MOM' | 'YOY';

export interface CommodityPyramidRow {
  kodeKomoditas: string;
  namaKomoditas: string;
  kelompokNama: string;
  infCount: number;
  defCount: number;
  totalFreq: number;
  distinctMonthCount: number;
  pctInfMonths: number;
  pctDefMonths: number;
  pctDistinctMonths: number;
  avgPosAndil: number;
  avgNegAndil: number;
  maxPosAndil: number;
  deepestNegAndil: number;
  maxPosAndilMom: number;
  maxPosAndilYoy: number;
  minNegAndilMom: number;
  minNegAndilYoy: number;
  infMonths: string[];
  defMonths: string[];
}

export function getCommodityPyramidAnalysis(
  records: RilisInflasiRecord[],
  kodeKota: string,
  startSerial: number,
  endSerial: number,
  basis: PyramidThresholdBasis = 'ANY',
  threshold = 0.01
): {
  totalAvailableMonths: number;
  rows: CommodityPyramidRow[];
} {
  const minS = Math.min(startSerial, endSerial);
  const maxS = Math.max(startSerial, endSerial);

  const scoped = records.filter((r) => {
    if (r.kodeKota !== kodeKota || r.flag !== 3) return false;
    const s = r.tahun * 12 + (r.bulan - 1);
    return s >= minS && s <= maxS;
  });

  const byMonth = new Map<string, { tahun: number; bulan: number; items: RilisInflasiRecord[] }>();
  for (const r of scoped) {
    const key = `${r.tahun}-${String(r.bulan).padStart(2, '0')}`;
    let bucket = byMonth.get(key);
    if (!bucket) {
      bucket = { tahun: r.tahun, bulan: r.bulan, items: [] };
      byMonth.set(key, bucket);
    }
    bucket.items.push(r);
  }

  const totalAvailableMonths = byMonth.size;
  if (totalAvailableMonths === 0) {
    return { totalAvailableMonths: 0, rows: [] };
  }

  const stats = new Map<
    string,
    {
      kodeKomoditas: string;
      namaKomoditas: string;
      kelompokNama: string;
      infCount: number;
      defCount: number;
      distinctMonths: Set<string>;
      sumPosAndil: number;
      sumNegAndil: number;
      maxPosAndil: number;
      deepestNegAndil: number;
      maxPosAndilMom: number;
      maxPosAndilYoy: number;
      minNegAndilMom: number;
      minNegAndilYoy: number;
      infMonths: string[];
      defMonths: string[];
    }
  >();

  const ensureEntry = (r: RilisInflasiRecord) => {
    let e = stats.get(r.kodeKomoditas);
    if (!e) {
      e = {
        kodeKomoditas: r.kodeKomoditas,
        namaKomoditas: r.namaKomoditas,
        kelompokNama: r.kelompokNama,
        infCount: 0,
        defCount: 0,
        distinctMonths: new Set<string>(),
        sumPosAndil: 0,
        sumNegAndil: 0,
        maxPosAndil: 0,
        deepestNegAndil: 0,
        maxPosAndilMom: 0,
        maxPosAndilYoy: 0,
        minNegAndilMom: 0,
        minNegAndilYoy: 0,
        infMonths: [],
        defMonths: [],
      };
      stats.set(r.kodeKomoditas, e);
    }
    return e;
  };

  const sortedMonthKeys = Array.from(byMonth.keys()).sort();
  for (const mKey of sortedMonthKeys) {
    const bucket = byMonth.get(mKey)!;
    const label = formatShortBulanTahun(bucket.tahun, bucket.bulan);

    // Deduplicate per commodity within the same month just in case
    const byCommInMonth = new Map<string, RilisInflasiRecord>();
    for (const r of bucket.items) {
      byCommInMonth.set(r.kodeKomoditas, r);
    }

    for (const r of byCommInMonth.values()) {
      const mom = Number.isFinite(r.andilMom) ? r.andilMom : 0;
      const yoy = Number.isFinite(r.andilYoy) ? r.andilYoy : 0;

      const isInf =
        basis === 'MOM'
          ? mom > threshold
          : basis === 'YOY'
          ? yoy > threshold
          : mom > threshold || yoy > threshold;

      const isDef =
        basis === 'MOM'
          ? mom < -threshold
          : basis === 'YOY'
          ? yoy < -threshold
          : mom < -threshold || yoy < -threshold;

      if (!isInf && !isDef) continue;

      const e = ensureEntry(r);
      e.distinctMonths.add(mKey);

      if (isInf) {
        const posVal =
          basis === 'MOM'
            ? mom
            : basis === 'YOY'
            ? yoy
            : Math.max(mom > threshold ? mom : 0, yoy > threshold ? yoy : 0);
        e.infCount++;
        e.sumPosAndil += posVal;
        if (posVal > e.maxPosAndil) e.maxPosAndil = posVal;
        if (mom > e.maxPosAndilMom) e.maxPosAndilMom = mom;
        if (yoy > e.maxPosAndilYoy) e.maxPosAndilYoy = yoy;
        e.infMonths.push(label);
      }

      if (isDef) {
        const negVal =
          basis === 'MOM'
            ? mom
            : basis === 'YOY'
            ? yoy
            : Math.min(mom < -threshold ? mom : 0, yoy < -threshold ? yoy : 0);
        e.defCount++;
        e.sumNegAndil += negVal;
        if (negVal < e.deepestNegAndil) e.deepestNegAndil = negVal;
        if (mom < e.minNegAndilMom) e.minNegAndilMom = mom;
        if (yoy < e.minNegAndilYoy) e.minNegAndilYoy = yoy;
        e.defMonths.push(label);
      }
    }
  }

  const rows: CommodityPyramidRow[] = Array.from(stats.values())
    .map((e) => {
      const totalFreq = e.infCount + e.defCount;
      const distinctMonthCount = e.distinctMonths.size;
      return {
        kodeKomoditas: e.kodeKomoditas,
        namaKomoditas: e.namaKomoditas,
        kelompokNama: e.kelompokNama,
        infCount: e.infCount,
        defCount: e.defCount,
        totalFreq,
        distinctMonthCount,
        pctInfMonths: (e.infCount / totalAvailableMonths) * 100,
        pctDefMonths: (e.defCount / totalAvailableMonths) * 100,
        pctDistinctMonths: (distinctMonthCount / totalAvailableMonths) * 100,
        avgPosAndil: e.infCount > 0 ? e.sumPosAndil / e.infCount : 0,
        avgNegAndil: e.defCount > 0 ? e.sumNegAndil / e.defCount : 0,
        maxPosAndil: e.maxPosAndil,
        deepestNegAndil: e.deepestNegAndil,
        maxPosAndilMom: e.maxPosAndilMom,
        maxPosAndilYoy: e.maxPosAndilYoy,
        minNegAndilMom: e.minNegAndilMom,
        minNegAndilYoy: e.minNegAndilYoy,
        infMonths: e.infMonths,
        defMonths: e.defMonths,
      };
    })
    .sort((a, b) => {
      if (b.totalFreq !== a.totalFreq) return b.totalFreq - a.totalFreq;
      if (b.distinctMonthCount !== a.distinctMonthCount) {
        return b.distinctMonthCount - a.distinctMonthCount;
      }
      const extA = Math.max(a.maxPosAndil, Math.abs(a.deepestNegAndil));
      const extB = Math.max(b.maxPosAndil, Math.abs(b.deepestNegAndil));
      if (extB !== extA) return extB - extA;
      return a.kodeKomoditas.localeCompare(b.kodeKomoditas);
    });

  return { totalAvailableMonths, rows };
}

