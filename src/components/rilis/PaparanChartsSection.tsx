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
  getAvailablePeriods,
  getBrsKelompokBreakdown,
  getBrsSummary,
  getKalbarRegionsInDatabase,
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

interface PaparanChartsSectionProps {
  records: RilisInflasiRecord[];
  filter: GlobalRilisFilter;
  selectedKalbarRegion: string;
  startSerial?: number;
  endSerial?: number;
  rangeLabel?: string;
  rangeMode?: 'ALL' | 'LAST_12' | 'ACTIVE_YEAR' | 'CUSTOM';
  onApplyPresetRange?: (mode: 'ALL' | 'LAST_12' | 'ACTIVE_YEAR') => void;
  onChangeCustomStart?: (periodKey: string) => void;
  onChangeCustomEnd?: (periodKey: string) => void;
}

type ActiveChartTab = 'TREN' | 'KOMODITAS_ANDIL' | 'KELOMPOK' | 'TOP10' | 'WILAYAH';
type Top10Mode = 'GABUNGAN' | 'INFLASI' | 'DEFLASI';

export const PaparanChartsSection: React.FC<PaparanChartsSectionProps> = ({
  records,
  filter,
  selectedKalbarRegion,
  startSerial,
  endSerial,
  rangeLabel,
  rangeMode = 'ALL',
  onApplyPresetRange,
  onChangeCustomStart,
  onChangeCustomEnd,
}) => {
  const [activeChart, setActiveChart] = useState<ActiveChartTab>('TREN');
  const [lineMetric, setLineMetric] = useState<'YOY' | 'MOM'>(
    filter.indicator === 'MOM' ? 'MOM' : 'YOY'
  );
  const [top10Mode, setTop10Mode] = useState<Top10Mode>('GABUNGAN');

  const lineContainerRef = useRef<HTMLDivElement | null>(null);
  const kelContainerRef = useRef<HTMLDivElement | null>(null);
  const top10ContainerRef = useRef<HTMLDivElement | null>(null);
  const regContainerRef = useRef<HTMLDivElement | null>(null);

  const periodLabel = formatFullBulanTahun(filter.tahun, filter.bulan);
  const indicatorLabel = filter.indicator === 'MOM' ? 'MtM' : 'YoY';
  const kalbarRegions = useMemo(() => getKalbarRegionsInDatabase(records), [records]);
  const availablePeriods = useMemo(() => getAvailablePeriods(records), [records]);

  const fallbackEndSerial = availablePeriods[0]
    ? availablePeriods[0].tahun * 12 + (availablePeriods[0].bulan - 1)
    : filter.tahun * 12 + (filter.bulan - 1);
  const fallbackStartSerial = availablePeriods[availablePeriods.length - 1]
    ? availablePeriods[availablePeriods.length - 1].tahun * 12 +
      (availablePeriods[availablePeriods.length - 1].bulan - 1)
    : 2024 * 12;

  const effectiveStartSerial = startSerial ?? fallbackStartSerial;
  const effectiveEndSerial = endSerial ?? fallbackEndSerial;

  const activeRegionName =
    kalbarRegions.find((r) => r.kodeKota === selectedKalbarRegion)?.namaKota ??
    'PROV KALIMANTAN BARAT';

  const isViewingProvince = selectedKalbarRegion === KALBAR_PROVINCE_CODE;

  // 1. Line Chart Data: Active Region vs Prov. Kalbar (if Kab/Kota) vs Nasional ('00')
  const lineSeries = useMemo(() => {
    const regionMap = new Map<string, RilisInflasiRecord>();
    const provMap = new Map<string, RilisInflasiRecord>();
    const nasMap = new Map<string, RilisInflasiRecord>();
    const periodKeys = new Set<string>();

    for (const r of records) {
      if (r.flag !== 0) continue;
      const key = `${r.tahun}-${String(r.bulan).padStart(2, '0')}`;
      if (r.kodeKota === selectedKalbarRegion) {
        regionMap.set(key, r);
        periodKeys.add(key);
      } else if (!isViewingProvince && r.kodeKota === KALBAR_PROVINCE_CODE) {
        provMap.set(key, r);
        periodKeys.add(key);
      } else if (r.kodeKota === '00' || r.regionLevel === 'NASIONAL') {
        nasMap.set(key, r);
        periodKeys.add(key);
      }
    }

    const sortedKeys = Array.from(periodKeys)
      .sort()
      .filter((k) => {
        if (startSerial === undefined || endSerial === undefined) return true;
        const [y, m] = k.split('-').map(Number);
        const s = y * 12 + (m - 1);
        const minS = Math.min(startSerial, endSerial);
        const maxS = Math.max(startSerial, endSerial);
        return s >= minS && s <= maxS;
      });

    return sortedKeys.map((k) => {
      const [y, m] = k.split('-').map(Number);
      const reg = regionMap.get(k);
      const prov = provMap.get(k);
      const nas = nasMap.get(k);
      return {
        key: k,
        label: formatShortBulanTahun(y, m),
        regionVal: reg
          ? Number((lineMetric === 'MOM' ? reg.infMom : reg.infYoy).toFixed(2))
          : null,
        provVal: prov
          ? Number((lineMetric === 'MOM' ? prov.infMom : prov.infYoy).toFixed(2))
          : null,
        nasVal: nas
          ? Number((lineMetric === 'MOM' ? nas.infMom : nas.infYoy).toFixed(2))
          : null,
      };
    });
  }, [records, selectedKalbarRegion, isViewingProvince, lineMetric, startSerial, endSerial]);

  const hasProvComparison = !isViewingProvince && lineSeries.some((d) => d.provVal !== null);
  const hasNasComparison = lineSeries.some((d) => d.nasVal !== null);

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

  // 3. Top 10 Pendorong Inflasi / Deflasi
  const top10Chart = useMemo(() => {
    const summary = getBrsSummary(
      records,
      filter.tahun,
      filter.bulan,
      selectedKalbarRegion,
      filter.indicator
    );

    const topInf = summary.inflationDrivers.slice(0, 10).map((r) => ({
      kode: r.kodeKomoditas,
      nama: r.namaKomoditas,
      shortName:
        r.namaKomoditas.length > 26 ? `${r.namaKomoditas.slice(0, 25)}…` : r.namaKomoditas,
      andil: Number(getAndilByIndicator(r, filter.indicator).toFixed(4)),
      inflasi: Number((filter.indicator === 'MOM' ? r.infMom : r.infYoy).toFixed(2)),
      arah: 'INFLASI' as const,
    }));

    const topDef = summary.deflationDrivers.slice(0, 10).map((r) => ({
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

    // Gabungan: Top 5 deflasi + Top 5 inflasi sorted from most positive to most negative
    const combined = [...topInf.slice(0, 6), ...topDef.slice(0, 6)].sort(
      (a, b) => b.andil - a.andil
    );
    return combined;
  }, [records, filter.tahun, filter.bulan, filter.indicator, selectedKalbarRegion, top10Mode]);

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
              { id: 'TREN', label: 'Tren Kalbar vs Nasional' },
              { id: 'KOMODITAS_ANDIL', label: 'Series Andil Komoditas (MtM / YoY)' },
              { id: 'KELOMPOK', label: 'Andil per Kelompok' },
              { id: 'TOP10', label: 'Top 10 Pendorong Inflasi / Deflasi' },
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

      {/* Chart 1: Tren Kalbar vs Nasional */}
      {activeChart === 'TREN' && (
        <section className="rounded-xl border border-slate-200 bg-white shadow-xs overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-3.5">
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                Tren Inflasi {lineMetric === 'MOM' ? 'MtM' : 'YoY'} — {activeRegionName}
                {hasProvComparison ? ' vs Prov. Kalbar' : ''}
                {hasNasComparison ? ' vs Nasional' : ''}
              </h3>
              <p className="text-xs text-slate-500">
                {rangeLabel ? `${rangeLabel} · ` : ''}
                {lineSeries.length} titik bulan tersedia
                {!hasNasComparison && ' · Unggah rilis pusat untuk menampilkan kurva Nasional'}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex rounded-lg bg-slate-100 p-0.5">
                {(['MOM', 'YOY'] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setLineMetric(m)}
                    className={`rounded-md px-2.5 py-1 text-xs font-bold transition-colors ${
                      lineMetric === m
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {m === 'MOM' ? 'MtM' : 'YoY'}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={() =>
                  exportTableToXlsx({
                    fileName: `Tren_Inflasi_${lineMetric}_${selectedKalbarRegion}.xlsx`,
                    sheetName: 'Tren_Inflasi',
                    title: `TREN INFLASI ${lineMetric} — ${activeRegionName}`,
                    subtitle: rangeLabel,
                    headers: [
                      'Periode',
                      `${activeRegionName} (${lineMetric} %)`,
                      ...(hasProvComparison ? [`Prov. Kalimantan Barat (${lineMetric} %)`] : []),
                      ...(hasNasComparison ? [`Nasional (${lineMetric} %)`] : []),
                    ],
                    rows: lineSeries.map((d) => [
                      d.label,
                      d.regionVal,
                      ...(hasProvComparison ? [d.provVal] : []),
                      ...(hasNasComparison ? [d.nasVal] : []),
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
                    fileName: `Tren_Inflasi_${lineMetric}_${selectedKalbarRegion}.png`,
                    title: `Tren Inflasi ${lineMetric === 'MOM' ? 'MtM' : 'YoY'} — ${activeRegionName}`,
                    subtitle: `${rangeLabel ?? ''} · ${lineSeries.length} periode`.trim(),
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
              <div ref={lineContainerRef} className="w-full h-[380px]">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={lineSeries} margin={{ top: 14, right: 24, left: 4, bottom: 16 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                    <XAxis
                      dataKey="label"
                      tick={{ fontSize: 11, fill: '#475569' }}
                      tickMargin={8}
                      stroke="#cbd5e1"
                    />
                    <YAxis
                      tick={{ fontSize: 11, fill: '#475569', fontFamily: 'JetBrains Mono, monospace' }}
                      tickFormatter={(v) => `${formatNumber(Number(v), 1)}%`}
                      stroke="#cbd5e1"
                      width={56}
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
                      height={32}
                      wrapperStyle={{ fontSize: '12px', fontWeight: 600 }}
                    />
                    <Line
                      type="monotone"
                      dataKey="regionVal"
                      name={`${activeRegionName} (${lineMetric === 'MOM' ? 'MtM' : 'YoY'})`}
                      stroke="#0369a1"
                      strokeWidth={2.8}
                      dot={{ r: 3.5, fill: '#0369a1', strokeWidth: 1.5, stroke: '#ffffff' }}
                      activeDot={{ r: 5 }}
                      connectNulls
                      isAnimationActive={false}
                    />
                    {hasProvComparison && (
                      <Line
                        type="monotone"
                        dataKey="provVal"
                        name={`Prov. Kalimantan Barat (${lineMetric === 'MOM' ? 'MtM' : 'YoY'})`}
                        stroke="#64748b"
                        strokeWidth={2.2}
                        strokeDasharray="5 4"
                        dot={{ r: 2.5, fill: '#64748b' }}
                        connectNulls
                        isAnimationActive={false}
                      />
                    )}
                    {hasNasComparison && (
                      <Line
                        type="monotone"
                        dataKey="nasVal"
                        name={`Nasional (${lineMetric === 'MOM' ? 'MtM' : 'YoY'})`}
                        stroke="#d97706"
                        strokeWidth={2.4}
                        dot={{ r: 3, fill: '#d97706', strokeWidth: 1, stroke: '#ffffff' }}
                        connectNulls
                        isAnimationActive={false}
                      />
                    )}
                  </LineChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>
        </section>
      )}

      {/* Chart 1B: Series Andil Komoditas (MtM / YoY) */}
      {activeChart === 'KOMODITAS_ANDIL' && (
        <PaparanCommodityAndilChart
          records={records}
          selectedKalbarRegion={selectedKalbarRegion}
          activeRegionName={activeRegionName}
          startSerial={effectiveStartSerial}
          endSerial={effectiveEndSerial}
          rangeMode={rangeMode}
          activeYear={filter.tahun}
          onApplyPresetRange={onApplyPresetRange ?? (() => {})}
          onChangeCustomStart={onChangeCustomStart ?? (() => {})}
          onChangeCustomEnd={onChangeCustomEnd ?? (() => {})}
        />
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
                      tick={{ fontSize: 11, fill: '#475569', fontFamily: 'JetBrains Mono, monospace' }}
                      tickFormatter={(v) => formatNumber(Number(v), 2)}
                      stroke="#cbd5e1"
                    />
                    <YAxis
                      type="category"
                      dataKey="label"
                      width={220}
                      tick={{ fontSize: 11, fill: '#1e293b', fontWeight: 600 }}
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

      {/* Chart 3: Top 10 Pendorong Inflasi / Deflasi */}
      {activeChart === 'TOP10' && (
        <section className="rounded-xl border border-slate-200 bg-white shadow-xs overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-3.5">
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                Top 10 Komoditas Pendorong Inflasi / Deflasi ({indicatorLabel}) — {activeRegionName}
              </h3>
              <p className="text-xs text-slate-500">
                Periode {periodLabel} · Besaran andil komoditas terhadap inflasi umum
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex rounded-lg bg-slate-100 p-0.5">
                {(
                  [
                    { id: 'GABUNGAN', label: 'Gabungan' },
                    { id: 'INFLASI', label: 'Inflasi (+)' },
                    { id: 'DEFLASI', label: 'Deflasi (-)' },
                  ] as const
                ).map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setTop10Mode(m.id)}
                    className={`rounded-md px-2.5 py-1 text-xs font-bold transition-colors ${
                      top10Mode === m.id
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={() =>
                  exportTableToXlsx({
                    fileName: `Top10_Pendorong_${top10Mode}_${indicatorLabel}_${selectedKalbarRegion}_${filter.tahun}_${filter.bulan}.xlsx`,
                    sheetName: 'Top10_Pendorong',
                    title: `TOP KOMODITAS PENDORONG (${top10Mode} · ${indicatorLabel}) — ${activeRegionName}`,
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
                    fileName: `Top10_Pendorong_${top10Mode}_${indicatorLabel}_${selectedKalbarRegion}_${filter.tahun}_${filter.bulan}.png`,
                    title: `Top 10 Pendorong Inflasi / Deflasi (${indicatorLabel})`,
                    subtitle: `${activeRegionName} · Periode ${periodLabel}`,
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
              <div ref={top10ContainerRef} className="w-full h-[430px]">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={top10Chart}
                    layout="vertical"
                    margin={{ top: 8, right: 36, left: 16, bottom: 12 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" horizontal={false} />
                    <XAxis
                      type="number"
                      tick={{ fontSize: 11, fill: '#475569', fontFamily: 'JetBrains Mono, monospace' }}
                      tickFormatter={(v) => formatNumber(Number(v), 2)}
                      stroke="#cbd5e1"
                    />
                    <YAxis
                      type="category"
                      dataKey="shortName"
                      width={210}
                      tick={{ fontSize: 11, fill: '#1e293b', fontWeight: 600 }}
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
                      tick={{ fontSize: 11, fill: '#1e293b', fontWeight: 600 }}
                      stroke="#cbd5e1"
                    />
                    <YAxis
                      tick={{ fontSize: 11, fill: '#475569', fontFamily: 'JetBrains Mono, monospace' }}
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
                      wrapperStyle={{ fontSize: '12px', fontWeight: 600 }}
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
