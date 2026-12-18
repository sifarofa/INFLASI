import React, { useMemo, useState } from 'react';
import { Download, Plus, Search, X } from 'lucide-react';
import type { GlobalRilisFilter, RilisInflasiRecord } from '../../types/rilisInflasi';
import { BULAN_OPTIONS } from '../../data/regions';
import {
  getAnnualCommodityDrivers,
  getAvailablePeriods,
  getCommodityCatalog,
  getCommodityFrequencyAnalysis,
  getCustomCommodityTimeSeries,
  getKalbarMultiYearSeries,
  getKalbarRegionsInDatabase,
} from '../../utils/rilisInflasiAnalytics';
import {
  formatFullBulanTahun,
  formatShortBulanTahun,
  KALBAR_PROVINCE_CODE,
} from '../../utils/rilisInflasiParser';
import { formatAndil, formatIndex, formatNumber, formatSignedPct } from '../../utils/formatters';
import { exportTableToXlsx } from '../../utils/rilisExcelAndChartExport';
import { PaparanChartsSection } from './PaparanChartsSection';
import { PaparanPyramidChart } from './PaparanPyramidChart';
import { useRilisAppearance } from './RilisAppearanceContext';

interface PaparanKalbarTabViewProps {
  records: RilisInflasiRecord[];
  filter: GlobalRilisFilter;
}

type PaparanSubTab = 'series' | 'setahun' | 'frekuensi' | 'cek_komoditas' | 'grafik';
type FrekuensiViewMode = 'PIRAMIDA' | 'SERING_MUNCUL' | 'TABEL_FREKUENSI';

function valueBadgeClass(val: number): string {
  if (val > 1e-6) return 'text-rose-600 bg-rose-50';
  if (val < -1e-6) return 'text-emerald-600 bg-emerald-50';
  return 'text-slate-600 bg-slate-100';
}

