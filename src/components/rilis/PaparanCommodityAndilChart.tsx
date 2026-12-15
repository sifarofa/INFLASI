import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, Download, ImageDown, Search, X } from 'lucide-react';
import type { RilisInflasiRecord } from '../../types/rilisInflasi';
import { BULAN_OPTIONS } from '../../data/regions';
import {
  getAvailablePeriods,
  getCommodityCatalog,
  getCustomCommodityTimeSeries,
} from '../../utils/rilisInflasiAnalytics';
import { formatFullBulanTahun, formatShortBulanTahun } from '../../utils/rilisInflasiParser';
import { formatAndil, formatIndex, formatSignedPct } from '../../utils/formatters';
import { downloadSvgChartAsPng, exportTableToXlsx } from '../../utils/rilisExcelAndChartExport';

interface PaparanCommodityAndilChartProps {
  records: RilisInflasiRecord[];
  selectedKalbarRegion: string;
  activeRegionName: string;
  startSerial: number;
  endSerial: number;
  rangeMode: 'ALL' | 'LAST_12' | 'ACTIVE_YEAR' | 'CUSTOM';
  activeYear: number;
  onApplyPresetRange: (mode: 'ALL' | 'LAST_12' | 'ACTIVE_YEAR') => void;
  onChangeCustomStart: (periodKey: string) => void;
  onChangeCustomEnd: (periodKey: string) => void;
}

type SeriesMetricMode = 'MOM' | 'YOY' | 'BOTH';
type BarColorScheme = 'SLIDE' | 'BPS';

const MONTH_SHORT_ID = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'Mei',
  'Jun',
  'Jul',
  'Agt',
  'Sep',
  'Okt',
  'Nov',
  'Des',
];

function formatDotAndil(val: number): string {
  const safe = Math.abs(val) < 0.00005 ? 0 : val;
  return safe.toFixed(4);
}

