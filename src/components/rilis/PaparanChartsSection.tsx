import React, { useMemo, useRef, useState } from 'react';
import { Download, ImageDown } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { GlobalRilisFilter, RilisInflasiRecord } from '../../types/rilisInflasi';
import {
  getAndilByIndicator,
  getBrsKelompokBreakdown,
  getBrsSummary,
  getKalbarRegionsInDatabase,
  type AvailablePeriodItem,
} from '../../utils/rilisInflasiAnalytics';
import {
  formatFullBulanTahun,
  formatShortBulanTahun,
  KALBAR_PROVINCE_CODE,
} from '../../utils/rilisInflasiParser';
import { formatAndil, formatNumber, formatSignedPct } from '../../utils/formatters';
import {
  downloadChartContainerAsPng,
  exportTableToXlsx,
} from '../../utils/rilisExcelAndChartExport';
import { PaparanCommodityAndilChart } from './PaparanCommodityAndilChart';
import { PaparanMultiYearTrendChart } from './PaparanMultiYearTrendChart';
import { useRilisAppearance } from './RilisAppearanceContext';

interface PaparanChartsSectionProps {
  records: RilisInflasiRecord[];
  filter: GlobalRilisFilter;
  selectedKalbarRegion: string;
  startSerial?: number;
  endSerial?: number;
  rangeLabel?: string;
  availablePeriods?: AvailablePeriodItem[];
  onCustomRangeChange?: (startKey: string, endKey: string) => void;
}

type ActiveChartTab =
  | 'TREN_TAHUNAN'
  | 'TREN'
  | 'KOMODITAS_ANDIL'
  | 'KELOMPOK'
  | 'TOP10'
  | 'WILAYAH';
type Top10Mode = 'GABUNGAN' | 'INFLASI' | 'DEFLASI';
type TrenMetricOption = 'MOM' | 'YTD' | 'YOY' | 'MOM_YOY';
type TrenScopeOption = 'ACTIVE' | 'ALL_KALBAR';