export const PaparanKalbarTabView: React.FC<PaparanKalbarTabViewProps> = ({
  records,
  filter,
}) => {
  const { config } = useRilisAppearance();
  const [activeSubTab, setActiveSubTab] = useState<PaparanSubTab>('series');
  const [frekuensiView, setFrekuensiView] = useState<FrekuensiViewMode>('PIRAMIDA');

  const kalbarRegions = useMemo(() => getKalbarRegionsInDatabase(records), [records]);
  const availablePeriods = useMemo(() => getAvailablePeriods(records), [records]);
  const catalog = useMemo(() => getCommodityCatalog(records), [records]);

  const activeRegion = useMemo(() => {
    if (kalbarRegions.some((r) => r.kodeKota === filter.wilayah)) return filter.wilayah;
    return (
      kalbarRegions.find((r) => r.kodeKota === KALBAR_PROVINCE_CODE)?.kodeKota ??
      kalbarRegions[0]?.kodeKota ??
      KALBAR_PROVINCE_CODE
    );
  }, [kalbarRegions, filter.wilayah]);

  const activeRegionName =
    kalbarRegions.find((r) => r.kodeKota === activeRegion)?.namaKota ?? 'PROV KALIMANTAN BARAT';

  // 1. Series Multi-Tahun state
  const [seriesMetric, setSeriesMetric] = useState<'MOM' | 'YOY' | 'YTD'>(
    filter.indicator === 'MOM' ? 'MOM' : 'YOY'
  );

  // 2. Pendorong Setahun state
  const [annualDir, setAnnualDir] = useState<'INF' | 'DEF' | 'NET'>('INF');

  // 3. Customizable analysis period range & Top-N
  const chronologicalPeriods = useMemo(
    () => [...availablePeriods].reverse(),
    [availablePeriods]
  );

  const toPeriodKey = (tahun: number, bulan: number) =>
    `${tahun}-${String(bulan).padStart(2, '0')}`;

  const parsePeriodKey = (key: string): { tahun: number; bulan: number } | null => {
    const [yStr, mStr] = key.split('-');
    const tahun = Number(yStr);
    const bulan = Number(mStr);
    if (!Number.isFinite(tahun) || !Number.isFinite(bulan) || bulan < 1 || bulan > 12) {
      return null;
    }
    return { tahun, bulan };
  };

  const [freqRangeMode, setFreqRangeMode] = useState<'ALL' | 'LAST_12' | 'ACTIVE_YEAR' | 'CUSTOM'>('ALL');
  const [customStartKey, setCustomStartKey] = useState<string>('');
  const [customEndKey, setCustomEndKey] = useState<string>('');
  const [freqTopN, setFreqTopN] = useState<number>(10);

  // 4. Cek per Komoditas state
  const defaultCustomCodes = useMemo(() => {
    const preferred = ['0111001', '0112003', '0117105', '0633001', '1121001'];
    const found = preferred.filter((c) => catalog.some((cat) => cat.kodeKomoditas === c));
    return found.length > 0 ? found : catalog.slice(0, 3).map((c) => c.kodeKomoditas);
  }, [catalog]);

  const [selectedCustomCodes, setSelectedCustomCodes] = useState<string[]>(defaultCustomCodes);
  const [customSearch, setCustomSearch] = useState('');
  const [customViewMode, setCustomViewMode] = useState<'SERIES' | 'CROSS_KALBAR'>('SERIES');

  const multiYear = useMemo(
    () => getKalbarMultiYearSeries(records, activeRegion),
    [records, activeRegion]
  );

  const annualDrivers = useMemo(
    () =>
      getAnnualCommodityDrivers(
        records,
        filter.tahun,
        activeRegion,
        filter.indicator,
        annualDir
      ),
    [records, filter.tahun, activeRegion, filter.indicator, annualDir]
  );

  const oldestPeriod = chronologicalPeriods[0];
  const newestPeriod = chronologicalPeriods[chronologicalPeriods.length - 1];

  const effectiveStartKey = useMemo(() => {
    if (freqRangeMode === 'CUSTOM' && customStartKey) return customStartKey;
    if (freqRangeMode === 'ACTIVE_YEAR') return toPeriodKey(filter.tahun, 1);
    if (freqRangeMode === 'LAST_12') {
      const s = filter.tahun * 12 + (filter.bulan - 1) - 11;
      const y = Math.floor(s / 12);
      const m = (s % 12) + 1;
      return toPeriodKey(y, m);
    }
    return oldestPeriod ? toPeriodKey(oldestPeriod.tahun, oldestPeriod.bulan) : toPeriodKey(2024, 1);
  }, [freqRangeMode, customStartKey, filter.tahun, filter.bulan, oldestPeriod]);

  const effectiveEndKey = useMemo(() => {
    if (freqRangeMode === 'CUSTOM' && customEndKey) return customEndKey;
    if (freqRangeMode === 'ACTIVE_YEAR') return toPeriodKey(filter.tahun, 12);
    if (freqRangeMode === 'LAST_12') return toPeriodKey(filter.tahun, filter.bulan);
    return newestPeriod ? toPeriodKey(newestPeriod.tahun, newestPeriod.bulan) : toPeriodKey(filter.tahun, filter.bulan);
  }, [freqRangeMode, customEndKey, filter.tahun, filter.bulan, newestPeriod]);

  const { startSerial, endSerial, rangeLabel } = useMemo(() => {
    const startParsed = parsePeriodKey(effectiveStartKey) ?? { tahun: 2024, bulan: 1 };
    const endParsed = parsePeriodKey(effectiveEndKey) ?? { tahun: filter.tahun, bulan: filter.bulan };
    const rawS = startParsed.tahun * 12 + (startParsed.bulan - 1);
    const rawE = endParsed.tahun * 12 + (endParsed.bulan - 1);
    const minS = Math.min(rawS, rawE);
    const maxS = Math.max(rawS, rawE);

    const minY = Math.floor(minS / 12);
    const minM = (minS % 12) + 1;
    const maxY = Math.floor(maxS / 12);
    const maxM = (maxS % 12) + 1;

    const spanLabel = `${formatShortBulanTahun(minY, minM)} – ${formatShortBulanTahun(maxY, maxM)}`;
    if (freqRangeMode === 'ACTIVE_YEAR') {
      return { startSerial: minS, endSerial: maxS, rangeLabel: `Tahun ${filter.tahun} (${spanLabel})` };
    }
    if (freqRangeMode === 'LAST_12') {
      return { startSerial: minS, endSerial: maxS, rangeLabel: `12 Bulan Terakhir (${spanLabel})` };
    }
    if (freqRangeMode === 'ALL') {
      return { startSerial: minS, endSerial: maxS, rangeLabel: `Seluruh Database (${spanLabel})` };
    }
    return { startSerial: minS, endSerial: maxS, rangeLabel: `Custom (${spanLabel})` };
  }, [effectiveStartKey, effectiveEndKey, freqRangeMode, filter.tahun]);

  const applyPresetRange = (mode: 'ALL' | 'LAST_12' | 'ACTIVE_YEAR') => {
    setFreqRangeMode(mode);
    if (mode === 'ALL') {
      if (oldestPeriod) setCustomStartKey(toPeriodKey(oldestPeriod.tahun, oldestPeriod.bulan));
      if (newestPeriod) setCustomEndKey(toPeriodKey(newestPeriod.tahun, newestPeriod.bulan));
    } else if (mode === 'ACTIVE_YEAR') {
      const yearPeriods = chronologicalPeriods.filter((p) => p.tahun === filter.tahun);
      const first = yearPeriods[0];
      const last = yearPeriods[yearPeriods.length - 1];
      setCustomStartKey(first ? toPeriodKey(first.tahun, first.bulan) : toPeriodKey(filter.tahun, 1));
      setCustomEndKey(last ? toPeriodKey(last.tahun, last.bulan) : toPeriodKey(filter.tahun, 12));
    } else if (mode === 'LAST_12') {
      const s = filter.tahun * 12 + (filter.bulan - 1) - 11;
      const y = Math.floor(s / 12);
      const m = (s % 12) + 1;
      setCustomStartKey(toPeriodKey(y, m));
      setCustomEndKey(toPeriodKey(filter.tahun, filter.bulan));
    }
  };

  const frequencyData = useMemo(
    () =>
      getCommodityFrequencyAnalysis(
        records,
        activeRegion,
        filter.indicator,
        startSerial,
        endSerial,
        freqTopN
      ),
    [records, activeRegion, filter.indicator, startSerial, endSerial, freqTopN]
  );

  const customSeriesRows = useMemo(() => {
    const allRows = getCustomCommodityTimeSeries(records, activeRegion, selectedCustomCodes);
    return allRows.filter((r) => {
      const s = r.tahun * 12 + (r.bulan - 1);
      return s >= startSerial && s <= endSerial;
    });
  }, [records, activeRegion, selectedCustomCodes, startSerial, endSerial]);

  const customCrossKalbarRows = useMemo(() => {
    if (selectedCustomCodes.length === 0) return [];
    const codeSet = new Set(selectedCustomCodes);
    const kalbarSet = new Set(kalbarRegions.map((r) => r.kodeKota));
    const lookup = new Map<string, RilisInflasiRecord>();

    for (const r of records) {
      if (
        r.tahun === filter.tahun &&
        r.bulan === filter.bulan &&
        r.flag === 3 &&
        kalbarSet.has(r.kodeKota) &&
        codeSet.has(r.kodeKomoditas)
      ) {
        lookup.set(`${r.kodeKomoditas}|${r.kodeKota}`, r);
      }
    }

    return selectedCustomCodes.map((kode) => {
      const meta = catalog.find((c) => c.kodeKomoditas === kode);
      return {
        kodeKomoditas: kode,
        namaKomoditas: meta?.namaKomoditas ?? kode,
        byRegion: Object.fromEntries(
          kalbarRegions.map((reg) => [reg.kodeKota, lookup.get(`${kode}|${reg.kodeKota}`) ?? null])
        ) as Record<string, RilisInflasiRecord | null>,
      };
    });
  }, [records, filter.tahun, filter.bulan, selectedCustomCodes, kalbarRegions, catalog]);

  const matchingCustomPicker = useMemo(() => {
    const q = customSearch.trim().toLowerCase();
    const selSet = new Set(selectedCustomCodes);
    return catalog
      .filter(
        (c) =>
          !selSet.has(c.kodeKomoditas) &&
          (!q ||
            c.namaKomoditas.toLowerCase().includes(q) ||
            c.kodeKomoditas.toLowerCase().includes(q))
      )
      .slice(0, 12);
  }, [catalog, customSearch, selectedCustomCodes]);

  const indicatorLabel = filter.indicator === 'MOM' ? 'MtM' : 'YoY';
  const periodLabel = formatFullBulanTahun(filter.tahun, filter.bulan);

  const renderPeriodRangeBar = () => (
    <div className="rounded-xl border border-slate-200 bg-white px-4 py-2.5 shadow-xs flex flex-wrap items-center justify-between gap-3">
      <div className="flex items-center gap-2 text-xs">
        <span className="font-bold text-slate-800">Rentang Analisis:</span>
        <span className="text-slate-500">
          {rangeLabel} · {frequencyData.totalAvailableMonths} bulan
        </span>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div className="flex items-center gap-1.5">
          <label htmlFor="paparan-range-preset" className="text-[11px] font-semibold text-slate-500">
            Rentang
          </label>
          <select
            id="paparan-range-preset"
            value={freqRangeMode}
            onChange={(e) => {
              const val = e.target.value as 'ALL' | 'LAST_12' | 'ACTIVE_YEAR' | 'CUSTOM';
              if (val === 'CUSTOM') {
                setFreqRangeMode('CUSTOM');
              } else {
                applyPresetRange(val);
              }
            }}
            className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-semibold text-slate-900 focus:border-slate-900 focus:bg-white focus:outline-none"
          >
            <option value="ALL">Semua Periode</option>
            <option value="LAST_12">12 Bulan Terakhir</option>
            <option value="ACTIVE_YEAR">Tahun {filter.tahun}</option>
            <option value="CUSTOM">Periode Kustom</option>
          </select>
        </div>

        <div className="flex items-center gap-1.5">
          <label htmlFor="paparan-start-period" className="text-[11px] font-semibold text-slate-500">
            Dari
          </label>
          <select
            id="paparan-start-period"
            value={effectiveStartKey}
            onChange={(e) => {
              const nextStart = e.target.value;
              setCustomStartKey(nextStart);
              if (!customEndKey) setCustomEndKey(effectiveEndKey);
              setFreqRangeMode('CUSTOM');
            }}
            className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-semibold text-slate-900 focus:border-slate-900 focus:bg-white focus:outline-none"
          >
            {chronologicalPeriods.map((p) => {
              const key = toPeriodKey(p.tahun, p.bulan);
              return (
                <option key={`start-${key}`} value={key}>
                  {formatFullBulanTahun(p.tahun, p.bulan)}
                </option>
              );
            })}
          </select>
        </div>

        <div className="flex items-center gap-1.5">
          <label htmlFor="paparan-end-period" className="text-[11px] font-semibold text-slate-500">
            Sampai
          </label>
          <select
            id="paparan-end-period"
            value={effectiveEndKey}
            onChange={(e) => {
              const nextEnd = e.target.value;
              setCustomEndKey(nextEnd);
              if (!customStartKey) setCustomStartKey(effectiveStartKey);
              setFreqRangeMode('CUSTOM');
            }}
            className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-semibold text-slate-900 focus:border-slate-900 focus:bg-white focus:outline-none"
          >
            {chronologicalPeriods.map((p) => {
              const key = toPeriodKey(p.tahun, p.bulan);
              return (
                <option key={`end-${key}`} value={key}>
                  {formatFullBulanTahun(p.tahun, p.bulan)}
                </option>
              );
            })}
          </select>
        </div>
      </div>
    </div>
  );

  if (kalbarRegions.length === 0) {
    return (
      <div className="rounded-xl border border-amber-200 bg-amber-50 p-6 text-center text-xs text-amber-900">
        Belum ada data wilayah Provinsi Kalimantan Barat (6100 / 61 / 6106–6172) di database.
        Silakan unggah file melalui tombol <strong>Kelola Data</strong> di pojok kanan atas.
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Sub-Tab Pills */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          className="inline-flex flex-wrap items-center gap-1 rounded-full bg-slate-200/70 p-1"
          role="tablist"
          aria-label="Sub-menu Paparan Kalbar"
        >
          {(
            [
              { id: 'series', label: 'Series Multi-Tahun' },
              { id: 'setahun', label: 'Pendorong Setahun' },
              { id: 'frekuensi', label: 'Sering Muncul & Frekuensi' },
              { id: 'cek_komoditas', label: 'Cek per Komoditas' },
              { id: 'grafik', label: 'Grafik Paparan' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={activeSubTab === tab.id}
              onClick={() => setActiveSubTab(tab.id)}
              className={`rounded-full px-4 py-1.5 text-xs font-bold transition-colors whitespace-nowrap ${
                activeSubTab === tab.id
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <span className="text-xs font-semibold text-slate-600">
          Fokus: <strong className="text-slate-900">{activeRegionName}</strong>
        </span>
      </div>

      {/* Sub-Tab 1: Series Multi-Tahun */}
      {activeSubTab === 'series' && (
        <section className="rounded-xl border border-slate-200 bg-white shadow-xs overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-3.5">
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                Series Inflasi Multi-Tahun (Januari–Desember) — {activeRegionName}
              </h2>
              <p className="text-xs text-slate-500">
                Perbandingan antarbulan lintas tahun ({multiYear.years.join(', ') || '—'}) untuk MtM, YoY, dan YtD.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-1.5">
                <label htmlFor="series-metric-select" className="text-[11px] font-semibold text-slate-500">
                  Indikator
                </label>
                <select
                  id="series-metric-select"
                  value={seriesMetric}
                  onChange={(e) => setSeriesMetric(e.target.value as 'MOM' | 'YOY' | 'YTD')}
                  className="h-8 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-900 focus:border-slate-900 focus:outline-none"
                >
                  <option value="MOM">MtM (%)</option>
                  <option value="YTD">YtD (%)</option>
                  <option value="YOY">YoY (%)</option>
                </select>
              </div>
              <button
                type="button"
                onClick={() =>
                  exportTableToXlsx({
                    fileName: `Series_MultiTahun_${activeRegion}_${seriesMetric}.xlsx`,
                    sheetName: `Series_${seriesMetric}`,
                    title: `SERIES INFLASI ${seriesMetric} MULTI-TAHUN — ${activeRegionName}`,
                    headers: ['Bulan', ...multiYear.years.map((y) => `${seriesMetric} ${y} (%)`)],
                    rows: multiYear.rows.map((r) => {
                      const mLabel =
                        BULAN_OPTIONS.find((b) => b.value === r.bulan)?.label ?? String(r.bulan);
                      return [
                        mLabel,
                        ...multiYear.years.map((y) => {
                          const cell = r.byYear[y];
                          if (!cell) return null;
                          const v =
                            seriesMetric === 'MOM'
                              ? cell.infMom
                              : seriesMetric === 'YOY'
                              ? cell.infYoy
                              : cell.infYtd;
                          return Number(v.toFixed(2));
                        }),
                      ];
                    }),
                  })
                }
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap"
              >
                <Download className="h-3.5 w-3.5" />
                <span>Export Excel (.xlsx)</span>
              </button>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table
              className={`${
                config.columnFitMode === 'relaxed' ? 'min-w-full' : 'w-auto'
              } text-xs border-collapse`}
            >
              <thead className="bg-slate-50 text-slate-700 sticky top-0 z-20 border-b border-slate-200">
                <tr>
                  <th className="sticky left-0 z-30 bg-slate-50 px-4 py-2.5 text-left font-semibold border-r border-slate-200">
                    Bulan
                  </th>
                  {multiYear.years.map((y) => (
                    <th key={`yr-${y}`} className="px-4 py-2.5 text-right font-bold font-mono">
                      {y} ({seriesMetric === 'MOM' ? 'MtM' : seriesMetric === 'YOY' ? 'YoY' : 'YtD'})
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {multiYear.rows.map((r) => {
                  const mLabel =
                    BULAN_OPTIONS.find((b) => b.value === r.bulan)?.label ?? String(r.bulan);
                  return (
                    <tr key={`m-${r.bulan}`} className="hover:bg-slate-50/80">
                      <td className="sticky left-0 z-10 bg-white px-4 py-2 font-semibold text-slate-900 border-r border-slate-100">
                        {mLabel}
                      </td>
                      {multiYear.years.map((y) => {
                        const cell = r.byYear[y];
                        const val = cell
                          ? seriesMetric === 'MOM'
                            ? cell.infMom
                            : seriesMetric === 'YOY'
                            ? cell.infYoy
                            : cell.infYtd
                          : null;
                        return (
                          <td
                            key={`m-${r.bulan}-y-${y}`}
                            className="px-4 py-2 text-right font-mono tabular-nums"
                          >
                            {val !== null ? (
                              <span
                                className={`inline-block rounded-md px-2 py-0.5 font-bold ${valueBadgeClass(
                                  val
                                )}`}
                              >
                                {formatSignedPct(val, 2)}
                              </span>
                            ) : (
                              <span className="text-slate-300">—</span>
                            )}
                          </td>
                        );
                      })}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Sub-Tab 2: Pendorong Setahun */}
      {activeSubTab === 'setahun' && (
        <section className="rounded-xl border border-slate-200 bg-white shadow-xs overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-3.5">
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                Komoditas Pendorong dalam Setahun (Tahun {filter.tahun} · Andil {indicatorLabel}) — {activeRegionName}
              </h2>
              <p className="text-xs text-slate-500">
                Rincian andil bulanan Januari–Desember dan total akumulasi andil dalam 1 tahun kalender.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-1.5">
                <label htmlFor="annual-dir-select" className="text-[11px] font-semibold text-slate-500">
                  Arah
                </label>
                <select
                  id="annual-dir-select"
                  value={annualDir}
                  onChange={(e) => setAnnualDir(e.target.value as 'INF' | 'DEF' | 'NET')}
                  className="h-8 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-900 focus:border-slate-900 focus:outline-none"
                >
                  <option value="INF">Pendorong Inflasi (+)</option>
                  <option value="DEF">Pendorong Deflasi (-)</option>
                  <option value="NET">Akumulasi Terbesar</option>
                </select>
              </div>
              <button
                type="button"
                onClick={() =>
                  exportTableToXlsx({
                    fileName: `Pendorong_Setahun_${activeRegion}_${filter.tahun}_${indicatorLabel}.xlsx`,
                    sheetName: 'Pendorong_Setahun',
                    title: `KOMODITAS PENDORONG SETAHUN (${filter.tahun}) — ${activeRegionName} (${indicatorLabel})`,
                    headers: [
                      'No',
                      'Kode',
                      'Komoditas',
                      ...BULAN_OPTIONS.map((b) => b.label.slice(0, 3)),
                      'Akumulasi',
                      'Rata-rata',
                    ],
                    rows: annualDrivers.slice(0, 40).map((r, idx) => [
                      idx + 1,
                      r.kodeKomoditas,
                      r.namaKomoditas,
                      ...BULAN_OPTIONS.map((b) => {
                        const v = r.monthlyAndil[b.value];
                        return v !== null && v !== undefined ? Number(v.toFixed(4)) : null;
                      }),
                      Number(r.akumulasi.toFixed(4)),
                      Number(r.rataRata.toFixed(4)),
                    ]),
                  })
                }
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap"
              >
                <Download className="h-3.5 w-3.5" />
                <span>Export Excel (.xlsx)</span>
              </button>
            </div>
          </div>

          <div className="overflow-x-auto max-h-[540px]">
            <table
              className={`${
                config.columnFitMode === 'relaxed' ? 'min-w-full' : 'w-auto'
              } text-xs border-collapse`}
            >
              <thead className="bg-slate-50 text-slate-700 sticky top-0 z-20 border-b border-slate-200">
                <tr>
                  <th
                    className={`sticky left-0 z-30 bg-slate-50 px-3 py-2.5 text-left font-semibold border-r border-slate-200 ${
                      config.columnFitMode === 'relaxed' ? 'min-w-[210px]' : 'min-w-[155px]'
                    }`}
                  >
                    Komoditas
                  </th>
                  {BULAN_OPTIONS.map((b) => (
                    <th key={`ann-m-${b.value}`} className="px-2.5 py-2.5 text-right font-semibold whitespace-nowrap">
                      {b.label.slice(0, 3)}
                    </th>
                  ))}
                  <th className="px-3 py-2.5 text-right font-bold bg-slate-100 border-l border-slate-200 whitespace-nowrap">
                    Akumulasi
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {annualDrivers.length === 0 ? (
                  <tr>
                    <td colSpan={14} className="px-4 py-10 text-center text-slate-500">
                      Tidak ada data komoditas untuk tahun {filter.tahun} pada wilayah ini.
                    </td>
                  </tr>
                ) : (
                  annualDrivers.slice(0, 25).map((r, idx) => (
                    <tr key={`ann-${r.kodeKomoditas}`} className="hover:bg-slate-50/80">
                      <td className="sticky left-0 z-10 bg-white px-3 py-2 font-semibold text-slate-900 border-r border-slate-200 whitespace-normal break-words leading-snug min-w-[150px] max-w-[215px]">
                        <span className="font-mono tabular-nums text-slate-400 mr-1.5">{idx + 1}.</span>
                        {r.namaKomoditas}
                      </td>
                      {BULAN_OPTIONS.map((b) => {
                        const v = r.monthlyAndil[b.value];
                        return (
                          <td
                            key={`ann-${r.kodeKomoditas}-${b.value}`}
                            className={`px-2.5 py-2 text-right font-mono tabular-nums whitespace-nowrap ${
                              v === null || v === undefined
                                ? 'text-slate-300'
                                : v > 0
                                ? 'text-rose-600'
                                : v < 0
                                ? 'text-emerald-600'
                                : 'text-slate-600'
                            }`}
                          >
                            {v !== null && v !== undefined ? formatAndil(v, 4) : '—'}
                          </td>
                        );
                      })}
                      <td className="px-3 py-2 text-right font-mono tabular-nums bg-slate-50/70 border-l border-slate-200 whitespace-nowrap">
                        <span
                          className={`inline-block rounded-md px-2 py-0.5 font-bold ${valueBadgeClass(
                            r.akumulasi
                          )}`}
                        >
                          {formatAndil(r.akumulasi, 4)}
                        </span>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Sub-Tab 3: Sering Muncul & Frekuensi (One view active at a time) */}
      {activeSubTab === 'frekuensi' && (
        <div className="space-y-3">
          {renderPeriodRangeBar()}

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="inline-flex rounded-lg bg-slate-200/70 p-0.5">
              {(
                [
                  { id: 'PIRAMIDA', label: 'Chart Piramida (|Andil| > 0,01)' },
                  { id: 'SERING_MUNCUL', label: 'Daftar Bulan Kemunculan' },
                  { id: 'TABEL_FREKUENSI', label: 'Tabel Rekap Frekuensi' },
                ] as const
              ).map((v) => (
                <button
                  key={v.id}
                  type="button"
                  onClick={() => setFrekuensiView(v.id)}
                  className={`rounded-md px-3 py-1.5 text-xs font-bold transition-colors whitespace-nowrap ${
                    frekuensiView === v.id
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {v.label}
                </button>
              ))}
            </div>

            {frekuensiView !== 'PIRAMIDA' && (
              <select
                aria-label="Filter Top-N Kemunculan per Bulan"
                value={freqTopN}
                onChange={(e) => setFreqTopN(Number(e.target.value))}
                className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-800"
              >
                <option value={5}>Masuk Top 5 per Bulan</option>
                <option value={10}>Masuk Top 10 per Bulan</option>
                <option value={15}>Masuk Top 15 per Bulan</option>
                <option value={20}>Masuk Top 20 per Bulan</option>
              </select>
            )}
          </div>

          {frekuensiView === 'PIRAMIDA' && (
            <PaparanPyramidChart
              records={records}
              activeRegion={activeRegion}
              activeRegionName={activeRegionName}
              startSerial={startSerial}
              endSerial={endSerial}
              rangeLabel={rangeLabel}
            />
          )}

          {frekuensiView === 'SERING_MUNCUL' && (
            <section className="rounded-xl border border-slate-200 bg-white shadow-xs overflow-hidden">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-3.5">
                <div>
                  <h2 className="text-sm font-bold text-slate-900">
                    Komoditas Sering Muncul sebagai Pendorong ({indicatorLabel}) — {activeRegionName}
                  </h2>
                  <p className="text-xs text-slate-500">
                    Rentang {rangeLabel} ({frequencyData.totalAvailableMonths} bulan) · Top {freqTopN} per bulan
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    exportTableToXlsx({
                      fileName: `Komoditas_Sering_Muncul_${activeRegion}_${indicatorLabel}.xlsx`,
                      sheetName: 'Sering_Muncul',
                      title: `KOMODITAS SERING MUNCUL SEBAGAI PENDORONG (${indicatorLabel}) — ${activeRegionName}`,
                      subtitle: `Rentang: ${rangeLabel} · Top ${freqTopN} per bulan`,
                      headers: [
                        'No',
                        'Komoditas',
                        'Arah Dominan',
                        'Bulan Kemunculan Inflasi',
                        'Bulan Kemunculan Deflasi',
                        'Rata-rata Andil',
                        'Akumulasi Andil',
                      ],
                      rows: frequencyData.rows.slice(0, 30).map((r, idx) => [
                        idx + 1,
                        r.namaKomoditas,
                        r.dominantDirection,
                        r.infMonths.join(', '),
                        r.defMonths.join(', '),
                        Number(r.avgAndil.toFixed(4)),
                        Number(r.akumulasiAndil.toFixed(4)),
                      ]),
                    })
                  }
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>Export Excel (.xlsx)</span>
                </button>
              </div>

              <div className="overflow-x-auto max-h-[520px]">
                <table
                  className={`${
                    config.columnFitMode === 'relaxed' ? 'min-w-full' : 'w-auto'
                  } text-xs border-collapse`}
                >
                  <thead className="bg-slate-50 text-slate-700 sticky top-0 z-10 border-b border-slate-200">
                    <tr>
                      <th className="px-3 py-2.5 text-center font-semibold w-10">#</th>
                      <th className="px-3 py-2.5 text-left font-semibold">Komoditas</th>
                      <th className="px-3 py-2.5 text-left font-semibold">Bulan Muncul (Inflasi +)</th>
                      <th className="px-3 py-2.5 text-left font-semibold">Bulan Muncul (Deflasi -)</th>
                      <th className="px-3 py-2.5 text-right font-semibold whitespace-nowrap">Rata-rata Andil</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {frequencyData.rows.slice(0, 25).map((r, idx) => (
                      <tr key={`sering-${r.kodeKomoditas}`} className="hover:bg-slate-50/80">
                        <td className="px-3 py-2 text-center font-mono tabular-nums text-slate-500">
                          {idx + 1}
                        </td>
                        <td className="px-3 py-2 font-semibold text-slate-900 whitespace-normal break-words leading-snug min-w-[150px] max-w-[225px]">
                          {r.namaKomoditas}
                        </td>
                        <td className="px-3 py-2 text-rose-700 max-w-xs">
                          {r.infMonths.length > 0 ? r.infMonths.join(', ') : '—'}
                        </td>
                        <td className="px-3 py-2 text-emerald-700 max-w-xs">
                          {r.defMonths.length > 0 ? r.defMonths.join(', ') : '—'}
                        </td>
                        <td className="px-3 py-2 text-right font-mono tabular-nums whitespace-nowrap">
                          <span
                            className={`inline-block rounded-md px-2 py-0.5 font-bold ${valueBadgeClass(
                              r.avgAndil
                            )}`}
                          >
                            {formatAndil(r.avgAndil, 4)}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          {frekuensiView === 'TABEL_FREKUENSI' && (
            <section className="rounded-xl border border-slate-200 bg-white shadow-xs overflow-hidden">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-3.5">
                <div>
                  <h2 className="text-sm font-bold text-slate-900">
                    Rekap Frekuensi Kemunculan Komoditas — {activeRegionName}
                  </h2>
                  <p className="text-xs text-slate-500">
                    {frequencyData.rows.length} komoditas pernah masuk Top {freqTopN} dalam{' '}
                    {frequencyData.totalAvailableMonths} bulan ({rangeLabel}).
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    exportTableToXlsx({
                      fileName: `Frekuensi_Kemunculan_${activeRegion}_${indicatorLabel}.xlsx`,
                      sheetName: 'Frekuensi_Komoditas',
                      title: `FREKUENSI KEMUNCULAN KOMODITAS PENDORONG (${indicatorLabel}) — ${activeRegionName}`,
                      subtitle: `Rentang: ${rangeLabel} (${frequencyData.totalAvailableMonths} bulan)`,
                      headers: [
                        'Peringkat',
                        'Kode',
                        'Komoditas',
                        'Kelompok',
                        'Frek. Inflasi (kali)',
                        'Frek. Deflasi (kali)',
                        'Total Kemunculan',
                        'Persentase Bulan (%)',
                        'Rata-rata Andil',
                        'Andil Tertinggi (+)',
                        'Andil Terdalam (-)',
                        'Akumulasi Andil',
                      ],
                      rows: frequencyData.rows.map((r, idx) => [
                        idx + 1,
                        r.kodeKomoditas,
                        r.namaKomoditas,
                        r.kelompokNama,
                        r.infCount,
                        r.defCount,
                        r.totalCount,
                        Number(r.pctMonths.toFixed(2)),
                        Number(r.avgAndil.toFixed(4)),
                        Number(r.maxPositiveAndil.toFixed(4)),
                        Number(r.deepestNegativeAndil.toFixed(4)),
                        Number(r.akumulasiAndil.toFixed(4)),
                      ]),
                    })
                  }
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>Export Excel (.xlsx)</span>
                </button>
              </div>

              <div className="overflow-x-auto max-h-[520px]">
                <table
                  className={`${
                    config.columnFitMode === 'relaxed' ? 'min-w-full' : 'w-auto'
                  } text-xs border-collapse`}
                >
                  <thead className="bg-slate-50 text-slate-700 sticky top-0 z-10 border-b border-slate-200">
                    <tr>
                      <th className="px-3 py-2.5 text-center font-semibold w-10">#</th>
                      <th className="px-3 py-2.5 text-left font-semibold">Komoditas</th>
                      <th className="px-3 py-2.5 text-right font-semibold whitespace-nowrap text-rose-700">
                        Frek. Inf
                      </th>
                      <th className="px-3 py-2.5 text-right font-semibold whitespace-nowrap text-emerald-700">
                        Frek. Def
                      </th>
                      <th className="px-3 py-2.5 text-right font-semibold whitespace-nowrap">Total</th>
                      <th className="px-3 py-2.5 text-right font-semibold whitespace-nowrap">% Bulan</th>
                      <th className="px-3 py-2.5 text-right font-semibold whitespace-nowrap">Rata² Andil</th>
                      <th className="px-3 py-2.5 text-right font-semibold whitespace-nowrap">Andil Ekstrem</th>
                      <th className="px-3 py-2.5 text-right font-semibold whitespace-nowrap">Akumulasi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {frequencyData.rows.slice(0, 35).map((r, idx) => (
                      <tr key={`freq-${r.kodeKomoditas}`} className="hover:bg-slate-50/80">
                        <td className="px-3 py-2 text-center font-mono tabular-nums text-slate-500">
                          {idx + 1}
                        </td>
                        <td className="px-3 py-2 font-semibold text-slate-900 whitespace-normal break-words leading-snug min-w-[150px] max-w-[225px]">
                          {r.namaKomoditas}
                        </td>
                        <td className="px-3 py-2 text-right font-mono tabular-nums font-bold text-rose-600">
                          {r.infCount}x
                        </td>
                        <td className="px-3 py-2 text-right font-mono tabular-nums font-bold text-emerald-600">
                          {r.defCount}x
                        </td>
                        <td className="px-3 py-2 text-right font-mono tabular-nums font-bold text-slate-900">
                          {r.totalCount}x
                        </td>
                        <td className="px-3 py-2 text-right font-mono tabular-nums text-slate-700">
                          {formatNumber(r.pctMonths, 2)}%
                        </td>
                        <td className="px-3 py-2 text-right font-mono tabular-nums text-slate-800">
                          {formatAndil(r.avgAndil, 4)}
                        </td>
                        <td className="px-3 py-2 text-right font-mono tabular-nums text-rose-600">
                          {r.maxPositiveAndil > 0
                            ? formatAndil(r.maxPositiveAndil, 4)
                            : formatAndil(r.deepestNegativeAndil, 4)}
                        </td>
                        <td className="px-3 py-2 text-right font-mono tabular-nums whitespace-nowrap">
                          <span
                            className={`inline-block rounded-md px-2 py-0.5 font-bold ${valueBadgeClass(
                              r.akumulasiAndil
                            )}`}
                          >
                            {formatAndil(r.akumulasiAndil, 4)}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}
        </div>
      )}

      {/* Sub-Tab 4: Cek per Komoditas */}
      {activeSubTab === 'cek_komoditas' && (
        <div className="space-y-3">
          {renderPeriodRangeBar()}

          <section className="rounded-xl border border-slate-200 bg-white shadow-xs overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-3.5">
              <div>
                <h2 className="text-sm font-bold text-slate-900">
                  Cek Perkembangan per Komoditas (Multi-Select)
                </h2>
                <p className="text-xs text-slate-500">
                  Pilih satu atau beberapa komoditas untuk menyusun tabel deret waktu atau perbandingan antar-Kab/Kota Kalbar.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <div className="inline-flex rounded-lg bg-slate-100 p-0.5">
                  <button
                    type="button"
                    onClick={() => setCustomViewMode('SERIES')}
                    className={`rounded-md px-2.5 py-1 text-xs font-bold transition-colors ${
                      customViewMode === 'SERIES'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Deret Waktu ({activeRegionName})
                  </button>
                  <button
                    type="button"
                    onClick={() => setCustomViewMode('CROSS_KALBAR')}
                    className={`rounded-md px-2.5 py-1 text-xs font-bold transition-colors ${
                      customViewMode === 'CROSS_KALBAR'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Lintas Kab/Kota ({periodLabel})
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    if (customViewMode === 'SERIES') {
                      exportTableToXlsx({
                        fileName: `Custom_Komoditas_Series_${activeRegion}.xlsx`,
                        sheetName: 'Custom_Series',
                        title: `TABEL CUSTOM PERKEMBANGAN KOMODITAS — ${activeRegionName}`,
                        headers: [
                          'Periode',
                          'Kode',
                          'Komoditas',
                          'IHK',
                          'Inflasi MtM (%)',
                          'Andil MtM',
                          'Inflasi YoY (%)',
                          'Andil YoY',
                        ],
                        rows: customSeriesRows.map((r) => [
                          r.periodLabel,
                          r.kodeKomoditas,
                          r.namaKomoditas,
                          Number(r.ihk.toFixed(2)),
                          Number(r.infMom.toFixed(2)),
                          Number(r.andilMom.toFixed(4)),
                          Number(r.infYoy.toFixed(2)),
                          Number(r.andilYoy.toFixed(4)),
                        ]),
                      });
                    } else {
                      exportTableToXlsx({
                        fileName: `Custom_Komoditas_Kalbar_${filter.tahun}_${filter.bulan}.xlsx`,
                        sheetName: 'Custom_Kalbar',
                        title: `TABEL CUSTOM KOMODITAS LINTAS KAB/KOTA KALBAR — ${periodLabel}`,
                        headers: [
                          'Kode',
                          'Komoditas',
                          ...kalbarRegions.flatMap((reg) => [
                            `${reg.namaKota} - Inf ${indicatorLabel} (%)`,
                            `${reg.namaKota} - Andil ${indicatorLabel}`,
                          ]),
                        ],
                        rows: customCrossKalbarRows.map((r) => [
                          r.kodeKomoditas,
                          r.namaKomoditas,
                          ...kalbarRegions.flatMap((reg) => {
                            const cell = r.byRegion[reg.kodeKota];
                            if (!cell) return [null, null];
                            return [
                              Number(
                                (filter.indicator === 'MOM' ? cell.infMom : cell.infYoy).toFixed(2)
                              ),
                              Number(
                                (filter.indicator === 'MOM' ? cell.andilMom : cell.andilYoy).toFixed(
                                  4
                                )
                              ),
                            ];
                          }),
                        ]),
                      });
                    }
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>Export Excel (.xlsx)</span>
                </button>
              </div>
            </div>

            {/* Multi-select commodity picker */}
            <div className="border-b border-slate-200 bg-slate-50/70 px-5 py-3.5 space-y-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative w-72">
                  <Search className="h-3.5 w-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={customSearch}
                    onChange={(e) => setCustomSearch(e.target.value)}
                    placeholder="Tambah komoditas ke tabel..."
                    className="w-full rounded-lg border border-slate-200 bg-white pl-8 pr-3 py-1.5 text-xs text-slate-900 focus:border-slate-900 focus:outline-none"
                  />
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  {matchingCustomPicker.slice(0, 6).map((c) => (
                    <button
                      key={`add-${c.kodeKomoditas}`}
                      type="button"
                      onClick={() => setSelectedCustomCodes((prev) => [...prev, c.kodeKomoditas])}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-sky-50 hover:border-sky-300"
                    >
                      <Plus className="h-3 w-3 text-sky-700" />
                      <span>{c.namaKomoditas}</span>
                    </button>
                  ))}
                </div>
              </div>

              {selectedCustomCodes.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[11px] font-semibold text-slate-500 mr-1">
                    Terpilih ({selectedCustomCodes.length}):
                  </span>
                  {selectedCustomCodes.map((code) => {
                    const name = catalog.find((c) => c.kodeKomoditas === code)?.namaKomoditas ?? code;
                    return (
                      <button
                        key={`sel-${code}`}
                        type="button"
                        onClick={() =>
                          setSelectedCustomCodes((prev) => prev.filter((k) => k !== code))
                        }
                        className="inline-flex items-center gap-1 rounded-md bg-slate-900 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-slate-700"
                      >
                        <span>{name}</span>
                        <X className="h-3 w-3 opacity-80" />
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="overflow-x-auto max-h-[480px]">
              {customViewMode === 'SERIES' ? (
                <table
                  className={`${
                    config.columnFitMode === 'relaxed' ? 'min-w-full' : 'w-auto'
                  } text-xs border-collapse`}
                >
                  <thead className="bg-slate-50 text-slate-700 sticky top-0 z-10 border-b border-slate-200">
                    <tr>
                      <th className="px-3 py-2.5 text-left font-semibold">Periode</th>
                      <th className="px-3 py-2.5 text-left font-semibold">Kode</th>
                      <th className="px-3 py-2.5 text-left font-semibold">Komoditas</th>
                      <th className="px-3 py-2.5 text-right font-semibold">IHK</th>
                      <th className="px-3 py-2.5 text-right font-semibold">Inf MtM (%)</th>
                      <th className="px-3 py-2.5 text-right font-semibold">Andil MtM</th>
                      <th className="px-3 py-2.5 text-right font-semibold">Inf YoY (%)</th>
                      <th className="px-3 py-2.5 text-right font-semibold">Andil YoY</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {customSeriesRows.length === 0 ? (
                      <tr>
                        <td colSpan={8} className="px-4 py-8 text-center text-slate-500">
                          Pilih minimal 1 komoditas untuk melihat perkembangan deret waktu.
                        </td>
                      </tr>
                    ) : (
                      customSeriesRows.map((r) => (
                        <tr
                          key={`cs-${r.tahun}-${r.bulan}-${r.kodeKomoditas}`}
                          className="hover:bg-slate-50/80"
                        >
                          <td className="px-3 py-2 font-semibold text-slate-800 whitespace-nowrap">
                            {r.periodLabel}
                          </td>
                          <td className="px-3 py-2 font-mono text-slate-500">{r.kodeKomoditas}</td>
                          <td className="px-3 py-2 font-semibold text-slate-900 whitespace-normal break-words leading-snug max-w-[225px]">{r.namaKomoditas}</td>
                          <td className="px-3 py-2 text-right font-mono tabular-nums">
                            {formatIndex(r.ihk, 2)}
                          </td>
                          <td className="px-3 py-2 text-right font-mono tabular-nums">
                            {formatSignedPct(r.infMom, 2)}
                          </td>
                          <td className="px-3 py-2 text-right font-mono tabular-nums">
                            <span
                              className={`inline-block rounded-md px-2 py-0.5 font-bold ${valueBadgeClass(
                                r.andilMom
                              )}`}
                            >
                              {formatAndil(r.andilMom, 4)}
                            </span>
                          </td>
                          <td className="px-3 py-2 text-right font-mono tabular-nums">
                            {formatSignedPct(r.infYoy, 2)}
                          </td>
                          <td className="px-3 py-2 text-right font-mono tabular-nums">
                            <span
                              className={`inline-block rounded-md px-2 py-0.5 font-bold ${valueBadgeClass(
                                r.andilYoy
                              )}`}
                            >
                              {formatAndil(r.andilYoy, 4)}
                            </span>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              ) : (
                <table
                  className={`${
                    config.columnFitMode === 'relaxed' ? 'min-w-full' : 'w-auto'
                  } text-xs border-collapse`}
                >
                  <thead className="bg-slate-50 text-slate-700 sticky top-0 z-20 border-b border-slate-200">
                    <tr>
                      <th className="sticky left-0 z-30 bg-slate-50 px-3 py-2.5 text-left font-semibold border-r border-slate-200">
                        Komoditas
                      </th>
                      {kalbarRegions.map((reg) => (
                        <th key={`ck-${reg.kodeKota}`} className="px-3 py-2.5 text-right font-semibold whitespace-nowrap">
                          {reg.namaKota}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {customCrossKalbarRows.map((r) => (
                      <tr key={`cc-${r.kodeKomoditas}`} className="hover:bg-slate-50/80">
                        <td className="sticky left-0 z-10 bg-white px-3 py-2 font-semibold text-slate-900 border-r border-slate-100 whitespace-normal break-words leading-snug min-w-[150px] max-w-[215px]">
                          {r.namaKomoditas}
                        </td>
                        {kalbarRegions.map((reg) => {
                          const cell = r.byRegion[reg.kodeKota];
                          const andil = cell
                            ? filter.indicator === 'MOM'
                              ? cell.andilMom
                              : cell.andilYoy
                            : null;
                          const inf = cell
                            ? filter.indicator === 'MOM'
                              ? cell.infMom
                              : cell.infYoy
                            : null;
                          return (
                            <td
                              key={`cc-${r.kodeKomoditas}-${reg.kodeKota}`}
                              className="px-3 py-2 text-right font-mono tabular-nums whitespace-nowrap"
                            >
                              {andil !== null && inf !== null ? (
                                <div className="inline-flex flex-col items-end">
                                  <span
                                    className={`rounded-md px-1.5 py-0.5 font-bold ${valueBadgeClass(
                                      andil
                                    )}`}
                                  >
                                    {formatAndil(andil, 4)}
                                  </span>
                                  <span className="text-[10px] text-slate-500 mt-0.5">
                                    {formatSignedPct(inf, 2)}
                                  </span>
                                </div>
                              ) : (
                                <span className="text-slate-300">—</span>
                              )}
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </section>
        </div>
      )}

      {/* Sub-Tab 5: Grafik Paparan */}
      {activeSubTab === 'grafik' && (
        <div className="space-y-3">
          {renderPeriodRangeBar()}
          <PaparanChartsSection
            records={records}
            filter={filter}
            selectedKalbarRegion={activeRegion}
            startSerial={startSerial}
            endSerial={endSerial}
            rangeLabel={rangeLabel}
            availablePeriods={availablePeriods}
            onCustomRangeChange={(nextStart, nextEnd) => {
              setCustomStartKey(nextStart);
              setCustomEndKey(nextEnd);
              setFreqRangeMode('CUSTOM');
            }}
          />
        </div>
      )}
    </div>
  );
};
