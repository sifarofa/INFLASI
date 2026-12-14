import { BULAN_OPTIONS, getRegionInfo } from '../data/regions';
import type {
  CommodityQualityAverageRow,
  KabKotaCode,
  PeriodSelection,
  PriceAggregationMethod,
  QualityMonthlyCell,
  QualityPriceSummaryRow,
  RangeAggregationBasis,
  RespondentFrequency,
  RespondentPriceObservation,
  RespondentRHDataset,
} from '../types/inflasi';

export interface QualityRespondentDetailRow {
  periodKey: string;
  periodLabel: string;
  regionCode: KabKotaCode;
  regionName: string;
  frequency: RespondentFrequency;
  kodeKomoditas: string;
  komoditas: string;
  kodeKualitas: string;
  kualitas: string;
  jenisPasar: string;
  pasar: string;
  namaResponden: string;
  price: number;
  weeklyPrices: (number | null)[];
  hargaDiperbaiki: boolean;
  perluPerbaikan: boolean;
  catatan: string;
}

export function toPeriodKey(p: PeriodSelection): string {
  return `${p.year}-${p.month}`;
}

export function formatShortMonthYear(p: PeriodSelection): string {
  const b = BULAN_OPTIONS.find((opt) => opt.value === p.month)?.label.slice(0, 3) ?? String(p.month);
  return `${b} ${p.year}`;
}

export function enumeratePeriodsInRange(
  startPeriod: PeriodSelection,
  endPeriod: PeriodSelection
): PeriodSelection[] {
  const s1 = startPeriod.year * 12 + (startPeriod.month - 1);
  const s2 = endPeriod.year * 12 + (endPeriod.month - 1);
  const minS = Math.min(s1, s2);
  const maxS = Math.max(s1, s2);

  const list: PeriodSelection[] = [];
  for (let s = minS; s <= maxS; s++) {
    list.push({
      year: Math.floor(s / 12),
      month: (s % 12) + 1,
    });
  }
  return list;
}

export function computeAverage(values: number[], method: PriceAggregationMethod): number | null {
  const positive = values.filter((v) => Number.isFinite(v) && v > 0);
  if (positive.length === 0) return null;

  if (method === 'GEOMETRIC') {
    const logSum = positive.reduce((acc, v) => acc + Math.log(v), 0);
    return Math.exp(logSum / positive.length);
  }
  const sum = positive.reduce((acc, v) => acc + v, 0);
  return sum / positive.length;
}

function resolveObservationCurrentPrice(
  obs: RespondentPriceObservation,
  method: PriceAggregationMethod
): number | null {
  const positives = (obs.currPrices ?? []).filter(
    (v): v is number => v !== null && Number.isFinite(v) && v > 0
  );
  if (positives.length > 0) {
    return computeAverage(positives, method);
  }
  if (obs.currAvgPrice !== null && Number.isFinite(obs.currAvgPrice) && obs.currAvgPrice > 0) {
    return obs.currAvgPrice;
  }
  return null;
}

function buildQualityIdentifier(obs: RespondentPriceObservation): string {
  const kodeKual = String(obs.kodeKualitas ?? '').trim();
  const namaKual = String(obs.kualitas ?? '').trim().toUpperCase();
  if (kodeKual && kodeKual !== '0') {
    return kodeKual;
  }
  return namaKual || 'TANPA_KUALITAS';
}

function normalizeMarketType(val?: string | null): string {
  return String(val ?? '').trim();
}

export function extractDistinctMarketTypes(datasets: RespondentRHDataset[]): string[] {
  const seen = new Map<string, string>();
  for (const ds of datasets) {
    for (const obs of ds.observations) {
      const label = normalizeMarketType(obs.jenisPasar);
      if (!label) continue;
      const key = label.toLowerCase();
      if (!seen.has(key)) {
        seen.set(key, label);
      }
    }
  }
  return Array.from(seen.values()).sort((a, b) => a.localeCompare(b));
}

function matchesMarketType(obsJenisPasar: string | undefined, marketTypeFilter?: string): boolean {
  if (!marketTypeFilter || marketTypeFilter === 'ALL') return true;
  return normalizeMarketType(obsJenisPasar).toLowerCase() === marketTypeFilter.trim().toLowerCase();
}