export const PaparanChartsSection: React.FC<PaparanChartsSectionProps> = ({
  records,
  filter,
  selectedKalbarRegion,
  startSerial,
  endSerial,
  rangeLabel,
  availablePeriods,
  onCustomRangeChange,
}) => {
  const { config, uiFontCss, numFontCss, exportAppearance } = useRilisAppearance();
  const [activeChart, setActiveChart] = useState<ActiveChartTab>('TREN_TAHUNAN');
  const [lineMetric, setLineMetric] = useState<TrenMetricOption>(
    filter.indicator === 'MOM' ? 'MOM' : 'YOY'
  );
  const [trenScope, setTrenScope] = useState<TrenScopeOption>('ACTIVE');
  const [top10Mode, setTop10Mode] = useState<Top10Mode>('GABUNGAN');
  const [top10Limit, setTop10Limit] = useState<number>(10);

  const lineContainerRef = useRef<HTMLDivElement | null>(null);
  const kelContainerRef = useRef<HTMLDivElement | null>(null);
  const top10ContainerRef = useRef<HTMLDivElement | null>(null);
  const regContainerRef = useRef<HTMLDivElement | null>(null);

  const periodLabel = formatFullBulanTahun(filter.tahun, filter.bulan);
  const indicatorLabel = filter.indicator === 'MOM' ? 'MtM' : 'YoY';
  const kalbarRegions = useMemo(() => getKalbarRegionsInDatabase(records), [records]);

  const activeRegionName =
    kalbarRegions.find((r) => r.kodeKota === selectedKalbarRegion)?.namaKota ??
    'PROV KALIMANTAN BARAT';

  const isViewingProvince = selectedKalbarRegion === KALBAR_PROVINCE_CODE;

  // 1. Line Chart Data: Active Region vs Prov. Kalbar (if Kab/Kota) vs Nasional ('00')
  //    or Multi-Chart across all Kalbar regions & indicators (MtM, YtD, YoY, MtM & YoY)
  const orderedKalbarRegions = useMemo(() => {
    const order = [KALBAR_PROVINCE_CODE, '6106', '6107', '6111', '6171', '6172'];
    const byCode = new Map(kalbarRegions.map((r) => [r.kodeKota, r]));
    const prioritized = order
      .map((c) => byCode.get(c))
      .filter((r): r is NonNullable<typeof r> => Boolean(r));
    const rest = kalbarRegions.filter((r) => !order.includes(r.kodeKota));
    return [...prioritized, ...rest];
  }, [kalbarRegions]);

  const trenIndicators: Array<'MOM' | 'YTD' | 'YOY'> = useMemo(
    () => (lineMetric === 'MOM_YOY' ? ['MOM', 'YOY'] : [lineMetric]),
    [lineMetric]
  );

  const buildTimeSeriesForRegion = useMemo(() => {
    const provMap = new Map<string, RilisInflasiRecord>();
    const nasMap = new Map<string, RilisInflasiRecord>();
    const regionMaps = new Map<string, Map<string, RilisInflasiRecord>>();
    const allPeriodKeys = new Set<string>();

    for (const r of records) {
      if (r.flag !== 0) continue;
      const key = `${r.tahun}-${String(r.bulan).padStart(2, '0')}`;
      if (r.kodeKota === KALBAR_PROVINCE_CODE) {
        provMap.set(key, r);
        allPeriodKeys.add(key);
      }
      if (r.kodeKota === '00' || r.regionLevel === 'NASIONAL') {
        nasMap.set(key, r);
        allPeriodKeys.add(key);
      }
      let rMap = regionMaps.get(r.kodeKota);
      if (!rMap) {
        rMap = new Map();
        regionMaps.set(r.kodeKota, rMap);
      }
      rMap.set(key, r);
      if (r.kodeKota === selectedKalbarRegion) {
        allPeriodKeys.add(key);
      }
    }

    const sortedKeys = Array.from(allPeriodKeys)
      .sort()
      .filter((k) => {
        if (startSerial === undefined || endSerial === undefined) return true;
        const [y, m] = k.split('-').map(Number);
        const s = y * 12 + (m - 1);
        const minS = Math.min(startSerial, endSerial);
        const maxS = Math.max(startSerial, endSerial);
        return s >= minS && s <= maxS;
      });

    return (kodeKota: string, metric: 'MOM' | 'YTD' | 'YOY') => {
      const regMap = regionMaps.get(kodeKota) ?? new Map<string, RilisInflasiRecord>();
      const pick = (rec: RilisInflasiRecord | undefined) => {
        if (!rec) return null;
        const val = metric === 'MOM' ? rec.infMom : metric === 'YTD' ? rec.infYtd : rec.infYoy;
        return Number(val.toFixed(2));
      };
      return sortedKeys.map((k) => {
        const [y, m] = k.split('-').map(Number);
        return {
          key: k,
          label: formatShortBulanTahun(y, m),
          regionVal: pick(regMap.get(k)),
          provVal: kodeKota === KALBAR_PROVINCE_CODE ? null : pick(provMap.get(k)),
          nasVal: pick(nasMap.get(k)),
        };
      });
    };
  }, [records, selectedKalbarRegion, startSerial, endSerial]);

  const trenPanels = useMemo(() => {
    const regions =
      trenScope === 'ALL_KALBAR'
        ? orderedKalbarRegions
        : [
            kalbarRegions.find((r) => r.kodeKota === selectedKalbarRegion) ?? {
              kodeKota: selectedKalbarRegion,
              namaKota: activeRegionName,
              provinsiKode: KALBAR_PROVINCE_CODE,
              provinsiNama: 'KALIMANTAN BARAT',
              regionLevel: 'PROVINSI' as const,
              isKalbar: true,
            },
          ];

    const panels: Array<{
      id: string;
      kodeKota: string;
      regionName: string;
      metric: 'MOM' | 'YTD' | 'YOY';
      metricLabel: string;
      data: ReturnType<typeof buildTimeSeriesForRegion>;
      hasProv: boolean;
      hasNas: boolean;
    }> = [];

    regions.forEach((reg) => {
      const isProv = reg.kodeKota === KALBAR_PROVINCE_CODE;
      trenIndicators.forEach((ind) => {
        const data = buildTimeSeriesForRegion(reg.kodeKota, ind);
        panels.push({
          id: `${reg.kodeKota}-${ind}`,
          kodeKota: reg.kodeKota,
          regionName: reg.namaKota,
          metric: ind,
          metricLabel: ind === 'MOM' ? 'MtM' : ind === 'YTD' ? 'YtD' : 'YoY',
          data,
          hasProv: !isProv && data.some((d) => d.provVal !== null),
          hasNas: data.some((d) => d.nasVal !== null),
        });
      });
    });

    return panels;
  }, [
    trenScope,
    orderedKalbarRegions,
    kalbarRegions,
    selectedKalbarRegion,
    activeRegionName,
    trenIndicators,
    buildTimeSeriesForRegion,
  ]);

  const lineSeries = trenPanels[0]?.data ?? [];
  const hasProvComparison = trenPanels.some((p) => p.hasProv);
  const hasNasComparison = trenPanels.some((p) => p.hasNas);

  // 2. Bar Chart Data: Andil per Kelompok Pengeluaran
  const kelompokChart = useMemo(() => {
    const data = getBrsKelompokBreakdown(records, filter.tahun, filter.bulan, selectedKalbarRegion);
    return data.rows.map((r) => {
      const andil = filter.indicator === 'MOM' ? r.andilNetoMom : r.andilNetoYoy;
      const inflasi = filter.indicator === 'MOM' ? r.infMom : r.infYoy;
      return {
        kode: r.kelompokKode,
        nama: r.kelompokNama,
        label: `${r.kelompokKode}. ${r.kelompokNama.split(',')[0].slice(0, 24)}`,
        andil: Number(andil.toFixed(4)),
        inflasi: Number(inflasi.toFixed(2)),
      };
    });
  }, [records, filter.tahun, filter.bulan, filter.indicator, selectedKalbarRegion]);

  // 3. Top N Pendorong Inflasi / Deflasi
  const top10Chart = useMemo(() => {
    const summary = getBrsSummary(
      records,
      filter.tahun,
      filter.bulan,
      selectedKalbarRegion,
      filter.indicator
    );

    const topInf = summary.inflationDrivers.slice(0, top10Limit).map((r) => ({
      kode: r.kodeKomoditas,
      nama: r.namaKomoditas,
      shortName:
        r.namaKomoditas.length > 26 ? `${r.namaKomoditas.slice(0, 25)}…` : r.namaKomoditas,
      andil: Number(getAndilByIndicator(r, filter.indicator).toFixed(4)),
      inflasi: Number((filter.indicator === 'MOM' ? r.infMom : r.infYoy).toFixed(2)),
      arah: 'INFLASI' as const,
    }));

    const topDef = summary.deflationDrivers.slice(0, top10Limit).map((r) => ({
      kode: r.kodeKomoditas,
      nama: r.namaKomoditas,
      shortName:
        r.namaKomoditas.length > 26 ? `${r.namaKomoditas.slice(0, 25)}…` : r.namaKomoditas,
      andil: Number(getAndilByIndicator(r, filter.indicator).toFixed(4)),
      inflasi: Number((filter.indicator === 'MOM' ? r.infMom : r.infYoy).toFixed(2)),
      arah: 'DEFLASI' as const,
    }));

    if (top10Mode === 'INFLASI') return topInf;
    if (top10Mode === 'DEFLASI') return topDef;

    const half = Math.max(3, Math.ceil(top10Limit / 2));
    const combined = [...topInf.slice(0, half), ...topDef.slice(0, half)].sort(
      (a, b) => b.andil - a.andil
    );
    return combined;
  }, [records, filter.tahun, filter.bulan, filter.indicator, selectedKalbarRegion, top10Mode, top10Limit]);

  // 4. Cross-Kalbar Comparison Bar Chart
  const kalbarComparisonChart = useMemo(() => {
    const order = [KALBAR_PROVINCE_CODE, '6106', '6107', '6111', '6171', '6172'];
    const umumRows = records.filter(
      (r) => r.tahun === filter.tahun && r.bulan === filter.bulan && r.flag === 0
    );
    const byCode = new Map(umumRows.map((r) => [r.kodeKota, r]));
    return order
      .map((code) => byCode.get(code))
      .filter((r): r is RilisInflasiRecord => Boolean(r))
      .map((r) => ({
        kode: r.kodeKota,
        nama: r.namaKota
          .replace(/^KAB\s+/i, 'Kab. ')
          .replace(/^KOTA\s+/i, 'Kota ')
          .replace(/^PROV\s+/i, 'Prov. '),
        infMom: Number(r.infMom.toFixed(2)),
        infYtd: Number(r.infYtd.toFixed(2)),
        infYoy: Number(r.infYoy.toFixed(2)),
        ihk: Number(r.ihk.toFixed(2)),
      }));
  }, [records, filter.tahun, filter.bulan]);

  return (
    <div className="space-y-4">
      {/* Chart Sub-Selector Bar (One Visualization Active at a Time) */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div
          className="inline-flex flex-wrap items-center gap-1 rounded-full bg-slate-200/70 p-1"
          role="tablist"
          aria-label="Pilihan Grafik Paparan"
        >
          {(
            [
              { id: 'TREN_TAHUNAN', label: 'Tren Tahunan (YtD & Multi-Chart)' },
              { id: 'TREN', label: 'Tren Kalbar vs Nasional' },
              { id: 'KOMODITAS_ANDIL', label: 'Series Andil Komoditas (MtM & YoY)' },
              { id: 'KELOMPOK', label: 'Andil per Kelompok' },
              { id: 'TOP10', label: 'Komoditas Pendorong & Penahan' },
              { id: 'WILAYAH', label: 'Perbandingan Kab/Kota Kalbar' },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={activeChart === t.id}
              onClick={() => setActiveChart(t.id)}
              className={`rounded-full px-3.5 py-1 text-xs font-bold transition-colors whitespace-nowrap ${
                activeChart === t.id
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
        <span className="text-[11px] font-medium text-slate-500">
          {activeRegionName} · Periode {periodLabel}
        </span>
      </div>

      {/* Chart 0: Tren Tahunan (Per Tahun Jan-Des, Style Slide YtD + Multi-Chart) */}
      {activeChart === 'TREN_TAHUNAN' && (
        <PaparanMultiYearTrendChart
          records={records}
          filter={filter}
          activeRegion={selectedKalbarRegion}
          activeRegionName={activeRegionName}
        />
      )}

      {/* Chart: Series Andil Komoditas (MtM & YoY) */}
      {activeChart === 'KOMODITAS_ANDIL' && (
        <PaparanCommodityAndilChart
          records={records}
          filter={filter}
          activeRegion={selectedKalbarRegion}
          activeRegionName={activeRegionName}
          startSerial={startSerial}
          endSerial={endSerial}
          availablePeriods={availablePeriods}
          onCustomRangeChange={onCustomRangeChange}
        />
      )}

      {/* Chart 1: Tren Kalbar vs Nasional (Single & Multi-Chart) */}
      {activeChart === 'TREN' && (
        <section className="rounded-xl border border-slate-200 bg-white shadow-xs overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-3.5">
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                Tren Inflasi{' '}
                {lineMetric === 'MOM'
                  ? 'MtM'
                  : lineMetric === 'YTD'
                  ? 'YtD'
                  : lineMetric === 'YOY'
                  ? 'YoY'
                  : 'MtM & YoY'}{' '}
                —{' '}
                {trenScope === 'ALL_KALBAR'
                  ? 'Prov. Kalbar & Seluruh Kab/Kota'
                  : activeRegionName}
                {trenScope === 'ACTIVE' && hasProvComparison ? ' vs Prov. Kalbar' : ''}
                {hasNasComparison ? ' vs Nasional' : ''}
              </h3>
              <p className="text-xs text-slate-500">
                {rangeLabel ? `${rangeLabel} · ` : ''}
                {lineSeries.length} titik bulan tersedia
                {!hasNasComparison && ' · Unggah rilis pusat untuk menampilkan kurva Nasional'}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <select
                aria-label="Cakupan Wilayah Tren"
                value={trenScope}
                onChange={(e) => setTrenScope(e.target.value as TrenScopeOption)}
                className="h-8 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-900 focus:border-slate-900 focus:outline-none"
              >
                <option value="ACTIVE">Wilayah Aktif</option>
                <option value="ALL_KALBAR">Semua Kab/Kota &amp; Prov</option>
              </select>
              <select
                aria-label="Indikator Tren"
                value={lineMetric}
                onChange={(e) => setLineMetric(e.target.value as TrenMetricOption)}
                className="h-8 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-900 focus:border-slate-900 focus:outline-none"
              >
                <option value="MOM">MtM</option>
                <option value="YTD">YtD</option>
                <option value="YOY">YoY</option>
                <option value="MOM_YOY">MtM &amp; YoY</option>
              </select>
              <button
                type="button"
                onClick={() =>
                  exportTableToXlsx({
                    fileName: `Tren_Inflasi_${lineMetric}_${trenScope === 'ALL_KALBAR' ? 'All_Kalbar' : selectedKalbarRegion}.xlsx`,
                    sheetName: 'Tren_Inflasi',
                    title: `TREN INFLASI ${lineMetric} — ${trenScope === 'ALL_KALBAR' ? 'PROV. KALBAR & KAB/KOTA' : activeRegionName}`,
                    subtitle: rangeLabel,
                    headers: [
                      'Periode',
                      ...trenPanels.flatMap((p) => [
                        `${p.regionName} (${p.metricLabel} %)`,
                        ...(p.hasNas && p === trenPanels[0] ? [`Nasional (${p.metricLabel} %)`] : []),
                      ]),
                    ],
                    rows: lineSeries.map((d, rowIdx) => [
                      d.label,
                      ...trenPanels.flatMap((p) => {
                        const pt = p.data[rowIdx];
                        return [
                          pt?.regionVal ?? null,
                          ...(p.hasNas && p === trenPanels[0] ? [pt?.nasVal ?? null] : []),
                        ];
                      }),
                    ]),
                  })
                }
                disabled={lineSeries.length === 0}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
              >
                <Download className="h-3.5 w-3.5" />
                <span>Export Excel (.xlsx)</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  downloadChartContainerAsPng({
                    containerElement: lineContainerRef.current,
                    fileName: `Tren_Inflasi_${lineMetric}_${trenScope === 'ALL_KALBAR' ? 'All_Kalbar' : selectedKalbarRegion}.png`,
                    title: `Tren Inflasi ${lineMetric === 'MOM_YOY' ? 'MtM & YoY' : lineMetric} — ${trenScope === 'ALL_KALBAR' ? 'Prov. Kalbar & Kab/Kota' : activeRegionName}`,
                    subtitle: `${rangeLabel ?? ''} · ${lineSeries.length} periode`.trim(),
                    appearance: exportAppearance,
                  })
                }
                disabled={lineSeries.length === 0}
                className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-bold text-white hover:bg-slate-800 disabled:opacity-50"
              >
                <ImageDown className="h-3.5 w-3.5" />
                <span>Download PNG</span>
              </button>
            </div>
          </div>

          <div className="p-5">
            {lineSeries.length === 0 ? (
              <div className="py-14 text-center text-xs text-slate-500">
                Belum ada data deret waktu untuk wilayah dan rentang periode ini.
              </div>
            ) : (
              <div
                ref={lineContainerRef}
                className={
                  trenPanels.length === 1
                    ? 'w-full'
                    : 'grid grid-cols-1 lg:grid-cols-2 gap-4'
                }
              >
                {trenPanels.map((panel) => {
                  const isMulti = trenPanels.length > 1;
                  const cardTitle = `${panel.regionName} (${panel.metricLabel})`;
                  return (
                    <div
                      key={panel.id}
                      data-chart-card="true"
                      data-chart-title={isMulti ? cardTitle : ''}
                      className={
                        isMulti
                          ? 'rounded-xl border border-slate-200 bg-slate-50/40 p-3'
                          : 'w-full'
                      }
                    >
                      {isMulti && (
                        <div className="mb-2 flex items-center justify-between px-1">
                          <span className="text-xs font-bold text-slate-900">{cardTitle}</span>
                          <span className="text-[11px] font-medium text-slate-500">
                            {panel.metricLabel} (%)
                          </span>
                        </div>
                      )}
                      <div className={isMulti ? 'w-full h-[270px]' : 'w-full h-[380px]'}>
                        <ResponsiveContainer width="100%" height="100%">
                          <LineChart
                            data={panel.data}
                            margin={{ top: 14, right: 20, left: 2, bottom: 14 }}
                          >
                            <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                            <XAxis
                              dataKey="label"
                              tick={{
                                fontSize: isMulti ? Math.max(9, config.smallSizePx - 1) : config.smallSizePx,
                                fill: '#475569',
                                fontFamily: uiFontCss,
                              }}
                              tickMargin={8}
                              stroke="#cbd5e1"
                            />
                            <YAxis
                              tick={{
                                fontSize: isMulti ? Math.max(9, config.smallSizePx - 1) : config.smallSizePx,
                                fill: '#475569',
                                fontFamily: numFontCss,
                              }}
                              tickFormatter={(v) => `${formatNumber(Number(v), 1)}%`}
                              stroke="#cbd5e1"
                              width={52}
                            />
                            <ReferenceLine y={0} stroke="#94a3b8" strokeWidth={1.2} />
                            <Tooltip
                              content={({ active, payload, label }) => {
                                if (!active || !payload || payload.length === 0) return null;
                                return (
                                  <div className="rounded-lg border border-slate-200 bg-white px-3 py-2 shadow-sm text-xs space-y-1">
                                    <div className="font-bold text-slate-900">{label}</div>
                                    {payload.map((item) => (
                                      <div
                                        key={String(item.dataKey)}
                                        className="flex items-center justify-between gap-4"
                                      >
                                        <span className="flex items-center gap-1.5 text-slate-600">
                                          <span
                                            className="inline-block h-2 w-2 rounded-full"
                                            style={{ backgroundColor: item.color }}
                                          />
                                          {item.name}
                                        </span>
                                        <span className="font-mono tabular-nums font-bold text-slate-900">
                                          {item.value !== null && item.value !== undefined
                                            ? formatSignedPct(Number(item.value), 2)
                                            : '—'}
                                        </span>
                                      </div>
                                    ))}
                                  </div>
                                );
                              }}
                            />
                            <Legend
                              verticalAlign="top"
                              height={28}
                              wrapperStyle={{
                                fontSize: `${isMulti ? config.smallSizePx : config.bodySizePx}px`,
                                fontWeight: 600,
                                fontFamily: uiFontCss,
                              }}
                            />
                            <Line
                              type="monotone"
                              dataKey="regionVal"
                              name={`${panel.regionName} (${panel.metricLabel})`}
                              stroke="#0369a1"
                              strokeWidth={isMulti ? 2.3 : 2.8}
                              dot={{
                                r: isMulti ? 2.5 : 3.5,
                                fill: '#0369a1',
                                strokeWidth: 1.5,
                                stroke: '#ffffff',
                              }}
                              activeDot={{ r: 5 }}
                              connectNulls
                              isAnimationActive={false}
                            />
                            {panel.hasProv && (
                              <Line
                                type="monotone"
                                dataKey="provVal"
                                name={`Prov. Kalimantan Barat (${panel.metricLabel})`}
                                stroke="#64748b"
                                strokeWidth={2}
                                strokeDasharray="5 4"
                                dot={{ r: 2, fill: '#64748b' }}
                                connectNulls
                                isAnimationActive={false}
                              />
                            )}
                            {panel.hasNas && (
                              <Line
                                type="monotone"
                                dataKey="nasVal"
                                name={`Nasional (${panel.metricLabel})`}
                                stroke="#d97706"
                                strokeWidth={2.1}
                                dot={{
                                  r: isMulti ? 2 : 3,
                                  fill: '#d97706',
                                  strokeWidth: 1,
                                  stroke: '#ffffff',
                                }}
                                connectNulls
                                isAnimationActive={false}
                              />
                            )}
                          </LineChart>
                        </ResponsiveContainer>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </section>
      )}

      {/* Chart 2: Andil per Kelompok Pengeluaran */}
      {activeChart === 'KELOMPOK' && (
        <section className="rounded-xl border border-slate-200 bg-white shadow-xs overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-3.5">
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                Andil per Kelompok Pengeluaran ({indicatorLabel}) — {activeRegionName}
              </h3>
              <p className="text-xs text-slate-500">
                Periode {periodLabel} · 11 kelompok pengeluaran SBH
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() =>
                  exportTableToXlsx({
                    fileName: `Andil_Kelompok_${indicatorLabel}_${selectedKalbarRegion}_${filter.tahun}_${filter.bulan}.xlsx`,
                    sheetName: 'Andil_Kelompok',
                    title: `ANDIL PER KELOMPOK PENGELUARAN (${indicatorLabel}) — ${activeRegionName}`,
                    subtitle: `Periode: ${periodLabel}`,
                    headers: [
                      'Kode',
                      'Kelompok Pengeluaran',
                      `Inflasi ${indicatorLabel} (%)`,
                      `Andil ${indicatorLabel}`,
                    ],
                    rows: kelompokChart.map((d) => [d.kode, d.nama, d.inflasi, d.andil]),
                  })
                }
                disabled={kelompokChart.length === 0}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
              >
                <Download className="h-3.5 w-3.5" />
                <span>Export Excel (.xlsx)</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  downloadChartContainerAsPng({
                    containerElement: kelContainerRef.current,
                    fileName: `Andil_Kelompok_${indicatorLabel}_${selectedKalbarRegion}_${filter.tahun}_${filter.bulan}.png`,
                    title: `Andil ${indicatorLabel} per Kelompok Pengeluaran`,
                    subtitle: `${activeRegionName} · Periode ${periodLabel}`,
                    appearance: exportAppearance,
                  })
                }
                disabled={kelompokChart.length === 0}
                className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-bold text-white hover:bg-slate-800 disabled:opacity-50"
              >
                <ImageDown className="h-3.5 w-3.5" />
                <span>Download PNG</span>
              </button>
            </div>
          </div>

          <div className="p-5">
            {kelompokChart.length === 0 ? (
              <div className="py-14 text-center text-xs text-slate-500">
                Data kelompok pengeluaran belum tersedia pada periode ini.
              </div>
            ) : (
              <div ref={kelContainerRef} className="w-full h-[420px]">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={kelompokChart}
                    layout="vertical"
                    margin={{ top: 8, right: 36, left: 16, bottom: 12 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" horizontal={false} />
                    <XAxis
                      type="number"
                      tick={{ fontSize: config.smallSizePx, fill: '#475569', fontFamily: numFontCss }}
                      tickFormatter={(v) => formatNumber(Number(v), 2)}
                      stroke="#cbd5e1"
                    />
                    <YAxis
                      type="category"
                      dataKey="label"
                      width={220}
                      tick={{
                        fontSize: config.smallSizePx,
                        fill: '#1e293b',
                        fontWeight: 600,
                        fontFamily: uiFontCss,
                      }}
                      stroke="#cbd5e1"
                    />
                    <ReferenceLine x={0} stroke="#64748b" strokeWidth={1.2} />
                    <Tooltip
                      content={({ active, payload }) => {
                        if (!active || !payload || payload.length === 0) return null;
                        const row = payload[0].payload as (typeof kelompokChart)[number];
                        return (
                          <div className="rounded-lg border border-slate-200 bg-white px-3 py-2 shadow-sm text-xs space-y-1">
                            <div className="font-bold text-slate-900">
                              {row.kode}. {row.nama}
                            </div>
                            <div className="flex items-center justify-between gap-4">
                              <span className="text-slate-600">Andil {indicatorLabel}:</span>
                              <span
                                className={`font-mono tabular-nums font-bold ${
                                  row.andil > 0
                                    ? 'text-rose-600'
                                    : row.andil < 0
                                    ? 'text-emerald-600'
                                    : 'text-slate-700'
                                }`}
                              >
                                {formatAndil(row.andil, 2)}
                              </span>
                            </div>
                            <div className="flex items-center justify-between gap-4">
                              <span className="text-slate-600">Inflasi {indicatorLabel}:</span>
                              <span className="font-mono tabular-nums font-semibold text-slate-800">
                                {formatSignedPct(row.inflasi, 2)}
                              </span>
                            </div>
                          </div>
                        );
                      }}
                    />
                    <Bar
                      dataKey="andil"
                      name={`Andil ${indicatorLabel}`}
                      radius={[3, 3, 3, 3]}
                      barSize={20}
                      isAnimationActive={false}
                    >
                      {kelompokChart.map((entry) => (
                        <Cell
                          key={entry.kode}
                          fill={entry.andil >= 0 ? '#e11d48' : '#059669'}
                        />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>
        </section>
      )}

      {/* Chart 3: Top N Pendorong Inflasi / Deflasi */}
      {activeChart === 'TOP10' && (
        <section className="rounded-xl border border-slate-200 bg-white shadow-xs overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-3.5">
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                Top {top10Limit} Komoditas Pendorong &amp; Penahan Inflasi ({indicatorLabel}) — {activeRegionName}
              </h3>
              <p className="text-xs text-slate-500">
                Periode {periodLabel} · Besaran andil komoditas terhadap inflasi umum
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <select
                aria-label="Kategori Komoditas Pendorong"
                value={top10Mode}
                onChange={(e) => setTop10Mode(e.target.value as Top10Mode)}
                className="h-8 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-900 focus:border-slate-900 focus:outline-none"
              >
                <option value="GABUNGAN">Gabungan</option>
                <option value="INFLASI">Inflasi (+)</option>
                <option value="DEFLASI">Deflasi (-)</option>
              </select>
              <select
                aria-label="Jumlah Komoditas Grafik"
                value={top10Limit}
                onChange={(e) => setTop10Limit(Number(e.target.value))}
                className="h-8 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-900 focus:border-slate-900 focus:outline-none"
              >
                <option value={5}>Top 5</option>
                <option value={10}>Top 10</option>
                <option value={15}>Top 15</option>
                <option value={20}>Top 20</option>
              </select>
              <button
                type="button"
                onClick={() =>
                  exportTableToXlsx({
                    fileName: `Top${top10Limit}_Pendorong_${top10Mode}_${indicatorLabel}_${selectedKalbarRegion}_${filter.tahun}_${filter.bulan}.xlsx`,
                    sheetName: `Top${top10Limit}_Pendorong`,
                    title: `TOP ${top10Limit} KOMODITAS PENDORONG (${top10Mode} · ${indicatorLabel}) — ${activeRegionName}`,
                    subtitle: `Periode: ${periodLabel}`,
                    headers: [
                      'No',
                      'Kode',
                      'Komoditas',
                      'Arah',
                      `Inflasi ${indicatorLabel} (%)`,
                      `Andil ${indicatorLabel}`,
                    ],
                    rows: top10Chart.map((d, i) => [
                      i + 1,
                      d.kode,
                      d.nama,
                      d.arah,
                      d.inflasi,
                      d.andil,
                    ]),
                  })
                }
                disabled={top10Chart.length === 0}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
              >
                <Download className="h-3.5 w-3.5" />
                <span>Export Excel (.xlsx)</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  downloadChartContainerAsPng({
                    containerElement: top10ContainerRef.current,
                    fileName: `Top${top10Limit}_Pendorong_${top10Mode}_${indicatorLabel}_${selectedKalbarRegion}_${filter.tahun}_${filter.bulan}.png`,
                    title: `Top ${top10Limit} Pendorong Inflasi / Deflasi (${indicatorLabel})`,
                    subtitle: `${activeRegionName} · Periode ${periodLabel}`,
                    appearance: exportAppearance,
                  })
                }
                disabled={top10Chart.length === 0}
                className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-bold text-white hover:bg-slate-800 disabled:opacity-50"
              >
                <ImageDown className="h-3.5 w-3.5" />
                <span>Download PNG</span>
              </button>
            </div>
          </div>

          <div className="p-5">
            {top10Chart.length === 0 ? (
              <div className="py-14 text-center text-xs text-slate-500">
                Belum ada data komoditas pendorong pada periode ini.
              </div>
            ) : (
              <div
                ref={top10ContainerRef}
                className={`w-full ${top10Chart.length > 12 ? 'h-[560px]' : 'h-[450px]'}`}
              >
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={top10Chart}
                    layout="vertical"
                    margin={{ top: 8, right: 36, left: 16, bottom: 12 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" horizontal={false} />
                    <XAxis
                      type="number"
                      tick={{ fontSize: config.smallSizePx, fill: '#475569', fontFamily: numFontCss }}
                      tickFormatter={(v) => formatNumber(Number(v), 2)}
                      stroke="#cbd5e1"
                    />
                    <YAxis
                      type="category"
                      dataKey="nama"
                      width={215}
                      interval={0}
                      tick={(tickProps: {
                        x?: string | number;
                        y?: string | number;
                        payload?: { value?: string | number };
                      }) => {
                        const tx = Number(tickProps.x ?? 0);
                        const ty = Number(tickProps.y ?? 0);
                        const text = String(tickProps.payload?.value ?? '');
                        const words = text.split(/\s+/);
                        const lines: string[] = [];
                        let cur = '';
                        for (const w of words) {
                          if (!cur) cur = w;
                          else if (`${cur} ${w}`.length <= 26) cur = `${cur} ${w}`;
                          else {
                            lines.push(cur);
                            cur = w;
                          }
                        }
                        if (cur) lines.push(cur);
                        const shown =
                          lines.length <= 2 ? lines : [lines[0], lines.slice(1).join(' ')];
                        const fs = config.smallSizePx;
                        return (
                          <g transform={`translate(${tx},${ty})`}>
                            <text
                              x={-6}
                              y={shown.length > 1 ? -Math.round(fs * 0.45) : 3}
                              textAnchor="end"
                              fill="#1e293b"
                              fontSize={fs}
                              fontWeight={600}
                              fontFamily={uiFontCss}
                            >
                              {shown.map((ln, lIdx) => (
                                <tspan key={lIdx} x={-6} dy={lIdx === 0 ? 0 : Math.round(fs * 1.15)}>
                                  {ln}
                                </tspan>
                              ))}
                            </text>
                          </g>
                        );
                      }}
                      stroke="#cbd5e1"
                    />
                    <ReferenceLine x={0} stroke="#64748b" strokeWidth={1.2} />
                    <Tooltip
                      content={({ active, payload }) => {
                        if (!active || !payload || payload.length === 0) return null;
                        const row = payload[0].payload as (typeof top10Chart)[number];
                        return (
                          <div className="rounded-lg border border-slate-200 bg-white px-3 py-2 shadow-sm text-xs space-y-1">
                            <div className="font-bold text-slate-900">{row.nama}</div>
                            <div className="flex items-center justify-between gap-4">
                              <span className="text-slate-600">Andil {indicatorLabel}:</span>
                              <span
                                className={`font-mono tabular-nums font-bold ${
                                  row.andil > 0 ? 'text-rose-600' : 'text-emerald-600'
                                }`}
                              >
                                {formatAndil(row.andil, 2)}
                              </span>
                            </div>
                            <div className="flex items-center justify-between gap-4">
                              <span className="text-slate-600">Inflasi {indicatorLabel}:</span>
                              <span className="font-mono tabular-nums font-semibold text-slate-800">
                                {formatSignedPct(row.inflasi, 2)}
                              </span>
                            </div>
                          </div>
                        );
                      }}
                    />
                    <Bar
                      dataKey="andil"
                      name={`Andil ${indicatorLabel}`}
                      radius={[3, 3, 3, 3]}
                      barSize={19}
                      isAnimationActive={false}
                    >
                      {top10Chart.map((entry) => (
                        <Cell
                          key={entry.kode}
                          fill={entry.andil >= 0 ? '#e11d48' : '#059669'}
                        />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>
        </section>
      )}

      {/* Chart 4: Perbandingan Antar-Kab/Kota se-Kalbar */}
      {activeChart === 'WILAYAH' && (
        <section className="rounded-xl border border-slate-200 bg-white shadow-xs overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-3.5">
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                Perbandingan Inflasi MtM, YtD, &amp; YoY Antar-Kab/Kota se-Kalimantan Barat
              </h3>
              <p className="text-xs text-slate-500">Periode {periodLabel}</p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() =>
                  exportTableToXlsx({
                    fileName: `Perbandingan_Kalbar_${filter.tahun}_${filter.bulan}.xlsx`,
                    sheetName: 'Perbandingan_Kalbar',
                    title: 'PERBANDINGAN INFLASI UMUM ANTAR-KAB/KOTA SE-KALIMANTAN BARAT',
                    subtitle: `Periode: ${periodLabel}`,
                    headers: ['Kode', 'Wilayah', 'IHK', 'Inflasi MtM (%)', 'Inflasi YtD (%)', 'Inflasi YoY (%)'],
                    rows: kalbarComparisonChart.map((d) => [
                      d.kode,
                      d.nama,
                      d.ihk,
                      d.infMom,
                      d.infYtd,
                      d.infYoy,
                    ]),
                  })
                }
                disabled={kalbarComparisonChart.length === 0}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
              >
                <Download className="h-3.5 w-3.5" />
                <span>Export Excel (.xlsx)</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  downloadChartContainerAsPng({
                    containerElement: regContainerRef.current,
                    fileName: `Perbandingan_Kalbar_${filter.tahun}_${filter.bulan}.png`,
                    title: 'Perbandingan Inflasi Antar-Kab/Kota se-Kalimantan Barat',
                    subtitle: `MtM, YtD, dan YoY (%) · Periode ${periodLabel}`,
                    appearance: exportAppearance,
                  })
                }
                disabled={kalbarComparisonChart.length === 0}
                className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-bold text-white hover:bg-slate-800 disabled:opacity-50"
              >
                <ImageDown className="h-3.5 w-3.5" />
                <span>Download PNG</span>
              </button>
            </div>
          </div>

          <div className="p-5">
            {kalbarComparisonChart.length === 0 ? (
              <div className="py-14 text-center text-xs text-slate-500">
                Data wilayah Kalimantan Barat belum tersedia pada periode ini.
              </div>
            ) : (
              <div ref={regContainerRef} className="w-full h-[380px]">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={kalbarComparisonChart}
                    margin={{ top: 14, right: 24, left: 4, bottom: 16 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                    <XAxis
                      dataKey="nama"
                      tick={{
                        fontSize: config.smallSizePx,
                        fill: '#1e293b',
                        fontWeight: 600,
                        fontFamily: uiFontCss,
                      }}
                      stroke="#cbd5e1"
                    />
                    <YAxis
                      tick={{ fontSize: config.smallSizePx, fill: '#475569', fontFamily: numFontCss }}
                      tickFormatter={(v) => `${formatNumber(Number(v), 1)}%`}
                      stroke="#cbd5e1"
                      width={56}
                    />
                    <ReferenceLine y={0} stroke="#64748b" strokeWidth={1.2} />
                    <Tooltip
                      content={({ active, payload, label }) => {
                        if (!active || !payload || payload.length === 0) return null;
                        return (
                          <div className="rounded-lg border border-slate-200 bg-white px-3 py-2 shadow-sm text-xs space-y-1">
                            <div className="font-bold text-slate-900">{label}</div>
                            {payload.map((item) => (
                              <div
                                key={String(item.dataKey)}
                                className="flex items-center justify-between gap-4"
                              >
                                <span className="flex items-center gap-1.5 text-slate-600">
                                  <span
                                    className="inline-block h-2 w-2 rounded-full"
                                    style={{ backgroundColor: item.color }}
                                  />
                                  {item.name}
                                </span>
                                <span className="font-mono tabular-nums font-bold text-slate-900">
                                  {formatSignedPct(Number(item.value), 2)}
                                </span>
                              </div>
                            ))}
                          </div>
                        );
                      }}
                    />
                    <Legend
                      verticalAlign="top"
                      height={32}
                      wrapperStyle={{
                        fontSize: `${config.bodySizePx}px`,
                        fontWeight: 600,
                        fontFamily: uiFontCss,
                      }}
                    />
                    <Bar
                      dataKey="infMom"
                      name="MtM (%)"
                      fill="#0369a1"
                      radius={[3, 3, 0, 0]}
                      barSize={22}
                      isAnimationActive={false}
                    />
                    <Bar
                      dataKey="infYtd"
                      name="YtD (%)"
                      fill="#d97706"
                      radius={[3, 3, 0, 0]}
                      barSize={22}
                      isAnimationActive={false}
                    />
                    <Bar
                      dataKey="infYoy"
                      name="YoY (%)"
                      fill="#0f172a"
                      radius={[3, 3, 0, 0]}
                      barSize={22}
                      isAnimationActive={false}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>
        </section>
      )}
    </div>
  );
};