export const PaparanCommodityAndilChart: React.FC<PaparanCommodityAndilChartProps> = ({
  records,
  selectedKalbarRegion,
  activeRegionName,
  startSerial,
  endSerial,
  rangeMode,
  activeYear,
  onApplyPresetRange,
  onChangeCustomStart,
  onChangeCustomEnd,
}) => {
  const momSvgRef = useRef<SVGSVGElement | null>(null);
  const yoySvgRef = useRef<SVGSVGElement | null>(null);
  const pickerRef = useRef<HTMLDivElement | null>(null);

  const catalog = useMemo(() => {
    const regionScoped = records.filter(
      (r) => r.kodeKota === selectedKalbarRegion && r.flag === 3
    );
    const list = getCommodityCatalog(regionScoped.length > 0 ? regionScoped : records);
    return list;
  }, [records, selectedKalbarRegion]);

  const defaultCommodityCode = useMemo(() => {
    const minyak = catalog.find((c) =>
      c.namaKomoditas.toLowerCase().includes('minyak goreng')
    );
    if (minyak) return minyak.kodeKomoditas;
    const beras = catalog.find((c) => c.namaKomoditas.toLowerCase() === 'beras');
    if (beras) return beras.kodeKomoditas;
    return catalog[0]?.kodeKomoditas ?? '';
  }, [catalog]);

  const [selectedCode, setSelectedCode] = useState<string>(defaultCommodityCode);
  const [metricMode, setMetricMode] = useState<SeriesMetricMode>('MOM');
  const [colorScheme, setColorScheme] = useState<BarColorScheme>('SLIDE');
  const [pickerOpen, setPickerOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [hoveredKey, setHoveredKey] = useState<string | null>(null);

  useEffect(() => {
    if (!selectedCode && defaultCommodityCode) {
      setSelectedCode(defaultCommodityCode);
    } else if (
      selectedCode &&
      catalog.length > 0 &&
      !catalog.some((c) => c.kodeKomoditas === selectedCode)
    ) {
      setSelectedCode(defaultCommodityCode);
    }
  }, [catalog, selectedCode, defaultCommodityCode]);

  useEffect(() => {
    if (!pickerOpen) return;
    const onOutside = (e: MouseEvent) => {
      if (pickerRef.current && !pickerRef.current.contains(e.target as Node)) {
        setPickerOpen(false);
      }
    };
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPickerOpen(false);
    };
    document.addEventListener('mousedown', onOutside);
    document.addEventListener('keydown', onEsc);
    return () => {
      document.removeEventListener('mousedown', onOutside);
      document.removeEventListener('keydown', onEsc);
    };
  }, [pickerOpen]);

  const availablePeriods = useMemo(() => getAvailablePeriods(records), [records]);
  const chronologicalPeriods = useMemo(
    () => [...availablePeriods].reverse(),
    [availablePeriods]
  );

  const minSerial = Math.min(startSerial, endSerial);
  const maxSerial = Math.max(startSerial, endSerial);

  const toPeriodKey = (tahun: number, bulan: number) =>
    `${tahun}-${String(bulan).padStart(2, '0')}`;

  const startKey = toPeriodKey(Math.floor(minSerial / 12), (minSerial % 12) + 1);
  const endKey = toPeriodKey(Math.floor(maxSerial / 12), (maxSerial % 12) + 1);

  const selectedCommodity = useMemo(
    () => catalog.find((c) => c.kodeKomoditas === selectedCode) ?? catalog[0] ?? null,
    [catalog, selectedCode]
  );

  const filteredCatalog = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return catalog;
    return catalog.filter(
      (c) =>
        c.namaKomoditas.toLowerCase().includes(q) ||
        c.kodeKomoditas.toLowerCase().includes(q)
    );
  }, [catalog, searchQuery]);

  const seriesPoints = useMemo(() => {
    if (!selectedCommodity) return [];
    const allRows = getCustomCommodityTimeSeries(records, selectedKalbarRegion, [
      selectedCommodity.kodeKomoditas,
    ]);
    return allRows
      .filter((r) => {
        const s = r.tahun * 12 + (r.bulan - 1);
        return s >= minSerial && s <= maxSerial;
      })
      .map((r) => ({
        ...r,
        key: `${r.tahun}-${String(r.bulan).padStart(2, '0')}`,
        shortMonth: MONTH_SHORT_ID[r.bulan - 1] ?? String(r.bulan),
      }));
  }, [records, selectedKalbarRegion, selectedCommodity, minSerial, maxSerial]);

  const startFullLabel = useMemo(() => {
    const first = seriesPoints[0];
    if (first) return formatFullBulanTahun(first.tahun, first.bulan);
    return formatFullBulanTahun(Math.floor(minSerial / 12), (minSerial % 12) + 1);
  }, [seriesPoints, minSerial]);

  const endFullLabel = useMemo(() => {
    const last = seriesPoints[seriesPoints.length - 1];
    if (last) return formatFullBulanTahun(last.tahun, last.bulan);
    return formatFullBulanTahun(Math.floor(maxSerial / 12), (maxSerial % 12) + 1);
  }, [seriesPoints, maxSerial]);

  const hoveredPoint = useMemo(() => {
    if (!hoveredKey) return null;
    return seriesPoints.find((p) => p.key === hoveredKey) ?? null;
  }, [seriesPoints, hoveredKey]);

  const posBarColor = colorScheme === 'SLIDE' ? '#00a651' : '#e11d48';
  const negBarColor = colorScheme === 'SLIDE' ? '#ef4444' : '#059669';
  const pillBgColor = colorScheme === 'SLIDE' ? '#00a651' : '#0f172a';

  const summaryStats = useMemo(() => {
    if (seriesPoints.length === 0) return null;
    const calc = (key: 'andilMom' | 'andilYoy') => {
      let sum = 0;
      let maxVal = -Infinity;
      let minVal = Infinity;
      let maxLabel = '';
      let minLabel = '';
      for (const p of seriesPoints) {
        const v = p[key];
        sum += v;
        if (v > maxVal) {
          maxVal = v;
          maxLabel = p.periodLabel;
        }
        if (v < minVal) {
          minVal = v;
          minLabel = p.periodLabel;
        }
      }
      return {
        avg: sum / seriesPoints.length,
        sum,
        maxVal,
        maxLabel,
        minVal,
        minLabel,
      };
    };
    return {
      mom: calc('andilMom'),
      yoy: calc('andilYoy'),
    };
  }, [seriesPoints]);

  const handleExportExcel = () => {
    if (!selectedCommodity || seriesPoints.length === 0) return;
    const safeName = selectedCommodity.namaKomoditas.replace(/[^a-zA-Z0-9]+/g, '_');
    exportTableToXlsx({
      fileName: `Series_Andil_${safeName}_${selectedKalbarRegion}.xlsx`,
      sheetName: 'Series_Andil_Komoditas',
      title: `SERIES ANDIL INFLASI KOMODITAS: ${selectedCommodity.namaKomoditas.toUpperCase()} — ${activeRegionName}`,
      subtitle: `Periode: ${startFullLabel} – ${endFullLabel} (${seriesPoints.length} bulan)`,
      headers: [
        'Periode',
        'Tahun',
        'Bulan',
        'Kode',
        'Komoditas',
        'IHK',
        'Inflasi MtM (%)',
        'Andil MtM',
        'Inflasi YoY (%)',
        'Andil YoY',
      ],
      rows: seriesPoints.map((p) => [
        p.periodLabel,
        p.tahun,
        BULAN_OPTIONS.find((b) => b.value === p.bulan)?.label ?? p.bulan,
        p.kodeKomoditas,
        p.namaKomoditas,
        Number(p.ihk.toFixed(2)),
        Number(p.infMom.toFixed(2)),
        Number(p.andilMom.toFixed(4)),
        Number(p.infYoy.toFixed(2)),
        Number(p.andilYoy.toFixed(4)),
      ]),
    });
  };

  const handleDownloadPng = async (target: 'MOM' | 'YOY') => {
    if (!selectedCommodity) return;
    const safeName = selectedCommodity.namaKomoditas.replace(/[^a-zA-Z0-9]+/g, '_');
    const svgEl = target === 'MOM' ? momSvgRef.current : yoySvgRef.current;
    await downloadSvgChartAsPng({
      svgElement: svgEl,
      fileName: `Grafik_Andil_${target}_${safeName}_${selectedKalbarRegion}.png`,
      title: `Andil ${target === 'MOM' ? 'MtM' : 'YoY'} ${selectedCommodity.namaKomoditas}`,
      omitHeader: true,
    });
  };

  const renderSeriesSvg = (
    target: 'MOM' | 'YOY',
    svgRef: React.RefObject<SVGSVGElement | null>
  ) => {
    const n = seriesPoints.length;
    if (n === 0 || !selectedCommodity) return null;

    const stepX = n <= 12 ? 54 : n <= 24 ? 36 : n <= 38 ? 27 : 22;
    const barW = Math.max(11, Math.min(28, Math.round(stepX * 0.56)));
    const padL = 26;
    const padR = 26;
    const plotW = Math.max(760, n * stepX);
    const actualStepX = plotW / n;
    const W = padL + plotW + padR;

    const values = seriesPoints.map((p) => (target === 'MOM' ? p.andilMom : p.andilYoy));
    const maxPos = Math.max(0.0005, ...values.map((v) => (v > 0 ? v : 0)));
    const maxNeg = Math.max(0, ...values.map((v) => (v < 0 ? -v : 0)));
    const hasNeg = maxNeg > 0.00001;

    const headerTopY = 24;
    const pillY = 44;
    const labelReserveTop = 58;
    const plotTop = pillY + 46 + labelReserveTop; // 148
    const plotH = 195;
    const plotBottom = plotTop + plotH; // 343
    const labelReserveBottom = hasNeg ? 54 : 12;
    const axisTop = plotBottom + labelReserveBottom;
    const axisHeight = 62;
    const H = axisTop + axisHeight + 12;

    const totalSpan = maxPos + maxNeg;
    const posRatio = totalSpan > 0 ? maxPos / totalSpan : 1;
    // Keep at least 26% height for positive and 18% when negative exists so labels stay balanced
    const clampedPosRatio = hasNeg ? Math.min(0.82, Math.max(0.28, posRatio)) : 1;
    const posPx = plotH * clampedPosRatio;
    const negPx = plotH - posPx;
    const yZero = plotTop + posPx;

    const scalePos = maxPos > 0 ? posPx / maxPos : 1;
    const scaleNeg = maxNeg > 0 ? negPx / maxNeg : 1;

    // Group consecutive points by year for bottom two-level bracket axis
    const yearGroups: Array<{ tahun: number; startIdx: number; endIdx: number }> = [];
    for (let i = 0; i < seriesPoints.length; i++) {
      const y = seriesPoints[i].tahun;
      const prev = yearGroups[yearGroups.length - 1];
      if (!prev || prev.tahun !== y) {
        yearGroups.push({ tahun: y, startIdx: i, endIdx: i });
      } else {
        prev.endIdx = i;
      }
    }

    const commName = selectedCommodity.namaKomoditas;
    const pillTextW = Math.max(150, commName.length * 8.6 + 34);
    const circleCx = padL + 26;
    const circleCy = pillY + 21;
    const pillX = circleCx - 6;
    const pillW = pillTextW + 34;

    const titleText = `ANDIL INFLASI ${
      target === 'MOM' ? 'MTM' : 'YOY'
    } SELAMA ${startFullLabel.toUpperCase()} - ${endFullLabel.toUpperCase()}`;

    return (
      <svg
        ref={svgRef}
        viewBox={`0 0 ${W} ${H}`}
        className="w-full h-auto"
        style={{ minWidth: `${Math.min(W, 860)}px` }}
      >
        <rect x="0" y="0" width={W} height={H} fill="#ffffff" />

        {/* Presentation Orange Title */}
        <text
          x={padL}
          y={headerTopY}
          textAnchor="start"
          fontSize="16"
          fontWeight="800"
          fill="#f59e0b"
          letterSpacing="0.02em"
          fontFamily="Plus Jakarta Sans, -apple-system, BlinkMacSystemFont, sans-serif"
        >
          {titleText}
        </text>

        {/* Commodity Badge Pill (Yellow circle icon + Green rounded capsule) */}
        <rect
          x={pillX}
          y={pillY + 4}
          width={pillW}
          height={34}
          rx="17"
          fill={pillBgColor}
        />
        <circle
          cx={circleCx}
          cy={circleCy}
          r="22"
          fill="#fde047"
          stroke="#facc15"
          strokeWidth="2"
        />
        {/* Clean crisp commodity bar-trend icon inside yellow circle */}
        <g transform={`translate(${circleCx - 10}, ${circleCy - 10})`}>
          <rect x="2" y="10" width="4" height="8" rx="1" fill="#0f172a" />
          <rect x="8" y="6" width="4" height="12" rx="1" fill="#0f172a" />
          <rect x="14" y="2" width="4" height="16" rx="1" fill="#0f172a" />
        </g>
        <text
          x={circleCx + 30}
          y={pillY + 26}
          textAnchor="start"
          fontSize="14.5"
          fontWeight="800"
          fill="#ffffff"
          fontFamily="Plus Jakarta Sans, -apple-system, BlinkMacSystemFont, sans-serif"
        >
          {commName}
        </text>
        <text
          x={pillX + pillW + 14}
          y={pillY + 25}
          textAnchor="start"
          fontSize="11.5"
          fontWeight="600"
          fill="#64748b"
          fontFamily="Plus Jakarta Sans, -apple-system, BlinkMacSystemFont, sans-serif"
        >
          {activeRegionName} · {n} bulan
        </text>

        {/* Subtle zero baseline */}
        <line
          x1={padL}
          y1={yZero}
          x2={padL + plotW}
          y2={yZero}
          stroke="#e2e8f0"
          strokeWidth="1"
        />

        {/* Bars & Rotated 4-decimal Labels */}
        {seriesPoints.map((pt, i) => {
          const val = target === 'MOM' ? pt.andilMom : pt.andilYoy;
          const cx = padL + (i + 0.5) * actualStepX;
          const bx = cx - barW / 2;
          const isPositive = val >= 0;
          const rawH = isPositive ? val * scalePos : Math.abs(val) * scaleNeg;
          const barH = Math.abs(val) < 1e-6 ? 1.5 : Math.max(2.5, rawH);
          const by = isPositive ? yZero - barH : yZero;
          const fill = isPositive ? posBarColor : negBarColor;
          const isHovered = hoveredKey === pt.key;
          const formatted = formatDotAndil(val);

          const labelX = cx;
          const labelY = isPositive ? by - 6 : by + barH + 6;

          return (
            <g
              key={`${target}-${pt.key}`}
              onMouseEnter={() => setHoveredKey(pt.key)}
              onMouseLeave={() => setHoveredKey((prev) => (prev === pt.key ? null : prev))}
              style={{ cursor: 'pointer' }}
            >
              {/* Invisible full-height hover column */}
              <rect
                x={padL + i * actualStepX}
                y={plotTop - labelReserveTop}
                width={actualStepX}
                height={plotH + labelReserveTop + labelReserveBottom}
                fill={isHovered ? '#f1f5f9' : 'transparent'}
                opacity={isHovered ? 0.65 : 1}
              />

              {/* Bar */}
              <rect
                x={bx}
                y={by}
                width={barW}
                height={barH}
                fill={fill}
                rx="1"
                opacity={hoveredKey && !isHovered ? 0.78 : 1}
              />

              {/* Rotated -90 deg value label */}
              <text
                x={labelX}
                y={labelY}
                textAnchor={isPositive ? 'start' : 'end'}
                dominantBaseline="central"
                transform={`rotate(-90 ${labelX} ${labelY})`}
                fontSize="10.5"
                fontWeight={isHovered ? '700' : '600'}
                fill="#1e293b"
                fontFamily="JetBrains Mono, ui-monospace, monospace"
              >
                {formatted}
              </text>
            </g>
          );
        })}

        {/* Two-Level Category Axis (Months + Grouped Year Brackets) */}
        <line
          x1={padL}
          y1={axisTop}
          x2={padL + plotW}
          y2={axisTop}
          stroke="#cbd5e1"
          strokeWidth="1"
        />

        {seriesPoints.map((pt, i) => {
          const cx = padL + (i + 0.5) * actualStepX;
          const isHovered = hoveredKey === pt.key;
          return (
            <text
              key={`m-${pt.key}`}
              x={cx}
              y={axisTop + 19}
              textAnchor="middle"
              dominantBaseline="central"
              transform={`rotate(-90 ${cx} ${axisTop + 19})`}
              fontSize="10.5"
              fontWeight={isHovered ? '700' : '500'}
              fill={isHovered ? '#0f172a' : '#475569'}
              fontFamily="Plus Jakarta Sans, -apple-system, BlinkMacSystemFont, sans-serif"
            >
              {pt.shortMonth}
            </text>
          );
        })}

        {/* Year Group Brackets */}
        {yearGroups.map((grp) => {
          const xStart = padL + grp.startIdx * actualStepX;
          const xEnd = padL + (grp.endIdx + 1) * actualStepX;
          const xMid = (xStart + xEnd) / 2;
          return (
            <g key={`yg-${grp.tahun}`}>
              <line
                x1={xStart}
                y1={axisTop}
                x2={xStart}
                y2={axisTop + axisHeight - 4}
                stroke="#cbd5e1"
                strokeWidth="1"
              />
              <text
                x={xMid}
                y={axisTop + 48}
                textAnchor="middle"
                fontSize="11"
                fontWeight="700"
                fill="#334155"
                fontFamily="Plus Jakarta Sans, -apple-system, BlinkMacSystemFont, sans-serif"
              >
                {grp.tahun}
              </text>
            </g>
          );
        })}
        {/* Rightmost closing bracket line */}
        <line
          x1={padL + plotW}
          y1={axisTop}
          x2={padL + plotW}
          y2={axisTop + axisHeight - 4}
          stroke="#cbd5e1"
          strokeWidth="1"
        />
      </svg>
    );
  };

  return (
    <section className="rounded-xl border border-slate-200 bg-white shadow-xs overflow-hidden">
      {/* Card Header + Export Buttons */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-3.5">
        <div>
          <h3 className="text-sm font-bold text-slate-900">
            Series Andil Inflasi Komoditas (MtM &amp; YoY) — {activeRegionName}
          </h3>
          <p className="text-xs text-slate-500">
            Pilih komoditas, indikator (MtM / YoY), dan rentang periode kustom untuk grafik siap paparan.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleExportExcel}
            disabled={seriesPoints.length === 0}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Export Excel (.xlsx)</span>
          </button>

          {metricMode !== 'YOY' && (
            <button
              type="button"
              onClick={() => void handleDownloadPng('MOM')}
              disabled={seriesPoints.length === 0}
              className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-bold text-white hover:bg-slate-800 disabled:opacity-50"
            >
              <ImageDown className="h-3.5 w-3.5" />
              <span>{metricMode === 'BOTH' ? 'PNG MtM' : 'Download PNG'}</span>
            </button>
          )}
          {metricMode !== 'MOM' && (
            <button
              type="button"
              onClick={() => void handleDownloadPng('YOY')}
              disabled={seriesPoints.length === 0}
              className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-bold text-white hover:bg-slate-800 disabled:opacity-50"
            >
              <ImageDown className="h-3.5 w-3.5" />
              <span>{metricMode === 'BOTH' ? 'PNG YoY' : 'Download PNG'}</span>
            </button>
          )}
        </div>
      </div>

      {/* Controls Strip: Commodity Picker + Metric Switch + Color Switch + Period Customizer */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-slate-50/70 px-5 py-3">
        <div className="flex flex-wrap items-center gap-2.5">
          {/* Searchable Commodity Dropdown */}
          <div className="relative" ref={pickerRef}>
            <button
              type="button"
              onClick={() => setPickerOpen((o) => !o)}
              className="h-8 inline-flex items-center justify-between gap-2 rounded-lg border border-slate-300 bg-white px-3 text-xs font-bold text-slate-900 hover:bg-slate-50 min-w-[230px] max-w-[320px]"
            >
              <span className="truncate">
                {selectedCommodity
                  ? selectedCommodity.namaKomoditas
                  : 'Pilih Komoditas...'}
              </span>
              <ChevronDown
                className={`h-3.5 w-3.5 shrink-0 text-slate-500 transition-transform ${
                  pickerOpen ? 'rotate-180' : ''
                }`}
              />
            </button>

            {pickerOpen && (
              <div className="absolute left-0 top-full z-30 mt-1.5 w-[min(92vw,360px)] rounded-lg border border-slate-200 bg-white shadow-xl">
                <div className="border-b border-slate-200 bg-slate-50 p-2 rounded-t-lg">
                  <div className="relative">
                    <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Cari komoditas (misal: minyak goreng, beras)..."
                      autoFocus
                      className="h-8 w-full rounded-md border border-slate-300 bg-white pl-8 pr-7 text-xs text-slate-900 focus:border-slate-900 focus:outline-none"
                    />
                    {searchQuery && (
                      <button
                        type="button"
                        onClick={() => setSearchQuery('')}
                        aria-label="Hapus pencarian"
                        className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>
                <div className="max-h-64 overflow-y-auto divide-y divide-slate-100">
                  {filteredCatalog.length === 0 ? (
                    <div className="py-5 text-center text-xs text-slate-500">
                      Komoditas tidak ditemukan.
                    </div>
                  ) : (
                    filteredCatalog.slice(0, 80).map((item) => {
                      const active = item.kodeKomoditas === selectedCommodity?.kodeKomoditas;
                      return (
                        <button
                          key={`pick-${item.kodeKomoditas}`}
                          type="button"
                          onClick={() => {
                            setSelectedCode(item.kodeKomoditas);
                            setPickerOpen(false);
                          }}
                          className={`w-full px-3 py-2 text-left text-xs transition-colors flex items-center justify-between gap-2 ${
                            active ? 'bg-sky-50 font-bold text-sky-900' : 'hover:bg-slate-50 text-slate-800'
                          }`}
                        >
                          <span className="truncate">{item.namaKomoditas}</span>
                          <span className="font-mono text-[10.5px] text-slate-400 shrink-0">
                            {item.kodeKomoditas}
                          </span>
                        </button>
                      );
                    })
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Metric Toggle: MtM | YoY | Keduanya */}
          <div className="inline-flex rounded-lg bg-slate-200/70 p-0.5">
            {(
              [
                { id: 'MOM', label: 'Andil MtM' },
                { id: 'YOY', label: 'Andil YoY' },
                { id: 'BOTH', label: 'MtM & YoY' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setMetricMode(opt.id)}
                className={`rounded-md px-2.5 py-1 text-xs font-bold transition-colors whitespace-nowrap ${
                  metricMode === opt.id
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {/* Color Toggle: Slide (Hijau+/Merah-) vs BPS (Merah+/Hijau-) */}
          <button
            type="button"
            onClick={() => setColorScheme((c) => (c === 'SLIDE' ? 'BPS' : 'SLIDE'))}
            title="Ubah skema warna batang positif/negatif"
            className="h-8 inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap"
          >
            <span
              className="h-2 w-2 rounded-full"
              style={{ backgroundColor: posBarColor }}
            />
            <span>+</span>
            <span
              className="h-2 w-2 rounded-full"
              style={{ backgroundColor: negBarColor }}
            />
            <span>-</span>
            <span className="text-slate-500">
              ({colorScheme === 'SLIDE' ? 'Paparan' : 'BPS'})
            </span>
          </button>
        </div>

        {/* Inline Period Range Customizer (synced with Rentang Analisis) */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg bg-slate-200/70 p-0.5">
            {(
              [
                { id: 'ALL', label: 'Semua' },
                { id: 'LAST_12', label: '12 Bln' },
                { id: 'ACTIVE_YEAR', label: `${activeYear}` },
              ] as const
            ).map((p) => (
              <button
                key={`cs-p-${p.id}`}
                type="button"
                onClick={() => onApplyPresetRange(p.id)}
                className={`rounded-md px-2 py-1 text-[11px] font-semibold whitespace-nowrap ${
                  rangeMode === p.id
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>

          <select
            aria-label="Dari Periode Series"
            value={startKey}
            onChange={(e) => onChangeCustomStart(e.target.value)}
            className="h-8 rounded-lg border border-slate-200 bg-white px-2 text-xs font-semibold text-slate-800 focus:border-slate-900 focus:outline-none"
          >
            {chronologicalPeriods.map((p) => {
              const k = toPeriodKey(p.tahun, p.bulan);
              return (
                <option key={`cs-s-${k}`} value={k}>
                  {formatShortBulanTahun(p.tahun, p.bulan)}
                </option>
              );
            })}
          </select>

          <span className="text-xs text-slate-400">–</span>

          <select
            aria-label="Sampai Periode Series"
            value={endKey}
            onChange={(e) => onChangeCustomEnd(e.target.value)}
            className="h-8 rounded-lg border border-slate-200 bg-white px-2 text-xs font-semibold text-slate-800 focus:border-slate-900 focus:outline-none"
          >
            {chronologicalPeriods.map((p) => {
              const k = toPeriodKey(p.tahun, p.bulan);
              return (
                <option key={`cs-e-${k}`} value={k}>
                  {formatShortBulanTahun(p.tahun, p.bulan)}
                </option>
              );
            })}
          </select>
        </div>
      </div>

      {/* SVG Canvas Body */}
      <div className="p-5 space-y-6">
        {seriesPoints.length === 0 ? (
          <div className="py-14 text-center text-xs text-slate-500">
            Belum ada data series untuk komoditas dan rentang periode yang dipilih.
          </div>
        ) : (
          <>
            {metricMode !== 'YOY' && (
              <div className="overflow-x-auto pb-1">
                {renderSeriesSvg('MOM', momSvgRef)}
              </div>
            )}

            {metricMode === 'BOTH' && <div className="border-t border-slate-200 pt-4" />}

            {metricMode !== 'MOM' && (
              <div className="overflow-x-auto pb-1">
                {renderSeriesSvg('YOY', yoySvgRef)}
              </div>
            )}
          </>
        )}
      </div>

      {/* Hover Detail & Summary Strip */}
      {seriesPoints.length > 0 && (
        <div className="border-t border-slate-200 bg-slate-50 px-5 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs">
          {hoveredPoint ? (
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
              <span className="font-bold text-slate-900">
                {formatFullBulanTahun(hoveredPoint.tahun, hoveredPoint.bulan)}
              </span>
              <span className="font-mono tabular-nums">
                Andil MtM:{' '}
                <strong
                  className={
                    hoveredPoint.andilMom >= 0 ? 'text-emerald-700' : 'text-rose-700'
                  }
                >
                  {formatAndil(hoveredPoint.andilMom, 4)}
                </strong>{' '}
                <span className="text-slate-500">
                  ({formatSignedPct(hoveredPoint.infMom, 2)})
                </span>
              </span>
              <span className="font-mono tabular-nums">
                Andil YoY:{' '}
                <strong
                  className={
                    hoveredPoint.andilYoy >= 0 ? 'text-emerald-700' : 'text-rose-700'
                  }
                >
                  {formatAndil(hoveredPoint.andilYoy, 4)}
                </strong>{' '}
                <span className="text-slate-500">
                  ({formatSignedPct(hoveredPoint.infYoy, 2)})
                </span>
              </span>
              <span className="font-mono tabular-nums text-slate-600">
                IHK: <strong className="text-slate-900">{formatIndex(hoveredPoint.ihk, 2)}</strong>
              </span>
            </div>
          ) : summaryStats ? (
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-slate-600">
              <span>
                <strong className="text-slate-900">{selectedCommodity?.namaKomoditas}</strong> ·{' '}
                {seriesPoints.length} bulan ({startFullLabel} – {endFullLabel})
              </span>
              <span className="font-mono tabular-nums">
                Puncak MtM: <strong className="text-slate-900">{formatAndil(summaryStats.mom.maxVal, 4)}</strong> ({summaryStats.mom.maxLabel})
              </span>
              <span className="font-mono tabular-nums">
                Puncak YoY: <strong className="text-slate-900">{formatAndil(summaryStats.yoy.maxVal, 4)}</strong> ({summaryStats.yoy.maxLabel})
              </span>
            </div>
          ) : null}

          <span className="text-[11px] text-slate-400">
            Arahkan kursor ke batang untuk rincian MtM, YoY, &amp; IHK
          </span>
        </div>
      )}
    </section>
  );
};