export function buildQualityPriceSummaryRows(params: {
  datasets: RespondentRHDataset[];
  periods: PeriodSelection[];
  method: PriceAggregationMethod;
  basis: RangeAggregationBasis;
  marketTypeFilter?: string;
}): QualityPriceSummaryRow[] {
  const { datasets, periods, method, basis, marketTypeFilter } = params;
  const periodKeys = new Set(periods.map(toPeriodKey));

  interface QualityBucket {
    qualityKey: string;
    regionCode: KabKotaCode;
    regionName: string;
    frequency: RespondentFrequency;
    kodeKomoditas: string;
    komoditas: string;
    kodeKualitas: string;
    kualitas: string;
    perMonthValues: Map<string, number[]>;
  }

  const buckets = new Map<string, QualityBucket>();

  for (const ds of datasets) {
    const pKey = toPeriodKey(ds.period);
    if (!periodKeys.has(pKey)) continue;
    const regInfo = getRegionInfo(ds.regionCode);

    for (const obs of ds.observations) {
      if (!matchesMarketType(obs.jenisPasar, marketTypeFilter)) continue;
      const price = resolveObservationCurrentPrice(obs, method);
      if (price === null) continue;

      const qualId = buildQualityIdentifier(obs);
      const qualityKey = `${ds.regionCode}|${ds.frequency}|${obs.kodeKomoditas}|${qualId}`;

      let bucket = buckets.get(qualityKey);
      if (!bucket) {
        bucket = {
          qualityKey,
          regionCode: ds.regionCode,
          regionName: regInfo.shortName,
          frequency: ds.frequency,
          kodeKomoditas: obs.kodeKomoditas,
          komoditas: obs.komoditas || obs.kodeKomoditas,
          kodeKualitas: obs.kodeKualitas || '-',
          kualitas: obs.kualitas || '-',
          perMonthValues: new Map<string, number[]>(),
        };
        buckets.set(qualityKey, bucket);
      } else {
        if ((!bucket.komoditas || bucket.komoditas === bucket.kodeKomoditas) && obs.komoditas) {
          bucket.komoditas = obs.komoditas;
        }
        if ((!bucket.kualitas || bucket.kualitas === '-') && obs.kualitas) {
          bucket.kualitas = obs.kualitas;
        }
      }

      const arr = bucket.perMonthValues.get(pKey) ?? [];
      arr.push(price);
      bucket.perMonthValues.set(pKey, arr);
    }
  }

  const rows: QualityPriceSummaryRow[] = [];

  for (const b of buckets.values()) {
    const monthlyMap: Record<string, QualityMonthlyCell> = {};
    const monthlyAvgs: number[] = [];
    const allObsPrices: number[] = [];
    let totalObsCount = 0;

    for (const p of periods) {
      const pKey = toPeriodKey(p);
      const vals = b.perMonthValues.get(pKey) ?? [];
      const avg = computeAverage(vals, method);
      monthlyMap[pKey] = {
        periodKey: pKey,
        avgPrice: avg,
        obsCount: vals.length,
      };
      if (avg !== null) {
        monthlyAvgs.push(avg);
      }
      totalObsCount += vals.length;
      for (const v of vals) allObsPrices.push(v);
    }

    const rangeAvgPrice =
      basis === 'MONTHLY_AVERAGE'
        ? computeAverage(monthlyAvgs, method)
        : computeAverage(allObsPrices, method);

    const minPrice = monthlyAvgs.length > 0 ? Math.min(...monthlyAvgs) : null;
    const maxPrice = monthlyAvgs.length > 0 ? Math.max(...monthlyAvgs) : null;
    const firstAvg = monthlyAvgs.length > 0 ? monthlyAvgs[0] : null;
    const lastAvg = monthlyAvgs.length > 0 ? monthlyAvgs[monthlyAvgs.length - 1] : null;
    const pctChange =
      firstAvg && lastAvg && firstAvg > 0 && monthlyAvgs.length >= 2
        ? ((lastAvg - firstAvg) / firstAvg) * 100
        : null;

    rows.push({
      qualityKey: b.qualityKey,
      regionCode: b.regionCode,
      regionName: b.regionName,
      frequency: b.frequency,
      kodeKomoditas: b.kodeKomoditas,
      komoditas: b.komoditas,
      kodeKualitas: b.kodeKualitas,
      kualitas: b.kualitas,
      monthlyMap,
      activeMonthCount: monthlyAvgs.length,
      totalObsCount,
      rangeAvgPrice,
      minPrice,
      maxPrice,
      pctChange,
    });
  }

  return rows.sort((a, b) => {
    if (a.regionCode !== b.regionCode) return a.regionCode.localeCompare(b.regionCode);
    if (a.kodeKomoditas !== b.kodeKomoditas) return a.kodeKomoditas.localeCompare(b.kodeKomoditas);
    if (a.kualitas !== b.kualitas) return a.kualitas.localeCompare(b.kualitas);
    return a.frequency.localeCompare(b.frequency);
  });
}

