import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Download, ImageDown } from 'lucide-react';
import type {
  GlobalRilisFilter,
  RilisExtendedIndicator,
  RilisInflasiRecord,
} from '../../types/rilisInflasi';
import {
  getKalbarMultiYearSeries,
  getKalbarRegionsInDatabase,
} from '../../utils/rilisInflasiAnalytics';
import { formatFullBulanTahun, KALBAR_PROVINCE_CODE } from '../../utils/rilisInflasiParser';
import { formatNumber, formatSignedPct } from '../../utils/formatters';
import { downloadSvgChartAsPng, exportTableToXlsx } from '../../utils/rilisExcelAndChartExport';
import { useRilisAppearance } from './RilisAppearanceContext';

const SHORT_MONTHS_SLIDE = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'Mei',
  'Jun',
  'Jul',
  'Agst',
  'Sep',
  'Okt',
  'Nov',
  'Des',
];

const FULL_MONTHS_ID = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
];

type TrendScopeMode = 'SINGLE_REGION' | 'ALL_KALBAR';
type TrendIndicatorPreset = 'YTD' | 'MOM' | 'YOY' | 'MOM_YOY' | 'ALL_3';
type PointLabelMode = 'NONE' | 'LAST' | 'ALL';

interface PaparanMultiYearTrendChartProps {
  records: RilisInflasiRecord[];
  filter: GlobalRilisFilter;
  activeRegion: string;
  activeRegionName: string;
}

const INDICATOR_PRESETS: Array<{ id: TrendIndicatorPreset; label: string }> = [
  { id: 'YTD', label: 'YtD' },
  { id: 'MOM', label: 'MtM' },
  { id: 'YOY', label: 'YoY' },
  { id: 'MOM_YOY', label: 'MtM & YoY' },
  { id: 'ALL_3', label: 'MtM · YtD · YoY' },
];

function getPresetIndicators(preset: TrendIndicatorPreset): RilisExtendedIndicator[] {
  if (preset === 'YTD') return ['YTD'];
  if (preset === 'MOM') return ['MOM'];
  if (preset === 'YOY') return ['YOY'];
  if (preset === 'MOM_YOY') return ['MOM', 'YOY'];
  return ['MOM', 'YTD', 'YOY'];
}

function getIndicatorSlideTag(ind: RilisExtendedIndicator): string {
  if (ind === 'YTD') return 'y-to-d';
  if (ind === 'MOM') return 'm-to-m';
  return 'y-on-y';
}

function getIndicatorShortLabel(ind: RilisExtendedIndicator): string {
  if (ind === 'YTD') return 'YtD';
  if (ind === 'MOM') return 'MtM';
  return 'YoY';
}

function formatShortRegionLabel(kodeKota: string, namaKota: string): string {
  if (kodeKota === KALBAR_PROVINCE_CODE || kodeKota === '61') return 'Kalimantan Barat';
  return namaKota
    .replace(/^PROV\.?\s+/i, 'Prov. ')
    .replace(/^KAB\.?\s+/i, 'Kab. ')
    .replace(/^KOTA\s+/i, 'Kota ');
}

function getYearColor(year: number, sortedDisplayedYears: number[]): string {
  const idxFromEnd = sortedDisplayedYears.length - 1 - sortedDisplayedYears.indexOf(year);
  if (idxFromEnd === 0) return '#559e39'; // Latest year (e.g. 2026) -> Green
  if (idxFromEnd === 1) return '#009bd6'; // Previous year (e.g. 2025) -> Cyan/Blue
  if (idxFromEnd === 2) return '#e97132'; // 2 years ago (e.g. 2024) -> Orange
  if (idxFromEnd === 3) return '#7c3aed'; // Violet
  return '#475569'; // Slate fallback
}

function computeNiceYTicks(values: number[]): {
  min: number;
  max: number;
  ticks: number[];
  decimals: number;
} {
  if (values.length === 0) {
    return { min: -1, max: 3, ticks: [-1, 0, 1, 2, 3], decimals: 0 };
  }
  const rawMin = Math.min(0, ...values);
  const rawMax = Math.max(0, ...values);
  const span = Math.max(rawMax - rawMin, 0.4);

  let step = 1;
  if (span <= 1.2) step = 0.2;
  else if (span <= 2.5) step = 0.5;
  else if (span <= 6.5) step = 1;
  else if (span <= 14) step = 2;
  else if (span <= 30) step = 5;
  else step = 10;

  let min = Math.floor(rawMin / step) * step;
  let max = Math.ceil(rawMax / step) * step;
  // Add small headroom if a point sits right on the top/bottom tick
  if (rawMax > 0 && max - rawMax < step * 0.15) max += step;
  if (rawMin < 0 && rawMin - min < step * 0.15) min -= step;
  if (max === min) max = min + step;

  const ticks: number[] = [];
  const count = Math.round((max - min) / step);
  for (let i = 0; i <= Math.min(count, 10); i++) {
    const val = Number((min + i * step).toFixed(4));
    ticks.push(val);
  }
  const decimals = step < 1 ? 1 : 0;
  return { min, max: ticks[ticks.length - 1] ?? max, ticks, decimals };
}

interface QuoteLine {
  segments: Array<{ text: string; highlight?: boolean }>;
}

