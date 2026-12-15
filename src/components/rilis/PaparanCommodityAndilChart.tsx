import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, Download, ImageDown, Search } from 'lucide-react';
import type { GlobalRilisFilter, RilisInflasiRecord } from '../../types/rilisInflasi';
import {
  getAvailablePeriods,
  getCommodityCatalog,
  getCustomCommodityTimeSeries,
  type AvailablePeriodItem,
} from '../../utils/rilisInflasiAnalytics';
import { formatFullBulanTahun } from '../../utils/rilisInflasiParser';
import { formatAndil, formatIndex, formatSignedPct } from '../../utils/formatters';
import { downloadSvgChartAsPng, exportTableToXlsx } from '../../utils/rilisExcelAndChartExport';

const SHORT_MONTHS_ID = [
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

const FULL_MONTHS_UPPER_ID = [
  'JANUARI',
  'FEBRUARI',
  'MARET',
  'APRIL',
  'MEI',
  'JUNI',
  'JULI',
  'AGUSTUS',
  'SEPTEMBER',
  'OKTOBER',
  'NOVEMBER',
  'DESEMBER',
];

type SeriesMetricMode = 'MOM' | 'YOY' | 'BOTH';
type ColorPaletteMode = 'SLIDE_GREEN' | 'BPS_ROSE';

interface PaparanCommodityAndilChartProps {
  records: RilisInflasiRecord[];
  filter: GlobalRilisFilter;
  activeRegion: string;
  activeRegionName: string;
  startSerial?: number;
  endSerial?: number;
  availablePeriods?: AvailablePeriodItem[];
  onCustomRangeChange?: (startKey: string, endKey: string) => void;
}

interface TimelineSlot {
  tahun: number;
  bulan: number;
  serial: number;
  key: string;
  shortMonth: string;
  fullLabel: string;
  ihk: number | null;
  infMom: number | null;
  andilMom: number | null;
  infYoy: number | null;
  andilYoy: number | null;
}

function toPeriodKey(tahun: number, bulan: number): string {
  return `${tahun}-${String(bulan).padStart(2, '0')}`;
}

function formatDecimal4(val: number): string {
  const fixed = val.toFixed(4);
  return fixed === '-0.0000' ? '0.0000' : fixed;
}

export const PaparanCommodityAndilChart: React.FC<PaparanCommodityAndilChartProps> = ({
  records,
  filter,
  activeRegion,
  activeRegionName,
  startSerial,
  endSerial,
  availablePeriods: propPeriods,
  onCustomRangeChange,
}) => {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const pickerRef = useRef<HTMLDivElement | null>(null);

  const catalog = useMemo(() => getCommodityCatalog(records), [records]);
  const fallbackPeriods = useMemo(() => getAvailablePeriods(records), [records]);
  const chronologicalPeriods = useMemo(
    () => [...(propPeriods ?? fallbackPeriods)].reverse(),
    [propPeriods, fallbackPeriods]
  );

  // Default commodity: Minyak Goreng if available, else top commodity
  const defaultCode = useMemo(() => {
    const minyak = catalog.find((c) => /minyak\s+goreng/i.test(c.namaKomoditas));
    if (minyak) return minyak.kodeKomoditas;
    const beras = catalog.find((c) => /\bberas\b/i.test(c.namaKomoditas));
    return beras?.kodeKomoditas ?? catalog[0]?.kodeKomoditas ?? '';
  }, [catalog]);

  const [selectedCode, setSelectedCode] = useState<string>(defaultCode);
  const [metricMode, setMetricMode] = useState<SeriesMetricMode>(
    filter.indicator === 'MOM' ? 'MOM' : 'YOY'
  );
  const [paletteMode, setPaletteMode] = useState<ColorPaletteMode>('SLIDE_GREEN');
  const [pickerOpen, setPickerOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [hoveredKey, setHoveredKey] = useState<string | null>(null);

  // Local period override when parent doesn't supply controlled callbacks
  const [localStartKey, setLocalStartKey] = useState<string>('');
  const [localEndKey, setLocalEndKey] = useState<string>('');

  useEffect(() => {
    if (!selectedCode && defaultCode) {
      setSelectedCode(defaultCode);
    } else if (selectedCode && catalog.length > 0 && !catalog.some((c) => c.kodeKomoditas === selectedCode)) {
      setSelectedCode(defaultCode);
    }
  }, [catalog, defaultCode, selectedCode]);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (pickerRef.current && !pickerRef.current.contains(e.target as Node)) {
        setPickerOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const effectiveCommodity = useMemo(
    () => catalog.find((c) => c.kodeKomoditas === selectedCode) ?? catalog[0] ?? null,
    [catalog, selectedCode]
  );

  const filteredCatalog = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return catalog.slice(0, 40);
    return catalog
      .filter(
        (c) =>
          c.namaKomoditas.toLowerCase().includes(q) ||
          c.kodeKomoditas.toLowerCase().includes(q)
      )
      .slice(0, 40);
  }, [catalog, searchQuery]);

  // Determine active start & end period serials
  const oldest = chronologicalPeriods[0];
  const newest = chronologicalPeriods[chronologicalPeriods.length - 1];

  const activeRange = useMemo(() => {
    let sSer: number;
    let eSer: number;

    if (localStartKey && localEndKey && !onCustomRangeChange) {
      const [sy, sm] = localStartKey.split('-').map(Number);
      const [ey, em] = localEndKey.split('-').map(Number);
      sSer = sy * 12 + (sm - 1);
      eSer = ey * 12 + (em - 1);
    } else if (startSerial !== undefined && endSerial !== undefined) {
      sSer = startSerial;
      eSer = endSerial;
    } else {
      const sY = oldest?.tahun ?? filter.tahun;
      const sM = oldest?.bulan ?? 1;
      const eY = newest?.tahun ?? filter.tahun;
      const eM = newest?.bulan ?? filter.bulan;
      sSer = sY * 12 + (sM - 1);
      eSer = eY * 12 + (eM - 1);
    }

    const minS = Math.min(sSer, eSer);
    const maxS = Math.max(sSer, eSer);
    const minY = Math.floor(minS / 12);
    const minM = (minS % 12) + 1;
    const maxY = Math.floor(maxS / 12);
    const maxM = (maxS % 12) + 1;

    return {
      minSerial: minS,
      maxSerial: maxS,
      startKey: toPeriodKey(minY, minM),
      endKey: toPeriodKey(maxY, maxM),
      startUpper: `${FULL_MONTHS_UPPER_ID[minM - 1]} ${minY}`,
      endUpper: `${FULL_MONTHS_UPPER_ID[maxM - 1]} ${maxY}`,
      startFull: formatFullBulanTahun(minY, minM),
      endFull: formatFullBulanTahun(maxY, maxM),
    };
  }, [
    localStartKey,
    localEndKey,
    onCustomRangeChange,
    startSerial,
    endSerial,
    oldest,
    newest,
    filter.tahun,
    filter.bulan,
  ]);

  const handleChangePeriodBounds = (nextStartKey: string, nextEndKey: string) => {
    if (onCustomRangeChange) {
      onCustomRangeChange(nextStartKey, nextEndKey);
    } else {
      setLocalStartKey(nextStartKey);
      setLocalEndKey(nextEndKey);
    }
  };

  // Fetch commodity series for activeRegion and build continuous month slots
  const timelineSlots: TimelineSlot[] = useMemo(() => {
    if (!effectiveCommodity) return [];
    const rawRows = getCustomCommodityTimeSeries(records, activeRegion, [
      effectiveCommodity.kodeKomoditas,
    ]);
    const rowByKey = new Map<string, (typeof rawRows)[number]>();
    for (const r of rawRows) {
      rowByKey.set(toPeriodKey(r.tahun, r.bulan), r);
    }

    const slots: TimelineSlot[] = [];
    const spanMonths = activeRange.maxSerial - activeRange.minSerial + 1;
    // Safety cap at 120 months (10 years)
    const safeMax = activeRange.minSerial + Math.min(spanMonths, 120) - 1;

    for (let s = activeRange.minSerial; s <= safeMax; s++) {
      const y = Math.floor(s / 12);
      const m = (s % 12) + 1;
      const key = toPeriodKey(y, m);
      const rec = rowByKey.get(key);
      slots.push({
        tahun: y,
        bulan: m,
        serial: s,
        key,
        shortMonth: SHORT_MONTHS_ID[m - 1] ?? String(m),
        fullLabel: formatFullBulanTahun(y, m),
        ihk: rec ? rec.ihk : null,
        infMom: rec ? rec.infMom : null,
        andilMom: rec ? rec.andilMom : null,
        infYoy: rec ? rec.infYoy : null,
        andilYoy: rec ? rec.andilYoy : null,
      });
    }
    return slots;
  }, [records, activeRegion, effectiveCommodity, activeRange.minSerial, activeRange.maxSerial]);

  // Group slots by year for the bottom X-axis bracket
  const yearGroups = useMemo(() => {
    const groups: Array<{ tahun: number; startIdx: number; count: number }> = [];
    for (let i = 0; i < timelineSlots.length; i++) {
      const y = timelineSlots[i].tahun;
      const prev = groups[groups.length - 1];
      if (prev && prev.tahun === y) {
        prev.count++;
      } else {
        groups.push({ tahun: y, startIdx: i, count: 1 });
      }
    }
    return groups;
  }, [timelineSlots]);

  const hasAnyData = useMemo(
    () =>
      timelineSlots.some((s) =>
        metricMode === 'MOM'
          ? s.andilMom !== null
          : metricMode === 'YOY'
          ? s.andilYoy !== null
          : s.andilMom !== null || s.andilYoy !== null
      ),
    [timelineSlots, metricMode]
  );

  const hoveredSlot = useMemo(
    () => (hoveredKey ? timelineSlots.find((s) => s.key === hoveredKey) ?? null : null),
    [timelineSlots, hoveredKey]
  );

  // Colors matching either reference slide (Green + / Red -) or BPS convention (Rose + / Emerald -)
  const posColor = paletteMode === 'SLIDE_GREEN' ? '#00a651' : '#e11d48';
  const negColor = paletteMode === 'SLIDE_GREEN' ? '#ef4444' : '#059669';
  const badgeColor = paletteMode === 'SLIDE_GREEN' ? '#00a651' : '#0f172a';
  const headerTitleColor = paletteMode === 'SLIDE_GREEN' ? '#f59e0b' : '#0f172a';

  // SVG Layout geometry
  const panels: Array<{ key: 'MOM' | 'YOY'; title: string }> =
    metricMode === 'BOTH'
      ? [
          { key: 'MOM', title: 'ANDIL INFLASI MtM' },
          { key: 'YOY', title: 'ANDIL INFLASI YoY' },
        ]
      : metricMode === 'MOM'
      ? [{ key: 'MOM', title: 'ANDIL INFLASI MtM' }]
      : [{ key: 'YOY', title: 'ANDIL INFLASI YoY' }];

  const count = Math.max(timelineSlots.length, 1);
  const slotWidth = count <= 14 ? 46 : count <= 24 ? 36 : count <= 38 ? 29 : 24;
  const barWidth = Math.max(12, Math.round(slotWidth * 0.62));
  const padLeft = 28;
  const padRight = 28;
  const minChartWidth = 860;
  const plotW = Math.max(count * slotWidth, minChartWidth - padLeft - padRight);
  const actualSlotW = plotW / count;
  const actualBarW = Math.min(26, Math.max(11, Math.round(actualSlotW * 0.62)));
  const svgW = padLeft + plotW + padRight;

  const headerH = 98;
  const panelGap = 28;
  const singlePanelChartH = panels.length === 2 ? 230 : 285;
  const xAxisH = 74; // rotated months + year bracket
  const singlePanelTotalH =
    (panels.length === 2 ? 24 : 0) + singlePanelChartH + xAxisH;
  const svgH = headerH + panels.length * singlePanelTotalH + (panels.length - 1) * panelGap + 12;

  const metricTitleLabel =
    metricMode === 'MOM'
      ? 'ANDIL INFLASI MtM'
      : metricMode === 'YOY'
      ? 'ANDIL INFLASI YoY'
      : 'ANDIL INFLASI MtM & YoY';

  const commodityDisplayName = effectiveCommodity?.namaKomoditas ?? 'Pilih Komoditas';
  const pillWidth = Math.min(Math.max(commodityDisplayName.length * 10 + 48, 180), 420);

  const handleExportExcel = () => {
    if (!effectiveCommodity) return;
    exportTableToXlsx({
      fileName: `Series_Andil_${effectiveCommodity.kodeKomoditas}_${activeRegion}_${activeRange.startKey}_${activeRange.endKey}.xlsx`,
      sheetName: 'Series_Andil',
      title: `SERIES ANDIL INFLASI MtM & YoY — ${commodityDisplayName.toUpperCase()} (${activeRegionName})`,
      subtitle: `Periode: ${activeRange.startFull} – ${activeRange.endFull}`,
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
      rows: timelineSlots.map((s) => [
        s.fullLabel,
        s.tahun,
        s.shortMonth,
        effectiveCommodity.kodeKomoditas,
        commodityDisplayName,
        s.ihk !== null ? Number(s.ihk.toFixed(2)) : null,
        s.infMom !== null ? Number(s.infMom.toFixed(2)) : null,
        s.andilMom !== null ? Number(s.andilMom.toFixed(4)) : null,
        s.infYoy !== null ? Number(s.infYoy.toFixed(2)) : null,
        s.andilYoy !== null ? Number(s.andilYoy.toFixed(4)) : null,
      ]),
    });
  };

  const handleDownloadPng = () => {
    if (!effectiveCommodity) return;
    downloadSvgChartAsPng({
      svgElement: svgRef.current,
      fileName: `Series_Andil_${metricMode}_${effectiveCommodity.kodeKomoditas}_${activeRegion}_${activeRange.startKey}_${activeRange.endKey}.png`,
      title: `${metricTitleLabel} ${commodityDisplayName}`,
      subtitle: `${activeRegionName} · ${activeRange.startFull} – ${activeRange.endFull}`,
      omitHeader: true,
    });
  };

  return (
    <section className="rounded-xl border border-slate-200 bg-white shadow-xs overflow-hidden">
      {/* Top Action & Control Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-3.5">
        <div>
          <h3 className="text-sm font-bold text-slate-900">
            Series Andil Inflasi Komoditas ({metricMode === 'MOM' ? 'MtM' : metricMode === 'YOY' ? 'YoY' : 'MtM & YoY'}) — {activeRegionName}
          </h3>
          <p className="text-xs text-slate-500">
            Visualisasi deret waktu andil komoditas per bulan lintas tahun ({activeRange.startFull} – {activeRange.endFull})
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleExportExcel}
            disabled={!hasAnyData}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Export Excel (.xlsx)</span>
          </button>
          <button
            type="button"
            onClick={handleDownloadPng}
            disabled={!hasAnyData}
            className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-bold text-white hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap"
          >
            <ImageDown className="h-3.5 w-3.5" />
            <span>Download PNG</span>
          </button>
        </div>
      </div>

      {/* Interactive Filter Toolbar: Commodity Picker + Metric Toggle + Period Range + Palette */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-slate-50/70 px-5 py-2.5">
        <div className="flex flex-wrap items-center gap-2.5">
          {/* Searchable Commodity Picker */}
          <div className="relative" ref={pickerRef}>
            <button
              type="button"
              onClick={() => setPickerOpen((o) => !o)}
              className="inline-flex items-center justify-between gap-2 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-slate-900 hover:border-slate-400 min-w-[230px] max-w-[320px]"
            >
              <span className="truncate">{commodityDisplayName}</span>
              <ChevronDown className="h-3.5 w-3.5 text-slate-500 shrink-0" />
            </button>

            {pickerOpen && (
              <div className="absolute left-0 top-full mt-1.5 z-40 w-80 rounded-xl border border-slate-200 bg-white shadow-lg overflow-hidden">
                <div className="p-2 border-b border-slate-100">
                  <div className="relative">
                    <Search className="h-3.5 w-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      autoFocus
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Cari nama atau kode komoditas..."
                      className="w-full rounded-lg border border-slate-200 bg-slate-50 pl-8 pr-3 py-1.5 text-xs text-slate-900 focus:border-slate-900 focus:bg-white focus:outline-none"
                    />
                  </div>
                </div>
                <div className="max-h-64 overflow-y-auto divide-y divide-slate-100">
                  {filteredCatalog.length === 0 ? (
                    <div className="px-3 py-4 text-center text-xs text-slate-400">
                      Komoditas tidak ditemukan
                    </div>
                  ) : (
                    filteredCatalog.map((c) => {
                      const isSel = c.kodeKomoditas === effectiveCommodity?.kodeKomoditas;
                      return (
                        <button
                          key={c.kodeKomoditas}
                          type="button"
                          onClick={() => {
                            setSelectedCode(c.kodeKomoditas);
                            setPickerOpen(false);
                            setSearchQuery('');
                          }}
                          className={`w-full px-3 py-2 text-left text-xs flex items-center justify-between gap-2 hover:bg-slate-50 ${
                            isSel ? 'bg-sky-50/80 font-bold text-slate-900' : 'text-slate-700'
                          }`}
                        >
                          <div className="min-w-0">
                            <div className="truncate">{c.namaKomoditas}</div>
                            <div className="text-[10px] font-mono text-slate-400">
                              {c.kodeKomoditas}
                            </div>
                          </div>
                          {isSel && <Check className="h-3.5 w-3.5 text-sky-600 shrink-0" />}
                        </button>
                      );
                    })
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Metric Toggle: MtM / YoY / Keduanya */}
          <div className="inline-flex items-center rounded-lg border border-slate-200 bg-white p-0.5">
            {(
              [
                { id: 'MOM', label: 'Andil MtM' },
                { id: 'YOY', label: 'Andil YoY' },
                { id: 'BOTH', label: 'MtM & YoY' },
              ] as const
            ).map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => setMetricMode(m.id)}
                className={`rounded-md px-2.5 py-1 text-xs font-bold transition-colors whitespace-nowrap ${
                  metricMode === m.id
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>

          {/* Color Scheme Toggle */}
          <div className="inline-flex items-center rounded-lg border border-slate-200 bg-white p-0.5">
            <button
              type="button"
              onClick={() => setPaletteMode('SLIDE_GREEN')}
              title="Warna seperti slide paparan: Hijau (+), Merah (-)"
              className={`rounded-md px-2.5 py-1 text-[11px] font-semibold transition-colors whitespace-nowrap ${
                paletteMode === 'SLIDE_GREEN'
                  ? 'bg-emerald-600 text-white'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Hijau (+) / Merah (-)
            </button>
            <button
              type="button"
              onClick={() => setPaletteMode('BPS_ROSE')}
              title="Konvensi BPS: Merah inflasi (+), Hijau deflasi (-)"
              className={`rounded-md px-2.5 py-1 text-[11px] font-semibold transition-colors whitespace-nowrap ${
                paletteMode === 'BPS_ROSE'
                  ? 'bg-rose-600 text-white'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Merah (+) / Hijau (-)
            </button>
          </div>
        </div>

        {/* Direct Custom Period Controls inside the Chart */}
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[11px] font-semibold text-slate-500">Periode:</span>
          <select
            aria-label="Periode Awal Series Komoditas"
            value={activeRange.startKey}
            onChange={(e) => handleChangePeriodBounds(e.target.value, activeRange.endKey)}
            className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-900 focus:border-slate-900 focus:outline-none"
          >
            {chronologicalPeriods.map((p) => {
              const k = toPeriodKey(p.tahun, p.bulan);
              return (
                <option key={`cs-start-${k}`} value={k}>
                  {formatFullBulanTahun(p.tahun, p.bulan)}
                </option>
              );
            })}
          </select>
          <span className="text-xs text-slate-400">–</span>
          <select
            aria-label="Periode Akhir Series Komoditas"
            value={activeRange.endKey}
            onChange={(e) => handleChangePeriodBounds(activeRange.startKey, e.target.value)}
            className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-900 focus:border-slate-900 focus:outline-none"
          >
            {chronologicalPeriods.map((p) => {
              const k = toPeriodKey(p.tahun, p.bulan);
              return (
                <option key={`cs-end-${k}`} value={k}>
                  {formatFullBulanTahun(p.tahun, p.bulan)}
                </option>
              );
            })}
          </select>
        </div>
      </div>

      {/* Main SVG Chart Canvas */}
      <div className="p-5">
        {!effectiveCommodity || timelineSlots.length === 0 || !hasAnyData ? (
          <div className="py-14 text-center text-xs text-slate-500">
            Data series untuk komoditas <strong>{commodityDisplayName}</strong> belum tersedia pada rentang periode dan wilayah ini.
          </div>
        ) : (
          <div className="relative overflow-x-auto pb-2">
            {/* Floating Hover Detail Bar */}
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-50 border border-slate-200/80 px-3 py-1.5 text-xs min-h-[34px]">
              {hoveredSlot ? (
                <div className="flex flex-wrap items-center gap-x-5 gap-y-1">
                  <span className="font-bold text-slate-900">{hoveredSlot.fullLabel}</span>
                  <span className="text-slate-600">
                    IHK:{' '}
                    <strong className="font-mono text-slate-900">
                      {hoveredSlot.ihk !== null ? formatIndex(hoveredSlot.ihk, 2) : '—'}
                    </strong>
                  </span>
                  <span className="text-slate-600">
                    MtM:{' '}
                    <strong className="font-mono text-slate-900">
                      {hoveredSlot.infMom !== null ? formatSignedPct(hoveredSlot.infMom, 2) : '—'}
                    </strong>{' '}
                    (Andil:{' '}
                    <strong
                      className={`font-mono ${
                        (hoveredSlot.andilMom ?? 0) > 0
                          ? paletteMode === 'SLIDE_GREEN'
                            ? 'text-emerald-600'
                            : 'text-rose-600'
                          : (hoveredSlot.andilMom ?? 0) < 0
                          ? paletteMode === 'SLIDE_GREEN'
                            ? 'text-rose-600'
                            : 'text-emerald-600'
                          : 'text-slate-700'
                      }`}
                    >
                      {hoveredSlot.andilMom !== null ? formatAndil(hoveredSlot.andilMom, 4) : '—'}
                    </strong>
                    )
                  </span>
                  <span className="text-slate-600">
                    YoY:{' '}
                    <strong className="font-mono text-slate-900">
                      {hoveredSlot.infYoy !== null ? formatSignedPct(hoveredSlot.infYoy, 2) : '—'}
                    </strong>{' '}
                    (Andil:{' '}
                    <strong
                      className={`font-mono ${
                        (hoveredSlot.andilYoy ?? 0) > 0
                          ? paletteMode === 'SLIDE_GREEN'
                            ? 'text-emerald-600'
                            : 'text-rose-600'
                          : (hoveredSlot.andilYoy ?? 0) < 0
                          ? paletteMode === 'SLIDE_GREEN'
                            ? 'text-rose-600'
                            : 'text-emerald-600'
                          : 'text-slate-700'
                      }`}
                    >
                      {hoveredSlot.andilYoy !== null ? formatAndil(hoveredSlot.andilYoy, 4) : '—'}
                    </strong>
                    )
                  </span>
                </div>
              ) : (
                <span className="text-slate-500">
                  Arahkan kursor ke batang grafik untuk melihat rincian IHK, Inflasi, dan Andil MtM/YoY ·{' '}
                  <strong>{timelineSlots.length} bulan</strong> ({activeRange.startFull} – {activeRange.endFull})
                </span>
              )}
            </div>

            <svg
              ref={svgRef}
              viewBox={`0 0 ${svgW} ${svgH}`}
              width={svgW}
              height={svgH}
              className="mx-auto block bg-white select-none"
              style={{ maxWidth: '100%', height: 'auto' }}
            >
              {/* Slide-ready Header inside SVG */}
              <text
                x={padLeft}
                y={26}
                fill={headerTitleColor}
                fontSize={17}
                fontWeight={800}
                fontFamily='"Plus Jakarta Sans", -apple-system, BlinkMacSystemFont, sans-serif'
                letterSpacing="0.02em"
              >
                {`${metricTitleLabel} SELAMA ${activeRange.startUpper} - ${activeRange.endUpper}`}
              </text>

              {/* Commodity Pill Badge + Region Subtitle */}
              <g transform={`translate(${padLeft}, 42)`}>
                <rect
                  x={0}
                  y={0}
                  width={pillWidth}
                  height={34}
                  rx={17}
                  ry={17}
                  fill={badgeColor}
                />
                <circle cx={19} cy={17} r={11} fill="#facc15" />
                <text
                  x={19}
                  y={21}
                  textAnchor="middle"
                  fill="#0f172a"
                  fontSize={11}
                  fontWeight={800}
                  fontFamily='"Plus Jakarta Sans", sans-serif'
                >
                  ●
                </text>
                <text
                  x={40}
                  y={22}
                  fill="#ffffff"
                  fontSize={13.5}
                  fontWeight={700}
                  fontFamily='"Plus Jakarta Sans", -apple-system, BlinkMacSystemFont, sans-serif'
                >
                  {commodityDisplayName}
                </text>

                <text
                  x={pillWidth + 16}
                  y={21}
                  fill="#64748b"
                  fontSize={11.5}
                  fontWeight={600}
                  fontFamily='"Plus Jakarta Sans", -apple-system, BlinkMacSystemFont, sans-serif'
                >
                  {`${activeRegionName} · ${effectiveCommodity.kodeKomoditas}`}
                </text>
              </g>

              {/* Render 1 or 2 Bar Chart Panels (MtM / YoY) */}
              {panels.map((panel, pIdx) => {
                const panelTop = headerH + pIdx * (singlePanelTotalH + panelGap);
                const panelTitleOffset = panels.length === 2 ? 22 : 0;
                const chartTop = panelTop + panelTitleOffset;

                const values = timelineSlots.map((s) =>
                  panel.key === 'MOM' ? s.andilMom : s.andilYoy
                );
                const numericVals = values.filter((v): v is number => v !== null);
                const maxPos = Math.max(0, ...numericVals);
                const minNeg = Math.min(0, ...numericVals);

                const topLabelPad = maxPos > 0 ? 52 : 16;
                const bottomLabelPad = minNeg < 0 ? 56 : 16;
                const availBarSpace = Math.max(
                  60,
                  singlePanelChartH - topLabelPad - bottomLabelPad
                );

                const totalSpan = maxPos - minNeg || 0.01;
                const posHeight =
                  maxPos > 0 ? Math.max(24, (maxPos / totalSpan) * availBarSpace) : 0;
                const negHeight =
                  minNeg < 0 ? Math.max(24, (Math.abs(minNeg) / totalSpan) * availBarSpace) : 0;

                // Ensure posHeight + negHeight fits inside availBarSpace
                const scaleFactor =
                  posHeight + negHeight > availBarSpace
                    ? availBarSpace / (posHeight + negHeight)
                    : 1;
                const finalPosH = posHeight * scaleFactor;
                const finalNegH = negHeight * scaleFactor;

                const zeroY = chartTop + topLabelPad + finalPosH;
                const axisBottomY = chartTop + singlePanelChartH;

                return (
                  <g key={panel.key}>
                    {panels.length === 2 && (
                      <text
                        x={padLeft}
                        y={panelTop + 14}
                        fill="#0f172a"
                        fontSize={12.5}
                        fontWeight={800}
                        fontFamily='"Plus Jakarta Sans", sans-serif'
                      >
                        {panel.title}
                      </text>
                    )}

                    {/* Subtle Zero Baseline */}
                    <line
                      x1={padLeft}
                      y1={zeroY}
                      x2={padLeft + plotW}
                      y2={zeroY}
                      stroke="#e2e8f0"
                      strokeWidth={1}
                    />

                    {/* Bars & Rotated 4-Decimal Value Labels */}
                    {timelineSlots.map((slot, idx) => {
                      const val = panel.key === 'MOM' ? slot.andilMom : slot.andilYoy;
                      const cx = padLeft + idx * actualSlotW + actualSlotW / 2;
                      const bx = cx - actualBarW / 2;
                      const isHovered = hoveredKey === slot.key;

                      if (val === null) {
                        return (
                          <g
                            key={`${panel.key}-${slot.key}`}
                            onMouseEnter={() => setHoveredKey(slot.key)}
                            onMouseLeave={() => setHoveredKey(null)}
                            style={{ cursor: 'pointer' }}
                          >
                            <rect
                              x={padLeft + idx * actualSlotW}
                              y={chartTop}
                              width={actualSlotW}
                              height={singlePanelChartH + xAxisH}
                              fill="transparent"
                            />
                          </g>
                        );
                      }

                      const isPositive = val >= 0;
                      const barColor = isPositive ? posColor : negColor;
                      const rawH = isPositive
                        ? maxPos > 0
                          ? (val / maxPos) * finalPosH
                          : 0
                        : minNeg < 0
                        ? (Math.abs(val) / Math.abs(minNeg)) * finalNegH
                        : 0;
                      const barH = Math.abs(val) < 1e-7 ? 1 : Math.max(2, rawH);
                      const barY = isPositive ? zeroY - barH : zeroY;

                      const labelText = formatDecimal4(val);
                      const labelX = cx;
                      const labelY = isPositive ? barY - 6 : barY + barH + 6;

                      return (
                        <g
                          key={`${panel.key}-${slot.key}`}
                          onMouseEnter={() => setHoveredKey(slot.key)}
                          onMouseLeave={() => setHoveredKey(null)}
                          style={{ cursor: 'pointer' }}
                        >
                          {/* Full-column hover highlight */}
                          <rect
                            x={padLeft + idx * actualSlotW}
                            y={chartTop}
                            width={actualSlotW}
                            height={singlePanelChartH + xAxisH}
                            fill={isHovered ? '#f1f5f9' : 'transparent'}
                            opacity={isHovered ? 0.65 : 1}
                          />

                          {/* Bar */}
                          <rect
                            x={bx}
                            y={barY}
                            width={actualBarW}
                            height={barH}
                            fill={barColor}
                            opacity={isHovered ? 0.85 : 1}
                            rx={1}
                          />

                          {/* Rotated -90deg value label */}
                          <text
                            x={labelX}
                            y={labelY}
                            transform={`rotate(-90 ${labelX} ${labelY})`}
                            textAnchor={isPositive ? 'start' : 'end'}
                            dominantBaseline="central"
                            fill="#0f172a"
                            fontSize={actualSlotW < 26 ? 9.5 : 10.5}
                            fontWeight={600}
                            fontFamily='"Plus Jakarta Sans", -apple-system, sans-serif'
                          >
                            {labelText}
                          </text>
                        </g>
                      );
                    })}

                    {/* Excel-style Two-Level X-Axis (Rotated Months + Grouped Year Brackets) */}
                    <line
                      x1={padLeft}
                      y1={axisBottomY}
                      x2={padLeft + plotW}
                      y2={axisBottomY}
                      stroke="#cbd5e1"
                      strokeWidth={1.1}
                    />

                    {/* Vertical Month Labels */}
                    {timelineSlots.map((slot, idx) => {
                      const cx = padLeft + idx * actualSlotW + actualSlotW / 2;
                      const my = axisBottomY + 20;
                      return (
                        <text
                          key={`m-${panel.key}-${slot.key}`}
                          x={cx}
                          y={my}
                          transform={`rotate(-90 ${cx} ${my})`}
                          textAnchor="middle"
                          dominantBaseline="central"
                          fill="#334155"
                          fontSize={10.5}
                          fontWeight={500}
                          fontFamily='"Plus Jakarta Sans", sans-serif'
                        >
                          {slot.shortMonth}
                        </text>
                      );
                    })}

                    {/* Year Bracket Dividers & Labels */}
                    {yearGroups.map((yg, gIdx) => {
                      const gxStart = padLeft + yg.startIdx * actualSlotW;
                      const gxEnd = padLeft + (yg.startIdx + yg.count) * actualSlotW;
                      const gCenter = (gxStart + gxEnd) / 2;
                      return (
                        <g key={`yg-${panel.key}-${yg.tahun}`}>
                          {/* Left boundary tick */}
                          <line
                            x1={gxStart}
                            y1={axisBottomY}
                            x2={gxStart}
                            y2={axisBottomY + 64}
                            stroke="#cbd5e1"
                            strokeWidth={1}
                          />
                          {/* Rightmost boundary tick on last year */}
                          {gIdx === yearGroups.length - 1 && (
                            <line
                              x1={gxEnd}
                              y1={axisBottomY}
                              x2={gxEnd}
                              y2={axisBottomY + 64}
                              stroke="#cbd5e1"
                              strokeWidth={1}
                            />
                          )}
                          {/* Year label */}
                          <text
                            x={gCenter}
                            y={axisBottomY + 52}
                            textAnchor="middle"
                            fill="#1e293b"
                            fontSize={11}
                            fontWeight={600}
                            fontFamily='"Plus Jakarta Sans", sans-serif'
                          >
                            {yg.tahun}
                          </text>
                        </g>
                      );
                    })}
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