export function buildCommodityQualityAverageRows(params: {
  selectedQualityRows: QualityPriceSummaryRow[];
  datasets: RespondentRHDataset[];
  periods: PeriodSelection[];
  method: PriceAggregationMethod;
  basis: RangeAggregationBasis;
  marketTypeFilter?: string;
}): CommodityQualityAverageRow[] {
  const { selectedQualityRows, datasets, periods, method, basis, marketTypeFilter } = params;
  if (selectedQualityRows.length === 0) return [];

  const selectedKeySet = new Set(selectedQualityRows.map((r) => r.qualityKey));
  const periodKeys = new Set(periods.map(toPeriodKey));

  interface CommodityBucket {
    commodityKey: string;
    regionCode: KabKotaCode;
    regionName: string;
    frequency: RespondentFrequency;
    kodeKomoditas: string;
    komoditas: string;
    qualityNames: Set<string>;
    perMonthQualityMeans: Map<string, number[]>;
    perMonthAllObs: Map<string, number[]>;
  }

  const commBuckets = new Map<string, CommodityBucket>();

  // Kumpulkan struktur dasar komoditas & rata-rata per kualitas per bulan dari baris kualitas terpilih
  for (const qRow of selectedQualityRows) {
    const cKey = `${qRow.regionCode}|${qRow.frequency}|${qRow.kodeKomoditas}`;
    let cb = commBuckets.get(cKey);
    if (!cb) {
      cb = {
        commodityKey: cKey,
        regionCode: qRow.regionCode,
        regionName: qRow.regionName,
        frequency: qRow.frequency,
        kodeKomoditas: qRow.kodeKomoditas,
        komoditas: qRow.komoditas,
        qualityNames: new Set<string>(),
        perMonthQualityMeans: new Map<string, number[]>(),
        perMonthAllObs: new Map<string, number[]>(),
      };
      commBuckets.set(cKey, cb);
    }
    cb.qualityNames.add(qRow.kualitas);

    for (const p of periods) {
      const pKey = toPeriodKey(p);
      const cell = qRow.monthlyMap[pKey];
      if (cell && cell.avgPrice !== null && cell.avgPrice > 0) {
        const arr = cb.perMonthQualityMeans.get(pKey) ?? [];
        arr.push(cell.avgPrice);
        cb.perMonthQualityMeans.set(pKey, arr);
      }
    }
  }

  // Kumpulkan juga jumlah observasi & harga observasi aktual untuk basis OBSERVATION_AVERAGE
  for (const ds of datasets) {
    const pKey = toPeriodKey(ds.period);
    if (!periodKeys.has(pKey)) continue;
    for (const obs of ds.observations) {
      if (!matchesMarketType(obs.jenisPasar, marketTypeFilter)) continue;
      const qualId = buildQualityIdentifier(obs);
      const qKey = `${ds.regionCode}|${ds.frequency}|${obs.kodeKomoditas}|${qualId}`;
      if (!selectedKeySet.has(qKey)) continue;

      const price = resolveObservationCurrentPrice(obs, method);
      if (price === null) continue;

      const cKey = `${ds.regionCode}|${ds.frequency}|${obs.kodeKomoditas}`;
      const cb = commBuckets.get(cKey);
      if (!cb) continue;

      const arr = cb.perMonthAllObs.get(pKey) ?? [];
      arr.push(price);
      cb.perMonthAllObs.set(pKey, arr);
    }
  }

  const rows: CommodityQualityAverageRow[] = [];

  for (const cb of commBuckets.values()) {
    const monthlyMap: Record<string, QualityMonthlyCell> = {};
    const monthlyAvgs: number[] = [];
    const allObsPrices: number[] = [];
    let totalObsCount = 0;

    for (const p of periods) {
      const pKey = toPeriodKey(p);
      const qualMeans = cb.perMonthQualityMeans.get(pKey) ?? [];
      const obsPrices = cb.perMonthAllObs.get(pKey) ?? [];

      const avg =
        basis === 'MONTHLY_AVERAGE'
          ? computeAverage(qualMeans, method)
          : computeAverage(obsPrices, method);

      monthlyMap[pKey] = {
        periodKey: pKey,
        avgPrice: avg,
        obsCount: obsPrices.length,
      };
      if (avg !== null) {
        monthlyAvgs.push(avg);
      }
      totalObsCount += obsPrices.length;
      for (const v of obsPrices) allObsPrices.push(v);
    }

    const rangeAvgPrice =
      basis === 'MONTHLY_AVERAGE'
        ? computeAverage(monthlyAvgs, method)
        : computeAverage(allObsPrices, method);

    const minPrice = monthlyAvgs.length > 0 ? Math.min(...monthlyAvgs) : null;
    const maxPrice = monthlyAvgs.length > 0 ? Math.max(...monthlyAvgs) : null;
    const firstAvg = monthlyAvgs.length > 0 ? monthlyAvgs[0] : null;
    const lastAvg = monthlyAvgs.length > 0 ? monthlyAvgs[monthlyAvgs.length - 1] : null;
    const pctChange =
      firstAvg && lastAvg && firstAvg > 0 && monthlyAvgs.length >= 2
        ? ((lastAvg - firstAvg) / firstAvg) * 100
        : null;

    rows.push({
      commodityKey: cb.commodityKey,
      regionCode: cb.regionCode,
      regionName: cb.regionName,
      frequency: cb.frequency,
      kodeKomoditas: cb.kodeKomoditas,
      komoditas: cb.komoditas,
      selectedQualityCount: cb.qualityNames.size,
      selectedQualityNames: Array.from(cb.qualityNames).sort((a, b) => a.localeCompare(b)),
      monthlyMap,
      activeMonthCount: monthlyAvgs.length,
      totalObsCount,
      rangeAvgPrice,
      minPrice,
      maxPrice,
      pctChange,
    });
  }

  return rows.sort((a, b) => {
    if (a.regionCode !== b.regionCode) return a.regionCode.localeCompare(b.regionCode);
    if (a.kodeKomoditas !== b.kodeKomoditas) return a.kodeKomoditas.localeCompare(b.kodeKomoditas);
    return a.frequency.localeCompare(b.frequency);
  });
}