function wrapTextWithHighlights(
  tokens: Array<{ text: string; highlight?: boolean }>,
  maxCharsPerLine = 22
): QuoteLine[] {
  const words: Array<{ word: string; highlight?: boolean }> = [];
  tokens.forEach((tok) => {
    tok.text
      .split(/\s+/)
      .filter(Boolean)
      .forEach((w) => words.push({ word: w, highlight: tok.highlight }));
  });

  const lines: QuoteLine[] = [];
  let currentLine: Array<{ word: string; highlight?: boolean }> = [];
  let currentLen = 0;

  words.forEach((w) => {
    const addedLen = (currentLine.length > 0 ? 1 : 0) + w.word.length;
    if (currentLen + addedLen > maxCharsPerLine && currentLine.length > 0) {
      lines.push({
        segments: currentLine.map((item, idx) => ({
          text: (idx > 0 ? ' ' : '') + item.word,
          highlight: item.highlight,
        })),
      });
      currentLine = [w];
      currentLen = w.word.length;
    } else {
      currentLine.push(w);
      currentLen += addedLen;
    }
  });

  if (currentLine.length > 0) {
    lines.push({
      segments: currentLine.map((item, idx) => ({
        text: (idx > 0 ? ' ' : '') + item.word,
        highlight: item.highlight,
      })),
    });
  }

  return lines;
}

export const PaparanMultiYearTrendChart: React.FC<PaparanMultiYearTrendChartProps> = ({
  records,
  filter,
  activeRegion,
  activeRegionName,
}) => {
  const { config, uiFontCss, numFontCss, exportAppearance } = useRilisAppearance();
  const svgRef = useRef<SVGSVGElement | null>(null);
  const bodyScale = config.bodySizePx / 12;
  const smallScale = config.smallSizePx / 11;
  const headingScale = config.headingSizePx / 14;

  const [scopeMode, setScopeMode] = useState<TrendScopeMode>('SINGLE_REGION');
  const [indicatorPreset, setIndicatorPreset] = useState<TrendIndicatorPreset>('YTD');
  const [pointLabelMode, setPointLabelMode] = useState<PointLabelMode>('NONE');
  const [showQuoteBox, setShowQuoteBox] = useState<boolean>(true);
  const [customNote, setCustomNote] = useState<string>('');
  const [hoveredMonth, setHoveredMonth] = useState<number | null>(null);

  const kalbarRegions = useMemo(() => getKalbarRegionsInDatabase(records), [records]);

  const orderedRegionList = useMemo(() => {
    const order = [KALBAR_PROVINCE_CODE, '6106', '6107', '6111', '6171', '6172'];
    const byCode = new Map(kalbarRegions.map((r) => [r.kodeKota, r]));
    const prioritized = order
      .map((c) => byCode.get(c))
      .filter((r): r is NonNullable<typeof r> => Boolean(r));
    const rest = kalbarRegions.filter((r) => !order.includes(r.kodeKota));
    return [...prioritized, ...rest];
  }, [kalbarRegions]);

  const allAvailableYears = useMemo(() => {
    const ySet = new Set<number>();
    for (const r of records) {
      if (
        r.flag === 0 &&
        (r.kodeKota === activeRegion ||
          r.provinsiKode === KALBAR_PROVINCE_CODE ||
          r.kodeKota === KALBAR_PROVINCE_CODE)
      ) {
        ySet.add(r.tahun);
      }
    }
    return Array.from(ySet).sort((a, b) => a - b);
  }, [records, activeRegion]);

  const [selectedYears, setSelectedYears] = useState<number[]>(allAvailableYears);

  useEffect(() => {
    setSelectedYears((prev) => {
      if (allAvailableYears.length === 0) return [];
      const kept = prev.filter((y) => allAvailableYears.includes(y));
      return kept.length > 0 ? kept : allAvailableYears;
    });
  }, [allAvailableYears]);

  const displayedYears = useMemo(
    () =>
      (selectedYears.length > 0 ? selectedYears : allAvailableYears)
        .filter((y) => allAvailableYears.includes(y))
        .sort((a, b) => a - b),
    [selectedYears, allAvailableYears]
  );

  const toggleYear = (y: number) => {
    setSelectedYears((prev) => {
      if (prev.includes(y)) {
        if (prev.length === 1) return prev; // Keep at least 1 year
        return prev.filter((item) => item !== y);
      }
      return [...prev, y].sort((a, b) => a - b);
    });
  };

  const activeIndicators = useMemo(
    () => getPresetIndicators(indicatorPreset),
    [indicatorPreset]
  );

  const targetRegions = useMemo(() => {
    if (scopeMode === 'ALL_KALBAR') {
      return orderedRegionList;
    }
    const found = kalbarRegions.find((r) => r.kodeKota === activeRegion);
    return found
      ? [found]
      : [
          {
            kodeKota: activeRegion,
            namaKota: activeRegionName,
            provinsiKode: KALBAR_PROVINCE_CODE,
            provinsiNama: 'KALIMANTAN BARAT',
            regionLevel: 'PROVINSI' as const,
            isKalbar: true,
          },
        ];
  }, [scopeMode, orderedRegionList, kalbarRegions, activeRegion, activeRegionName]);

  // Build series per region
  const regionSeriesMap = useMemo(() => {
    const map = new Map<string, ReturnType<typeof getKalbarMultiYearSeries>>();
    targetRegions.forEach((reg) => {
      map.set(reg.kodeKota, getKalbarMultiYearSeries(records, reg.kodeKota));
    });
    return map;
  }, [records, targetRegions]);

  // Build list of chart cards to draw
  const chartCards = useMemo(() => {
    const list: Array<{
      id: string;
      kodeKota: string;
      regionDisplay: string;
      indicator: RilisExtendedIndicator;
      series: ReturnType<typeof getKalbarMultiYearSeries>;
    }> = [];

    targetRegions.forEach((reg) => {
      const series = regionSeriesMap.get(reg.kodeKota) ?? { years: [], rows: [] };
      const regDisplay = formatShortRegionLabel(reg.kodeKota, reg.namaKota);
      activeIndicators.forEach((ind) => {
        list.push({
          id: `${reg.kodeKota}-${ind}`,
          kodeKota: reg.kodeKota,
          regionDisplay: regDisplay,
          indicator: ind,
          series,
        });
      });
    });

    return list;
  }, [targetRegions, regionSeriesMap, activeIndicators]);

  const yearSpanLabel =
    displayedYears.length === 0
      ? ''
      : displayedYears.length === 1
      ? String(displayedYears[0])
      : `${displayedYears[0]}–${displayedYears[displayedYears.length - 1]}`;

  const isSingleCardMode = chartCards.length === 1;
  const singleCard = isSingleCardMode ? chartCards[0] : null;
  const effectiveShowQuote = isSingleCardMode && showQuoteBox;

  // Auto-generated narrative for the terracotta quote box in single-card mode
  const autoQuoteLines = useMemo((): QuoteLine[] => {
    if (!singleCard) return [];
    const customTrim = customNote.trim();
    if (customTrim) {
      return wrapTextWithHighlights([{ text: customTrim }], 22);
    }

    const refYear = displayedYears.includes(filter.tahun)
      ? filter.tahun
      : displayedYears[displayedYears.length - 1];
    if (!refYear) return [];

    // Find latest available month in refYear up to filter.bulan (or any latest month)
    let refBulan = filter.bulan;
    const getVal = (y: number, m: number): number | null => {
      const row = singleCard.series.rows.find((r) => r.bulan === m);
      const cell = row?.byYear[y];
      if (!cell) return null;
      return singleCard.indicator === 'MOM'
        ? cell.infMom
        : singleCard.indicator === 'YOY'
        ? cell.infYoy
        : cell.infYtd;
    };

    if (getVal(refYear, refBulan) === null) {
      for (let m = 12; m >= 1; m--) {
        if (getVal(refYear, m) !== null) {
          refBulan = m;
          break;
        }
      }
    }

    const currentVal = getVal(refYear, refBulan);
    const prevYears = displayedYears.filter((y) => y < refYear);
    const prevVals = prevYears
      .map((y) => ({ y, v: getVal(y, refBulan) }))
      .filter((x): x is { y: number; v: number } => x.v !== null);

    const monthName = FULL_MONTHS_ID[refBulan - 1] ?? String(refBulan);
    const tag = getIndicatorSlideTag(singleCard.indicator);
    const prep = singleCard.indicator === 'YTD' ? 'hingga' : 'pada';

    if (currentVal === null || prevVals.length === 0) {
      const valText = currentVal !== null ? formatSignedPct(currentVal, 2) : '—';
      return wrapTextWithHighlights([
        { text: `Tingkat Inflasi ${prep} ${monthName} ${refYear}` },
        { text: `(${tag})`, highlight: true },
        { text: `tercatat sebesar ${valText}` },
      ]);
    }

    const higherThanAll = prevVals.every((p) => currentVal > p.v);
    const lowerThanAll = prevVals.every((p) => currentVal < p.v);
    const compPhrase = higherThanAll
      ? 'lebih tinggi'
      : lowerThanAll
      ? 'lebih rendah'
      : 'bervariasi dibanding';

    const yearListText =
      prevVals.length === 1
        ? `tahun ${prevVals[0].y}`
        : `tahun ${prevVals
            .slice(0, -1)
            .map((p) => p.y)
            .join(', ')} dan ${prevVals[prevVals.length - 1].y}`;

    return wrapTextWithHighlights([
      { text: `Tingkat Inflasi ${prep} ${monthName} ${refYear}` },
      { text: `(${tag})` },
      { text: compPhrase, highlight: true },
      { text: `dari ${yearListText}` },
    ]);
  }, [singleCard, customNote, displayedYears, filter.tahun, filter.bulan]);

  // Hover summary for Single-Region mode (all 1..12 months)
  const hoveredSummary = useMemo(() => {
    if (hoveredMonth === null || scopeMode !== 'SINGLE_REGION') return null;
    const reg = targetRegions[0];
    if (!reg) return null;
    const series = regionSeriesMap.get(reg.kodeKota);
    const row = series?.rows.find((r) => r.bulan === hoveredMonth);
    if (!row) return null;
    const primaryInd = activeIndicators[0] ?? 'YTD';
    return {
      monthLabel: FULL_MONTHS_ID[hoveredMonth - 1] ?? String(hoveredMonth),
      indicatorLabel: getIndicatorShortLabel(primaryInd),
      items: displayedYears.map((y) => {
        const cell = row.byYear[y];
        const val = cell
          ? primaryInd === 'MOM'
            ? cell.infMom
            : primaryInd === 'YOY'
            ? cell.infYoy
            : cell.infYtd
          : null;
        return {
          year: y,
          color: getYearColor(y, displayedYears),
          val,
        };
      }),
    };
  }, [hoveredMonth, scopeMode, targetRegions, regionSeriesMap, activeIndicators, displayedYears]);

  // Compute grid geometry for the unified SVG
  const layout = useMemo(() => {
    const outerPad = 14;
    if (isSingleCardMode) {
      const cardW = 892;
      const cardH = 408;
      return {
        cols: 1,
        cardW,
        cardH,
        gapX: 0,
        gapY: 20,
        outerPad,
        svgW: cardW + outerPad * 2,
        svgH: cardH + 24 + outerPad,
      };
    }

    const cols =
      activeIndicators.length === 2
        ? 2
        : activeIndicators.length === 3
        ? 3
        : chartCards.length === 2
        ? 2
        : 3;

    const cardW = cols === 2 ? 470 : 362;
    const cardH = cols === 2 ? 320 : 286;
    const gapX = 18;
    const gapY = 24;
    const rowsCount = Math.ceil(chartCards.length / cols);

    return {
      cols,
      cardW,
      cardH,
      gapX,
      gapY,
      outerPad,
      svgW: outerPad * 2 + cols * cardW + (cols - 1) * gapX,
      svgH: 22 + rowsCount * cardH + Math.max(0, rowsCount - 1) * gapY + outerPad,
    };
  }, [isSingleCardMode, activeIndicators.length, chartCards.length]);

  const handleExportExcel = () => {
    if (chartCards.length === 0 || displayedYears.length === 0) return;

    const headers: string[] = ['Wilayah', 'Bulan'];
    activeIndicators.forEach((ind) => {
      const lbl = getIndicatorShortLabel(ind);
      displayedYears.forEach((y) => {
        headers.push(`${lbl} ${y} (%)`);
      });
    });

    const rows: Array<Array<string | number | null>> = [];
    targetRegions.forEach((reg) => {
      const series = regionSeriesMap.get(reg.kodeKota);
      if (!series) return;
      series.rows.forEach((r) => {
        const mName = FULL_MONTHS_ID[r.bulan - 1] ?? String(r.bulan);
        const line: Array<string | number | null> = [
          formatShortRegionLabel(reg.kodeKota, reg.namaKota),
          mName,
        ];
        activeIndicators.forEach((ind) => {
          displayedYears.forEach((y) => {
            const cell = r.byYear[y];
            if (!cell) {
              line.push(null);
            } else {
              const v = ind === 'MOM' ? cell.infMom : ind === 'YOY' ? cell.infYoy : cell.infYtd;
              line.push(Number(v.toFixed(2)));
            }
          });
        });
        rows.push(line);
      });
    });

    exportTableToXlsx({
      fileName: `Tren_Tahunan_${indicatorPreset}_${scopeMode === 'ALL_KALBAR' ? 'All_Kalbar' : activeRegion}_${yearSpanLabel}.xlsx`,
      sheetName: 'Tren_Tahunan',
      title: `TREN INFLASI MULTI-TAHUN (${activeIndicators.map(getIndicatorShortLabel).join(', ')})`,
      subtitle: `${scopeMode === 'ALL_KALBAR' ? 'Provinsi Kalimantan Barat & Seluruh Kab/Kota' : activeRegionName} · Tahun ${yearSpanLabel}`,
      headers,
      rows,
    });
  };

  const handleDownloadPng = () => {
    downloadSvgChartAsPng({
      svgElement: svgRef.current,
      fileName: `Tren_Tahunan_${indicatorPreset}_${scopeMode === 'ALL_KALBAR' ? 'All_Kalbar' : activeRegion}_${yearSpanLabel}.png`,
      title: `Tren Inflasi ${yearSpanLabel}`,
      omitHeader: true,
      appearance: exportAppearance,
    });
  };

  const hasAnyNumericData = useMemo(
    () =>
      chartCards.some((card) =>
        card.series.rows.some((r) =>
          displayedYears.some((y) => r.byYear[y] !== null && r.byYear[y] !== undefined)
        )
      ),
    [chartCards, displayedYears]
  );

  return (
    <section className="rounded-xl border border-slate-200 bg-white shadow-xs overflow-hidden">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-3.5">
        <div>
          <h3 className="text-sm font-bold text-slate-900">
            Tren Inflasi Tahunan per Bulan (Jan–Des) —{' '}
            {scopeMode === 'ALL_KALBAR'
              ? 'Prov. Kalbar & Seluruh Kab/Kota'
              : activeRegionName}
          </h3>
          <p className="text-xs text-slate-500">
            Perbandingan garis antar-tahun ({yearSpanLabel || '—'}) dengan opsi multi-chart indikator atau seluruh Kab/Kota
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleExportExcel}
            disabled={!hasAnyNumericData}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Export Excel (.xlsx)</span>
          </button>
          <button
            type="button"
            onClick={handleDownloadPng}
            disabled={!hasAnyNumericData}
            className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-bold text-white hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap"
          >
            <ImageDown className="h-3.5 w-3.5" />
            <span>Download PNG</span>
          </button>
        </div>
      </div>

      {/* Interactive Controls Toolbar (Dropdowns) */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-slate-50/70 px-5 py-2.5">
        <div className="flex flex-wrap items-center gap-2.5">
          {/* Scope Dropdown */}
          <div className="flex items-center gap-1.5">
            <label htmlFor="trend-scope-select" className="text-[11px] font-semibold text-slate-500">
              Cakupan
            </label>
            <select
              id="trend-scope-select"
              value={scopeMode}
              onChange={(e) => setScopeMode(e.target.value as TrendScopeMode)}
              className="h-8 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-900 focus:border-slate-900 focus:outline-none"
            >
              <option value="SINGLE_REGION">Wilayah Aktif</option>
              <option value="ALL_KALBAR">Semua Kab/Kota &amp; Prov ({orderedRegionList.length})</option>
            </select>
          </div>

          {/* Indicator Multi-Chart Dropdown */}
          <div className="flex items-center gap-1.5">
            <label htmlFor="trend-ind-select" className="text-[11px] font-semibold text-slate-500">
              Indikator
            </label>
            <select
              id="trend-ind-select"
              value={indicatorPreset}
              onChange={(e) => setIndicatorPreset(e.target.value as TrendIndicatorPreset)}
              className="h-8 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-900 focus:border-slate-900 focus:outline-none"
            >
              {INDICATOR_PRESETS.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.label}
                </option>
              ))}
            </select>
          </div>

          {/* Year Chips */}
          {allAvailableYears.length > 0 && (
            <div className="flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1">
              <span className="text-[11px] font-semibold text-slate-500 mr-1">Tahun:</span>
              {allAvailableYears.map((y) => {
                const isSelected = displayedYears.includes(y);
                const yColor = isSelected ? getYearColor(y, displayedYears) : '#94a3b8';
                return (
                  <button
                    key={`yr-chip-${y}`}
                    type="button"
                    onClick={() => toggleYear(y)}
                    className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-bold transition-colors ${
                      isSelected
                        ? 'bg-slate-100 text-slate-900'
                        : 'text-slate-400 hover:text-slate-700'
                    }`}
                  >
                    <span
                      className="inline-block h-2 w-3 rounded-xs"
                      style={{ backgroundColor: yColor }}
                    />
                    <span>{y}</span>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Right Controls: Data Labels Dropdown + Quote Box */}
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center gap-1.5">
            <label htmlFor="trend-label-select" className="text-[11px] font-semibold text-slate-500">
              Label Nilai
            </label>
            <select
              id="trend-label-select"
              value={pointLabelMode}
              onChange={(e) => setPointLabelMode(e.target.value as PointLabelMode)}
              className="h-8 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-900 focus:border-slate-900 focus:outline-none"
            >
              <option value="NONE">Garis Bersih</option>
              <option value="LAST">Angka Akhir</option>
              <option value="ALL">Semua Angka</option>
            </select>
          </div>

          {isSingleCardMode && (
            <label className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={showQuoteBox}
                onChange={(e) => setShowQuoteBox(e.target.checked)}
                className="h-3.5 w-3.5 rounded border-slate-300 text-[#c55a11] focus:ring-[#c55a11]"
              />
              <span>Box Catatan</span>
            </label>
          )}
        </div>
      </div>

      {/* Optional custom quote input when Box Catatan is active in single view */}
      {effectiveShowQuote && (
        <div className="border-b border-slate-200 bg-orange-50/40 px-5 py-2 flex flex-wrap items-center gap-2 text-xs">
          <span className="font-semibold text-slate-600 whitespace-nowrap">
            Teks Box Catatan:
          </span>
          <input
            type="text"
            value={customNote}
            onChange={(e) => setCustomNote(e.target.value)}
            placeholder="Otomatis sesuai perbandingan periode (isi untuk kustomisasi teks paparan)..."
            className="flex-1 min-w-[260px] rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs text-slate-800 focus:border-[#e97132] focus:outline-none"
          />
          {customNote && (
            <button
              type="button"
              onClick={() => setCustomNote('')}
              className="text-[11px] font-semibold text-[#c55a11] hover:underline"
            >
              Reset Otomatis
            </button>
          )}
        </div>
      )}

      {/* Main Chart Body */}
      <div className="p-5">
        {!hasAnyNumericData ? (
          <div className="py-14 text-center text-xs text-slate-500">
            Belum ada data inflasi umum (flag 0) untuk menyusun grafik tren multi-tahun.
          </div>
        ) : (
          <div className="overflow-x-auto pb-1">
            {/* Hover Summary Bar (Single Region) */}
            {scopeMode === 'SINGLE_REGION' && (
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200/80 bg-slate-50 px-3 py-1.5 text-xs min-h-[34px]">
                {hoveredSummary ? (
                  <div className="flex flex-wrap items-center gap-x-5 gap-y-1">
                    <span className="font-bold text-slate-900">
                      {hoveredSummary.monthLabel} ({hoveredSummary.indicatorLabel})
                    </span>
                    {hoveredSummary.items.map((it) => (
                      <span key={`hov-${it.year}`} className="inline-flex items-center gap-1.5">
                        <span
                          className="inline-block h-2 w-3 rounded-xs"
                          style={{ backgroundColor: it.color }}
                        />
                        <span className="text-slate-600">{it.year}:</span>
                        <strong className="font-mono tabular-nums text-slate-900">
                          {it.val !== null ? formatSignedPct(it.val, 2) : '—'}
                        </strong>
                      </span>
                    ))}
                  </div>
                ) : (
                  <span className="text-slate-500">
                    Arahkan kursor ke bulan (Jan–Des) untuk membandingkan nilai antar-tahun secara tepat.
                  </span>
                )}
              </div>
            )}

            <svg
              ref={svgRef}
              viewBox={`0 0 ${layout.svgW} ${layout.svgH}`}
              width={layout.svgW}
              height={layout.svgH}
              className="mx-auto block bg-white select-none"
              style={{ maxWidth: '100%', height: 'auto' }}
            >
              {chartCards.map((card, cIdx) => {
                const colIdx = cIdx % layout.cols;
                const rowIdx = Math.floor(cIdx / layout.cols);
                const cardX = layout.outerPad + colIdx * (layout.cardW + layout.gapX);
                const cardY = 20 + rowIdx * (layout.cardH + layout.gapY);

                const showRegionInPill =
                  scopeMode === 'ALL_KALBAR' || card.kodeKota !== KALBAR_PROVINCE_CODE;
                const tagText = getIndicatorSlideTag(card.indicator);
                const pillPrefix = showRegionInPill
                  ? `${card.regionDisplay} ${yearSpanLabel} (`
                  : `Tingkat Inflasi ${yearSpanLabel} (`;
                const pillSuffix = ', %)';

                const pillFontSize = isSingleCardMode ? 15.5 : layout.cols === 2 ? 12.5 : 11;
                const approxTextWidth =
                  (pillPrefix.length + tagText.length + pillSuffix.length) *
                  (pillFontSize * 0.56);
                const pillW = Math.min(
                  layout.cardW - 32,
                  Math.max(isSingleCardMode ? 380 : 210, approxTextWidth + 46)
                );
                const pillH = isSingleCardMode ? 32 : 25;
                const pillX = cardX + (layout.cardW - pillW) / 2;
                const pillY = cardY - pillH / 2;

                // Plot geometry inside card
                const plotLeft = cardX + (isSingleCardMode ? 48 : 38);
                const quoteAreaW = effectiveShowQuote ? 196 : 0;
                const plotRight =
                  cardX + layout.cardW - (isSingleCardMode ? 22 + quoteAreaW : 16);
                const plotW = plotRight - plotLeft;
                const plotTop = cardY + (isSingleCardMode ? 38 : 30);
                const legendBottomH = isSingleCardMode && !effectiveShowQuote ? 28 : !isSingleCardMode ? 24 : 0;
                const plotBottom = cardY + layout.cardH - (isSingleCardMode ? 38 : 28) - legendBottomH;
                const plotH = plotBottom - plotTop;

                // Extract numeric series per year
                const yearSeries = displayedYears.map((y) => {
                  const points = SHORT_MONTHS_SLIDE.map((mLabel, mIdx) => {
                    const bulan = mIdx + 1;
                    const row = card.series.rows.find((r) => r.bulan === bulan);
                    const cell = row?.byYear[y];
                    const val = cell
                      ? card.indicator === 'MOM'
                        ? cell.infMom
                        : card.indicator === 'YOY'
                        ? cell.infYoy
                        : cell.infYtd
                      : null;
                    return { bulan, mLabel, val };
                  });
                  let lastValidBulan = -1;
                  points.forEach((p) => {
                    if (p.val !== null) lastValidBulan = p.bulan;
                  });
                  return {
                    year: y,
                    color: getYearColor(y, displayedYears),
                    points,
                    lastValidBulan,
                  };
                });

                const allVals = yearSeries.flatMap((ys) =>
                  ys.points.map((p) => p.val).filter((v): v is number => v !== null)
                );
                const yAxis = computeNiceYTicks(allVals);
                const ySpan = yAxis.max - yAxis.min || 1;
                const getY = (v: number) =>
                  plotBottom - ((v - yAxis.min) / ySpan) * plotH;
                const slotW = plotW / 12;
                const getX = (mIdx: number) => plotLeft + mIdx * slotW + slotW / 2;

                const quoteBoxX = plotRight + 22;
                const quoteBoxY = cardY + 38;
                const quoteBoxW = 160;
                const quoteBoxH = Math.max(170, 56 + autoQuoteLines.length * 19 + 18);

                return (
                  <g key={card.id}>
                    {/* Rounded Orange-bordered Card */}
                    <rect
                      x={cardX}
                      y={cardY}
                      width={layout.cardW}
                      height={layout.cardH}
                      rx={16}
                      ry={16}
                      fill="#ffffff"
                      stroke="#e97132"
                      strokeWidth={1.4}
                    />

                    {/* Top Overlapping Orange Pill Header */}
                    <rect
                      x={pillX}
                      y={pillY}
                      width={pillW}
                      height={pillH}
                      rx={pillH / 2}
                      ry={pillH / 2}
                      fill="#e97132"
                    />
                    <text
                      x={pillX + pillW / 2}
                      y={pillY + pillH / 2 + 1}
                      textAnchor="middle"
                      dominantBaseline="central"
                      fontSize={pillFontSize * headingScale}
                      fontWeight={800}
                      fontFamily={uiFontCss}
                    >
                      <tspan fill="#ffffff">{pillPrefix}</tspan>
                      <tspan fill="#fde047" fontStyle="italic">
                        {tagText}
                      </tspan>
                      <tspan fill="#ffffff">{pillSuffix}</tspan>
                    </text>

                    {/* Horizontal Gridlines & Y-Axis Ticks */}
                    {yAxis.ticks.map((tick) => {
                      const ty = getY(tick);
                      const isZero = Math.abs(tick) < 1e-6;
                      return (
                        <g key={`${card.id}-ytick-${tick}`}>
                          <line
                            x1={plotLeft}
                            y1={ty}
                            x2={plotRight}
                            y2={ty}
                            stroke={isZero ? '#cbd5e1' : '#e2e8f0'}
                            strokeWidth={isZero ? 1.2 : 0.9}
                          />
                          <text
                            x={plotLeft - 8}
                            y={ty}
                            textAnchor="end"
                            dominantBaseline="central"
                            fill="#475569"
                            fontSize={(isSingleCardMode ? 11.5 : 9.5) * smallScale}
                            fontWeight={500}
                            fontFamily={numFontCss}
                          >
                            {formatNumber(tick, yAxis.decimals)}
                          </text>
                        </g>
                      );
                    })}

                    {/* Hover Vertical Guide (Single Region mode) */}
                    {scopeMode === 'SINGLE_REGION' && hoveredMonth !== null && (
                      <line
                        x1={getX(hoveredMonth - 1)}
                        y1={plotTop}
                        x2={getX(hoveredMonth - 1)}
                        y2={plotBottom}
                        stroke="#94a3b8"
                        strokeDasharray="3 3"
                        strokeWidth={1}
                      />
                    )}

                    {/* X-Axis Month Labels */}
                    {SHORT_MONTHS_SLIDE.map((mLabel, mIdx) => {
                      const mx = getX(mIdx);
                      const isHov = scopeMode === 'SINGLE_REGION' && hoveredMonth === mIdx + 1;
                      return (
                        <text
                          key={`${card.id}-x-${mLabel}`}
                          x={mx}
                          y={plotBottom + (isSingleCardMode ? 18 : 14)}
                          textAnchor="middle"
                          fill={isHov ? '#0f172a' : '#475569'}
                          fontSize={(isSingleCardMode ? 11.5 : layout.cols === 2 ? 9.5 : 8.5) * smallScale}
                          fontWeight={isHov ? 700 : 500}
                          fontFamily={uiFontCss}
                        >
                          {mLabel}
                        </text>
                      );
                    })}

                    {/* Year Lines */}
                    {yearSeries.map((ys) => {
                      // Build polyline segments (split on nulls so gaps don't falsely bridge)
                      const segments: Array<Array<{ x: number; y: number; bulan: number; val: number }>> = [];
                      let curSeg: Array<{ x: number; y: number; bulan: number; val: number }> = [];
                      ys.points.forEach((p, idx) => {
                        if (p.val !== null) {
                          curSeg.push({
                            x: getX(idx),
                            y: getY(p.val),
                            bulan: p.bulan,
                            val: p.val,
                          });
                        } else if (curSeg.length > 0) {
                          segments.push(curSeg);
                          curSeg = [];
                        }
                      });
                      if (curSeg.length > 0) segments.push(curSeg);

                      const strokeW = isSingleCardMode ? 3.5 : layout.cols === 2 ? 2.6 : 2.2;

                      return (
                        <g key={`${card.id}-line-${ys.year}`}>
                          {segments.map((seg, sIdx) => {
                            if (seg.length === 1) {
                              return (
                                <circle
                                  key={`${card.id}-pt-${ys.year}-${sIdx}`}
                                  cx={seg[0].x}
                                  cy={seg[0].y}
                                  r={strokeW}
                                  fill={ys.color}
                                />
                              );
                            }
                            const d = seg
                              .map((pt, pIdx) => `${pIdx === 0 ? 'M' : 'L'} ${pt.x.toFixed(1)} ${pt.y.toFixed(1)}`)
                              .join(' ');
                            return (
                              <path
                                key={`${card.id}-path-${ys.year}-${sIdx}`}
                                d={d}
                                fill="none"
                                stroke={ys.color}
                                strokeWidth={strokeW}
                                strokeLinecap="round"
                                strokeLinejoin="round"
                              />
                            );
                          })}

                          {/* Data Dots on Hover & Optional Data Labels */}
                          {ys.points.map((p, idx) => {
                            if (p.val === null) return null;
                            const px = getX(idx);
                            const py = getY(p.val);
                            const isHov = scopeMode === 'SINGLE_REGION' && hoveredMonth === p.bulan;
                            const showLabel =
                              pointLabelMode === 'ALL' ||
                              (pointLabelMode === 'LAST' && p.bulan === ys.lastValidBulan);

                            return (
                              <g key={`${card.id}-dot-${ys.year}-${p.bulan}`}>
                                {(isHov || showLabel) && (
                                  <circle
                                    cx={px}
                                    cy={py}
                                    r={isHov ? 4.5 : 3}
                                    fill={ys.color}
                                    stroke="#ffffff"
                                    strokeWidth={1.5}
                                  />
                                )}
                                {showLabel && (
                                  <text
                                    x={px}
                                    y={py - 8}
                                    textAnchor="middle"
                                    fill={ys.color}
                                    fontSize={(isSingleCardMode ? 10 : 8.5) * smallScale}
                                    fontWeight={700}
                                    fontFamily={numFontCss}
                                  >
                                    {formatNumber(p.val, 2)}
                                  </text>
                                )}
                              </g>
                            );
                          })}
                        </g>
                      );
                    })}

                    {/* Interactive Transparent Hit Zones per Month (Single Region mode) */}
                    {scopeMode === 'SINGLE_REGION' &&
                      SHORT_MONTHS_SLIDE.map((mLabel, mIdx) => (
                        <rect
                          key={`${card.id}-hit-${mLabel}`}
                          x={plotLeft + mIdx * slotW}
                          y={plotTop}
                          width={slotW}
                          height={plotH + 22}
                          fill="transparent"
                          style={{ cursor: 'crosshair' }}
                          onMouseEnter={() => setHoveredMonth(mIdx + 1)}
                          onMouseLeave={() => setHoveredMonth(null)}
                        />
                      ))}

                    {/* Quote Box (Single Card mode) */}
                    {effectiveShowQuote && (
                      <g>
                        <rect
                          x={quoteBoxX}
                          y={quoteBoxY}
                          width={quoteBoxW}
                          height={quoteBoxH}
                          rx={16}
                          ry={16}
                          fill="#c55a11"
                        />
                        {/* White Double-Quote Mark */}
                        <text
                          x={quoteBoxX + quoteBoxW / 2}
                          y={quoteBoxY + 38}
                          textAnchor="middle"
                          fill="#ffffff"
                          fontSize={42}
                          fontWeight={900}
                          fontFamily='Georgia, serif'
                        >
                          “
                        </text>

                        {autoQuoteLines.map((line, lIdx) => (
                          <text
                            key={`ql-${lIdx}`}
                            x={quoteBoxX + quoteBoxW / 2}
                            y={quoteBoxY + 62 + lIdx * 19}
                            textAnchor="middle"
                            fontSize={12 * bodyScale}
                            fontWeight={600}
                            fontFamily={uiFontCss}
                          >
                            {line.segments.map((seg, sIdx) => (
                              <tspan
                                key={`qs-${lIdx}-${sIdx}`}
                                fill={seg.highlight ? '#fde047' : '#ffffff'}
                                fontWeight={seg.highlight ? 800 : 600}
                              >
                                {seg.text}
                              </tspan>
                            ))}
                          </text>
                        ))}
                      </g>
                    )}

                    {/* Legend */}
                    {effectiveShowQuote ? (
                      // Bottom-right stacked legend under the quote box (exact match to reference slide)
                      <g
                        transform={`translate(${quoteBoxX + 28}, ${
                          quoteBoxY + quoteBoxH + 26
                        })`}
                      >
                        {displayedYears.map((y, yIdx) => (
                          <g key={`leg-stack-${y}`} transform={`translate(0, ${yIdx * 24})`}>
                            <line
                              x1={0}
                              y1={0}
                              x2={30}
                              y2={0}
                              stroke={getYearColor(y, displayedYears)}
                              strokeWidth={3.8}
                              strokeLinecap="round"
                            />
                            <text
                              x={38}
                              y={1}
                              dominantBaseline="central"
                              fill="#334155"
                              fontSize={13 * bodyScale}
                              fontWeight={600}
                              fontFamily={uiFontCss}
                            >
                              {y}
                            </text>
                          </g>
                        ))}
                      </g>
                    ) : (
                      // Centered horizontal legend at bottom of card
                      (() => {
                        const itemW = isSingleCardMode ? 84 : 66;
                        const totalLegW = displayedYears.length * itemW;
                        const legStartX = cardX + (layout.cardW - totalLegW) / 2;
                        const legY = cardY + layout.cardH - (isSingleCardMode ? 18 : 14);
                        return (
                          <g>
                            {displayedYears.map((y, yIdx) => {
                              const ix = legStartX + yIdx * itemW;
                              return (
                                <g key={`${card.id}-leg-${y}`} transform={`translate(${ix}, ${legY})`}>
                                  <line
                                    x1={0}
                                    y1={0}
                                    x2={22}
                                    y2={0}
                                    stroke={getYearColor(y, displayedYears)}
                                    strokeWidth={3}
                                    strokeLinecap="round"
                                  />
                                  <text
                                    x={28}
                                    y={1}
                                    dominantBaseline="central"
                                    fill="#334155"
                                    fontSize={(isSingleCardMode ? 12 : 10) * smallScale}
                                    fontWeight={600}
                                    fontFamily={uiFontCss}
                                  >
                                    {y}
                                  </text>
                                </g>
                              );
                            })}
                          </g>
                        );
                      })()
                    )}
                  </g>
                );
              })}
            </svg>
          </div>
        )}
      </div>
    </section>
  );
};