export function buildQualityDetailAuditRows(params: {
  selectedQualityKeys: Set<string>;
  datasets: RespondentRHDataset[];
  periods: PeriodSelection[];
  method: PriceAggregationMethod;
  marketTypeFilter?: string;
}): QualityRespondentDetailRow[] {
  const { selectedQualityKeys, datasets, periods, method, marketTypeFilter } = params;
  const periodKeys = new Set(periods.map(toPeriodKey));
  const rows: QualityRespondentDetailRow[] = [];

  for (const ds of datasets) {
    const pKey = toPeriodKey(ds.period);
    if (!periodKeys.has(pKey)) continue;
    const regInfo = getRegionInfo(ds.regionCode);
    const periodLabel = formatShortMonthYear(ds.period);

    for (const obs of ds.observations) {
      if (!matchesMarketType(obs.jenisPasar, marketTypeFilter)) continue;
      const qualId = buildQualityIdentifier(obs);
      const qKey = `${ds.regionCode}|${ds.frequency}|${obs.kodeKomoditas}|${qualId}`;
      if (!selectedQualityKeys.has(qKey)) continue;

      const price = resolveObservationCurrentPrice(obs, method);
      if (price === null) continue;

      rows.push({
        periodKey: pKey,
        periodLabel,
        regionCode: ds.regionCode,
        regionName: regInfo.shortName,
        frequency: ds.frequency,
        kodeKomoditas: obs.kodeKomoditas,
        komoditas: obs.komoditas || obs.kodeKomoditas,
        kodeKualitas: obs.kodeKualitas || '-',
        kualitas: obs.kualitas || '-',
        jenisPasar: obs.jenisPasar || '-',
        pasar: obs.pasar || '-',
        namaResponden: obs.namaResponden || '-',
        price,
        weeklyPrices: obs.currPrices ?? [],
        hargaDiperbaiki: Boolean(obs.hargaDiperbaiki),
        perluPerbaikan: Boolean(obs.perluPerbaikan),
        catatan: obs.catatan ?? '',
      });
    }
  }

  return rows;
}
