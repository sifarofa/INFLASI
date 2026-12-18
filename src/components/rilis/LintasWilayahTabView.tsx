import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Download,
  ImageDown,
  Palette,
  RotateCcw,
  Search,
  SlidersHorizontal,
} from 'lucide-react';
import type {
  GlobalRilisFilter,
  RilisExtendedIndicator,
  RilisInflasiRecord,
} from '../../types/rilisInflasi';
import {
  detectTop20SbhCommodities,
  getAndilByIndicator,
  getCommodityCatalog,
  getInfByIndicator,
  getJejer20SbhMatrix,
  getJejerAnchored20Matrix,
  getKabKotaTop10,
  getKalbarRegionsInDatabase,
  getRilisIndicatorLabel,
  type JejerAnchoredColumn,
  type JejerAnchoredRow,
  type JejerSbhRow,
} from '../../utils/rilisInflasiAnalytics';
import { formatFullBulanTahun, KALBAR_PROVINCE_CODE } from '../../utils/rilisInflasiParser';
import { formatAndil, formatNumber, formatSignedPct } from '../../utils/formatters';
import {
  downloadPaparanMultiIndicatorPng,
  downloadStructuredTableAsPng,
  exportPaparanMultiIndicatorXlsx,
  exportTableToXlsx,
  getContrastTextColor,
  getKelompokHighlight,
  KELOMPOK_HIGHLIGHT_LIST,
  type PaparanDirectionDisplay,
  type PaparanIndicatorBlock,
  type PaparanSideItem,
  type PngTableCell,
} from '../../utils/rilisExcelAndChartExport';
import { SbhTop20Modal } from './SbhTop20Modal';
import { useRilisAppearance } from './RilisAppearanceContext';

type LintasSubTab = 'top10' | 'jejer' | 'sbh20';
type JejerCategoryFilter = 'ALL' | 'INFLASI' | 'DEFLASI';
type PaparanPresetId = 'YOY_MOM' | 'ALL_3' | 'YOY' | 'MOM' | 'YTD';
type MetricDisplayMode = 'ANDIL' | 'INFLASI' | 'BOTH';
type TopLimitOption = 5 | 10 | 20 | 50 | 'ALL';
type SortConfig = { key: string; dir: 'asc' | 'desc' } | null;



function getNormalizedKelompokKode(kelompokKode?: string, kodeKomoditas?: string): string {
  const raw = (kelompokKode ?? '').trim();
  if (raw && raw !== '0') return raw.padStart(2, '0').slice(0, 2);
  if (kodeKomoditas && kodeKomoditas.length >= 2) return kodeKomoditas.slice(0, 2);
  return '';
}

const DIRECTION_OPTIONS: Array<{ id: PaparanDirectionDisplay; label: string }> = [
  { id: 'BOTH', label: 'Keduanya' },
  { id: 'PENDORONG', label: 'Pendorong Saja' },
  { id: 'PENAHAN', label: 'Penahan Saja' },
];

const PAPARAN_PRESETS: Array<{
  id: PaparanPresetId;
  label: string;
  indicators: RilisExtendedIndicator[];
}> = [
  { id: 'YOY_MOM', label: 'YoY & MtM', indicators: ['YOY', 'MOM'] },
  { id: 'ALL_3', label: 'MtM · YtD · YoY', indicators: ['YOY', 'MOM', 'YTD'] },
  { id: 'YOY', label: 'YoY', indicators: ['YOY'] },
  { id: 'MOM', label: 'MtM', indicators: ['MOM'] },
  { id: 'YTD', label: 'YtD', indicators: ['YTD'] },
];

const PAPARAN_BANNER_CONFIG: Record<
  RilisExtendedIndicator,
  {
    suffix: string;
    bgColor: string;
    textColor: string;
    className: string;
  }
> = {
  YOY: {
    suffix: 'yoy',
    bgColor: '#548235',
    textColor: '#ffffff',
    className: 'bg-[#548235] text-white',
  },
  MOM: {
    suffix: 'mtm',
    bgColor: '#a9d08e',
    textColor: '#0f172a',
    className: 'bg-[#a9d08e] text-slate-900',
  },
  YTD: {
    suffix: 'ytd',
    bgColor: '#9dc3e6',
    textColor: '#0f172a',
    className: 'bg-[#9dc3e6] text-slate-900',
  },
};

function formatPaparanRegionName(raw: string): string {
  const expanded = raw
    .trim()
    .replace(/^PROV\.?\s+/i, 'Provinsi ')
    .replace(/^KAB\.?\s+/i, 'Kabupaten ')
    .replace(/^KOTA\s+/i, 'Kota ');
  return expanded
    .split(/\s+/)
    .map((word) => {
      if (!word) return '';
      return word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
    })
    .join(' ');
}

const LIMIT_OPTIONS: Array<{ value: TopLimitOption; label: string }> = [
  { value: 5, label: '5' },
  { value: 10, label: '10' },
  { value: 20, label: '20' },
  { value: 50, label: '50' },
  { value: 'ALL', label: 'Semua' },
];

const INDICATOR_OPTIONS: Array<{ value: RilisExtendedIndicator; label: string }> = [
  { value: 'MOM', label: 'MtM' },
  { value: 'YTD', label: 'YtD' },
  { value: 'YOY', label: 'YoY' },
];

const METRIC_OPTIONS: Array<{ value: MetricDisplayMode; label: string }> = [
  { value: 'ANDIL', label: 'Andil Saja' },
  { value: 'INFLASI', label: 'Inflasi Saja' },
  { value: 'BOTH', label: 'Keduanya' },
];

function toggleColumnSort(
  current: SortConfig,
  key: string,
  defaultDir: 'asc' | 'desc'
): SortConfig {
  if (!current || current.key !== key) return { key, dir: defaultDir };
  if (current.dir === defaultDir) {
    return { key, dir: defaultDir === 'asc' ? 'desc' : 'asc' };
  }
  return null;
}

function getLimitLabel(limit: TopLimitOption): string {
  return limit === 'ALL' ? 'Semua' : `Top ${limit}`;
}

function getFilteredSortedJejerRows(
  matrix: {
    deflationRows: JejerAnchoredRow[];
    inflationRows: JejerAnchoredRow[];
  },
  categoryFilter: JejerCategoryFilter,
  sortConfig: SortConfig,
  metricMode: MetricDisplayMode
): JejerAnchoredRow[] {
  const base =
    categoryFilter === 'DEFLASI'
      ? [...matrix.deflationRows]
      : categoryFilter === 'INFLASI'
      ? [...matrix.inflationRows]
      : [...matrix.deflationRows, ...matrix.inflationRows];

  if (!sortConfig) return base;

  return [...base].sort((a, b) => {
    if (sortConfig.key === 'kode') {
      return sortConfig.dir === 'asc'
        ? a.kodeKomoditas.localeCompare(b.kodeKomoditas)
        : b.kodeKomoditas.localeCompare(a.kodeKomoditas);
    }
    if (sortConfig.key === 'nama') {
      return sortConfig.dir === 'asc'
        ? a.namaKomoditas.localeCompare(b.namaKomoditas)
        : b.namaKomoditas.localeCompare(a.namaKomoditas);
    }
    if (sortConfig.key.startsWith('region:')) {
      const regCode = sortConfig.key.slice('region:'.length);
      const cellA = a.cells[regCode];
      const cellB = b.cells[regCode];
      const va = cellA ? (metricMode === 'INFLASI' ? cellA.inflasi : cellA.andil) : null;
      const vb = cellB ? (metricMode === 'INFLASI' ? cellB.inflasi : cellB.andil) : null;
      if (va === null && vb === null) return 0;
      if (va === null) return 1;
      if (vb === null) return -1;
      return sortConfig.dir === 'asc' ? va - vb : vb - va;
    }
    return 0;
  });
}

interface LintasWilayahTabViewProps {
  records: RilisInflasiRecord[];
  filter: GlobalRilisFilter;
  lockedSbhCodes: string[];
  onSaveLockedSbhCodes: (codes: string[]) => Promise<void>;
}

export const LintasWilayahTabView: React.FC<LintasWilayahTabViewProps> = ({
  records,
  filter,
  lockedSbhCodes,
  onSaveLockedSbhCodes,
}) => {
  const { config, exportAppearance, openCustomizer } = useRilisAppearance();
  const [activeSubTab, setActiveSubTab] = useState<LintasSubTab>('top10');

  // Sub-tab 1: Pendorong & Penahan per Wilayah
  const [paparanPreset, setPaparanPreset] = useState<PaparanPresetId>('YOY_MOM');
  const [directionDisplay, setDirectionDisplay] = useState<PaparanDirectionDisplay>('BOTH');
  const [topLimit, setTopLimit] = useState<TopLimitOption>(10);
  const [topMetricDisplay, setTopMetricDisplay] = useState<MetricDisplayMode>('ANDIL');
  const [highlightKelompok, setHighlightKelompok] = useState<boolean>(true);
  const [topSearch, setTopSearch] = useState<string>('');

  // Sub-tab 2: Tabel Jejer Komoditas
  const [jejerLimit, setJejerLimit] = useState<TopLimitOption>(10);
  const [jejerIndicator, setJejerIndicator] = useState<RilisExtendedIndicator>(filter.indicator);
  const [jejerMetric, setJejerMetric] = useState<MetricDisplayMode>('ANDIL');
  const [jejerCategoryFilter, setJejerCategoryFilter] = useState<JejerCategoryFilter>('ALL');
  const [jejerSort, setJejerSort] = useState<Record<RilisExtendedIndicator, SortConfig>>({
    MOM: null,
    YTD: null,
    YOY: null,
  });

  // Sub-tab 3: Tabel Jejer 20 Komoditas SBH
  const [sbhIndicator, setSbhIndicator] = useState<RilisExtendedIndicator>(filter.indicator);
  const [sbhMetric, setSbhMetric] = useState<MetricDisplayMode>('ANDIL');
  const [sbhCategoryFilter, setSbhCategoryFilter] = useState<JejerCategoryFilter>('ALL');
  const [sbhSort, setSbhSort] = useState<SortConfig>(null);
  const [sbhModalOpen, setSbhModalOpen] = useState(false);

  // Keep local indicators synchronized when user changes the global MtM/YoY toggle
  useEffect(() => {
    setJejerIndicator(filter.indicator);
    setSbhIndicator(filter.indicator);
  }, [filter.indicator]);

  const regions = useMemo(() => getKalbarRegionsInDatabase(records), [records]);
  const activeTop10Region = useMemo(() => {
    if (regions.some((r) => r.kodeKota === filter.wilayah)) return filter.wilayah;
    const ptk = regions.find((r) => r.kodeKota === '6171');
    return ptk?.kodeKota ?? regions[0]?.kodeKota ?? KALBAR_PROVINCE_CODE;
  }, [regions, filter.wilayah]);

  const activeProvinsi = KALBAR_PROVINCE_CODE;
  const periodLabel = formatFullBulanTahun(filter.tahun, filter.bulan);
  const jejerIndicatorLabel = getRilisIndicatorLabel(jejerIndicator);
  const sbhIndicatorLabel = getRilisIndicatorLabel(sbhIndicator);

  const activeTop10RegionName =
    regions.find((r) => r.kodeKota === activeTop10Region)?.namaKota ?? activeTop10Region;
  const displayPaparanRegionName = useMemo(
    () => formatPaparanRegionName(activeTop10RegionName),
    [activeTop10RegionName]
  );
  const activeProvName = 'KALIMANTAN BARAT';

  // --- Sub-tab 1 computed data ---
  const normalizedSearch = topSearch.trim().toLowerCase();

  const activePresetMeta = useMemo(
    () => PAPARAN_PRESETS.find((p) => p.id === paparanPreset) ?? PAPARAN_PRESETS[0],
    [paparanPreset]
  );

  const showPendorongSide =
    directionDisplay === 'BOTH' || directionDisplay === 'PENDORONG';
  const showPenahanSide =
    directionDisplay === 'BOTH' || directionDisplay === 'PENAHAN';

  const paparanBlocks: PaparanIndicatorBlock[] = useMemo(() => {
    const mapRecordToSideItem = (
      r: RilisInflasiRecord,
      idx: number,
      ind: RilisExtendedIndicator
    ): PaparanSideItem => {
      const infVal = getInfByIndicator(r, ind);
      const andilVal = getAndilByIndicator(r, ind);
      return {
        rank: idx + 1,
        namaKomoditas: r.namaKomoditas,
        kelompokKode: getNormalizedKelompokKode(r.kelompokKode, r.kodeKomoditas),
        kelompokNama: r.kelompokNama,
        infText: formatSignedPct(infVal, 2),
        infNum: infVal,
        andilText: formatAndil(andilVal, 4),
        andilNum: andilVal,
      };
    };

    const matchesSearch = (r: RilisInflasiRecord) =>
      !normalizedSearch ||
      r.namaKomoditas.toLowerCase().includes(normalizedSearch) ||
      r.kodeKomoditas.toLowerCase().includes(normalizedSearch) ||
      r.kelompokNama.toLowerCase().includes(normalizedSearch);

    return activePresetMeta.indicators.map((ind) => {
      const data = getKabKotaTop10(
        records,
        filter.tahun,
        filter.bulan,
        activeTop10Region,
        ind,
        topLimit
      );
      const cfg = PAPARAN_BANNER_CONFIG[ind];
      const pendorong = data.topInflation
        .filter(matchesSearch)
        .map((r, idx) => mapRecordToSideItem(r, idx, ind));
      const penahan = data.topDeflation
        .filter(matchesSearch)
        .map((r, idx) => mapRecordToSideItem(r, idx, ind));

      return {
        indicatorKey: ind,
        bannerLabel: `${displayPaparanRegionName} (${cfg.suffix})`,
        bannerBgColor: cfg.bgColor,
        bannerTextColor: cfg.textColor,
        pendorong,
        penahan,
      };
    });
  }, [
    activePresetMeta,
    records,
    filter.tahun,
    filter.bulan,
    activeTop10Region,
    topLimit,
    normalizedSearch,
    displayPaparanRegionName,
  ]);

  const paparanRowCount = useMemo(() => {
    let maxLen = 0;
    paparanBlocks.forEach((b) => {
      if (showPendorongSide && b.pendorong.length > maxLen) maxLen = b.pendorong.length;
      if (showPenahanSide && b.penahan.length > maxLen) maxLen = b.penahan.length;
    });
    return maxLen;
  }, [paparanBlocks, showPendorongSide, showPenahanSide]);

  const usedPaparanKelompokList = useMemo(() => {
    const used = new Set<string>();
    paparanBlocks.forEach((b) => {
      if (showPendorongSide) {
        b.pendorong.forEach((it) => {
          if (it.kelompokKode) used.add(it.kelompokKode);
        });
      }
      if (showPenahanSide) {
        b.penahan.forEach((it) => {
          if (it.kelompokKode) used.add(it.kelompokKode);
        });
      }
    });
    return KELOMPOK_HIGHLIGHT_LIST.filter((k) => used.has(k.kode));
  }, [paparanBlocks, showPendorongSide, showPenahanSide]);

  // --- Sub-tab 2 computed data ---
  const jejerMatrix = useMemo(
    () =>
      getJejerAnchored20Matrix(
        records,
        filter.tahun,
        filter.bulan,
        jejerIndicator,
        jejerLimit
      ),
    [records, filter.tahun, filter.bulan, jejerIndicator, jejerLimit]
  );

  const currentJejerSort = jejerSort[jejerIndicator];
  const displayJejerRows = useMemo(
    () =>
      getFilteredSortedJejerRows(
        jejerMatrix,
        jejerCategoryFilter,
        currentJejerSort,
        jejerMetric
      ),
    [jejerMatrix, jejerCategoryFilter, currentJejerSort, jejerMetric]
  );

  const showSplitBoundary =
    jejerCategoryFilter === 'ALL' &&
    currentJejerSort === null &&
    jejerMatrix.deflationRows.length > 0 &&
    jejerMatrix.inflationRows.length > 0;
  const firstInfIdx = jejerMatrix.deflationRows.length;

  // --- Sub-tab 3 computed data ---
  const catalog = useMemo(() => getCommodityCatalog(records), [records]);
  const top20Sbh = useMemo(
    () => detectTop20SbhCommodities(records, lockedSbhCodes),
    [records, lockedSbhCodes]
  );

  const jejer20Sbh = useMemo(
    () =>
      getJejer20SbhMatrix(
        records,
        filter.tahun,
        filter.bulan,
        activeProvinsi,
        sbhIndicator,
        top20Sbh.items
      ),
    [records, filter.tahun, filter.bulan, activeProvinsi, sbhIndicator, top20Sbh.items]
  );

  const filteredSortedSbhRows: JejerSbhRow[] = useMemo(() => {
    const anchorCol =
      jejer20Sbh.columns.find((c) => c.kodeKota === KALBAR_PROVINCE_CODE)?.kodeKota ??
      jejer20Sbh.columns[0]?.kodeKota ??
      KALBAR_PROVINCE_CODE;

    const filtered = jejer20Sbh.rows.filter((row) => {
      if (sbhCategoryFilter === 'ALL') return true;
      const val = row.cells[anchorCol]?.andil ?? null;
      if (val === null) return false;
      return sbhCategoryFilter === 'INFLASI' ? val > 1e-6 : val < -1e-6;
    });

    if (!sbhSort) return filtered;

    return [...filtered].sort((a, b) => {
      if (sbhSort.key === 'nama') {
        return sbhSort.dir === 'asc'
          ? a.commodity.namaKomoditas.localeCompare(b.commodity.namaKomoditas)
          : b.commodity.namaKomoditas.localeCompare(a.commodity.namaKomoditas);
      }
      if (sbhSort.key.startsWith('region:')) {
        const regCode = sbhSort.key.slice('region:'.length);
        const cellA = a.cells[regCode];
        const cellB = b.cells[regCode];
        const va = cellA ? (sbhMetric === 'INFLASI' ? cellA.inflasi : cellA.andil) : null;
        const vb = cellB ? (sbhMetric === 'INFLASI' ? cellB.inflasi : cellB.andil) : null;
        if (va === null && vb === null) return 0;
        if (va === null) return 1;
        if (vb === null) return -1;
        return sbhSort.dir === 'asc' ? va - vb : vb - va;
      }
      return 0;
    });
  }, [jejer20Sbh.rows, jejer20Sbh.columns, sbhCategoryFilter, sbhSort, sbhMetric]);

  // --- Exports: Sub-tab 1 ---
  const handleExportKabTopN = () => {
    const limitTag = topLimit === 'ALL' ? 'Semua' : `Top${topLimit}`;
    const dirLabel =
      directionDisplay === 'PENDORONG'
        ? 'Pendorong'
        : directionDisplay === 'PENAHAN'
        ? 'Penahan'
        : 'Pendorong & Penahan';

    exportPaparanMultiIndicatorXlsx({
      fileName: `${dirLabel.replace(/\s+/g, '_')}_${limitTag}_${paparanPreset}_${activeTop10Region}_${filter.tahun}_${filter.bulan}.xlsx`,
      sheetName: 'Pendorong_Penahan',
      title: `${getLimitLabel(topLimit).toUpperCase()} KOMODITAS ${dirLabel.toUpperCase()} INFLASI — ${displayPaparanRegionName.toUpperCase()}`,
      subtitle: `Periode: ${periodLabel} · Indikator: ${activePresetMeta.label}`,
      blocks: paparanBlocks,
      metricDisplay: topMetricDisplay,
      directionDisplay,
      rowCount: paparanRowCount,
    });
  };

  const handleDownloadKabTopNPng = () => {
    const limitLabel = getLimitLabel(topLimit);
    const limitTag = topLimit === 'ALL' ? 'Semua' : `Top${topLimit}`;
    const dirLabel =
      directionDisplay === 'PENDORONG'
        ? 'Pendorong'
        : directionDisplay === 'PENAHAN'
        ? 'Penahan'
        : 'Pendorong & Penahan';

    downloadPaparanMultiIndicatorPng({
      fileName: `${dirLabel.replace(/\s+/g, '_')}_${limitTag}_${paparanPreset}_${activeTop10Region}_${filter.tahun}_${filter.bulan}.png`,
      title: `${limitLabel} Komoditas ${dirLabel} (${activePresetMeta.label}) — ${displayPaparanRegionName}`,
      subtitle: `${periodLabel} · Wilayah ${activeTop10Region === KALBAR_PROVINCE_CODE ? '6100' : activeTop10Region}`,
      blocks: paparanBlocks,
      metricDisplay: topMetricDisplay,
      directionDisplay,
      highlightKelompok,
      rowCount: paparanRowCount,
      appearance: exportAppearance,
    });
  };

  // --- Exports: Sub-tab 2 (Tabel Jejer) ---
  const handleExportJejerMatrix = (
    ind: RilisExtendedIndicator,
    columns: JejerAnchoredColumn[],
    rowsToExport: JejerAnchoredRow[]
  ) => {
    const indLabel = getRilisIndicatorLabel(ind);
    const limitTag = jejerLimit === 'ALL' ? 'Semua' : String(jejerLimit);
    const catLabel =
      jejerCategoryFilter === 'INFLASI'
        ? 'Pendorong Inflasi (+)'
        : jejerCategoryFilter === 'DEFLASI'
        ? 'Penahan Inflasi (-)'
        : 'Penahan & Pendorong Inflasi';

    const metricHeaders: string[] = [];
    columns.forEach((c) => {
      const prefix = `${c.displayCode} (${c.shortName})`;
      if (jejerMetric === 'ANDIL') {
        metricHeaders.push(`${prefix} - Andil ${indLabel}`);
      } else if (jejerMetric === 'INFLASI') {
        metricHeaders.push(`${prefix} - Inf ${indLabel} (%)`);
      } else {
        metricHeaders.push(`${prefix} - Inf ${indLabel} (%)`, `${prefix} - Andil ${indLabel}`);
      }
    });

    exportTableToXlsx({
      fileName: `Tabel_Jejer_${limitTag}_${indLabel}_Kalbar_${filter.tahun}_${filter.bulan}.xlsx`,
      sheetName: `Jejer_${indLabel}`,
      title: `TABEL JEJER ${limitTag.toUpperCase()} KOMODITAS — ${indLabel.toUpperCase()} (${periodLabel})`,
      subtitle: `Provinsi Kalimantan Barat (6100) & Kab/Kota IHK · Kategori: ${catLabel}`,
      headers: ['Kode Komoditas', 'Nama Komoditas', 'Kategori', ...metricHeaders],
      rows: rowsToExport.map((row) => {
        const vals: Array<string | number | null> = [];
        columns.forEach((col) => {
          const cell = row.cells[col.kodeKota];
          if (jejerMetric === 'ANDIL') {
            vals.push(cell ? Number(cell.andil.toFixed(4)) : null);
          } else if (jejerMetric === 'INFLASI') {
            vals.push(cell ? Number(cell.inflasi.toFixed(2)) : null);
          } else {
            vals.push(
              cell ? Number(cell.inflasi.toFixed(2)) : null,
              cell ? Number(cell.andil.toFixed(4)) : null
            );
          }
        });
        return [
          row.kodeKomoditas,
          row.namaKomoditas,
          row.direction === 'DEFLASI' ? 'Penahan Inflasi (-)' : 'Pendorong Inflasi (+)',
          ...vals,
        ];
      }),
    });
  };

  const handleDownloadJejerMatrixPng = () => {
    const indLabel = jejerIndicatorLabel;
    const limitTag = jejerLimit === 'ALL' ? 'Semua' : String(jejerLimit);
    const metricLabel =
      jejerMetric === 'ANDIL'
        ? `Andil ${indLabel}`
        : jejerMetric === 'INFLASI'
        ? `Inflasi ${indLabel} (%)`
        : `Inflasi (%) & Andil ${indLabel}`;
    const catLabel =
      jejerCategoryFilter === 'INFLASI'
        ? 'Pendorong Inflasi (+)'
        : jejerCategoryFilter === 'DEFLASI'
        ? 'Penahan Inflasi (-)'
        : 'Penahan & Pendorong Inflasi';

    downloadStructuredTableAsPng({
      fileName: `Tabel_Jejer_${limitTag}_${indLabel}_Kalbar_${filter.tahun}_${filter.bulan}.png`,
      title: `Tabel Jejer ${limitTag} Komoditas — ${metricLabel} (${periodLabel})`,
      subtitle: `Provinsi Kalimantan Barat (6100) & Kab/Kota IHK · Kategori: ${catLabel}`,
      headerTheme: 'amber',
      groupHeader: {
        startColIndex: 2,
        label: metricLabel,
        bgColor: '#fbbf24',
        textColor: '#0f172a',
      },
      columns: [
        { key: 'kode', label: 'Kode Komoditas', align: 'center', minWidth: 112 },
        { key: 'nama', label: 'Nama Komoditas', align: 'left', minWidth: 225 },
        ...jejerMatrix.columns.map((col) => ({
          key: col.kodeKota,
          codeLabel: col.displayCode,
          label: col.shortName,
          align: 'right' as const,
          minWidth: jejerMetric === 'BOTH' ? 138 : 102,
          highlightHeader: col.kodeKota === KALBAR_PROVINCE_CODE,
        })),
      ],
      appearance: exportAppearance,
      rows: displayJejerRows.map((row, rIdx) => {
        const hl = highlightKelompok
          ? getKelompokHighlight(undefined, row.kodeKomoditas, config.kelompokColors)
          : null;
        return {
          topBorderColor: showSplitBoundary && rIdx === firstInfIdx ? '#047857' : undefined,
          cells: [
            { text: row.kodeKomoditas, mono: true, color: '#1e293b' },
            {
              text: row.namaKomoditas,
              bold: true,
              color: hl ? getContrastTextColor(hl.bgColor) : '#0f172a',
              bgColor: hl?.bgColor,
              accentColor: hl?.accentColor,
            },
            ...jejerMatrix.columns.map((col): PngTableCell => {
              const cell = row.cells[col.kodeKota];
              if (!cell) {
                return { text: '', bgColor: '#fcd34d' };
              }
              const isAnchor = col.kodeKota === jejerMatrix.anchorCode;
              const formatted =
                jejerMetric === 'ANDIL'
                  ? formatNumber(cell.andil, 4)
                  : jejerMetric === 'INFLASI'
                  ? formatSignedPct(cell.inflasi, 2)
                  : `${formatNumber(cell.andil, 4)} (${formatSignedPct(cell.inflasi, 2)})`;
              return {
                text: formatted,
                mono: true,
                bold: isAnchor,
                bgColor: isAnchor ? '#f8fafc' : '#ffffff',
                color: '#0f172a',
              };
            }),
          ],
        };
      }),
    });
  };

  // --- Exports: Sub-tab 3 (SBH 20) ---
  const handleExportJejerSbh = () => {
    const regionHeaders: string[] = [];
    jejer20Sbh.columns.forEach((col) => {
      if (sbhMetric === 'ANDIL') {
        regionHeaders.push(`${col.namaKota} - Andil ${sbhIndicatorLabel}`);
      } else if (sbhMetric === 'INFLASI') {
        regionHeaders.push(`${col.namaKota} - Inf ${sbhIndicatorLabel} (%)`);
      } else {
        regionHeaders.push(
          `${col.namaKota} - Inf ${sbhIndicatorLabel} (%)`,
          `${col.namaKota} - Andil ${sbhIndicatorLabel}`
        );
      }
    });

    const headers = ['No', 'Kode', 'Nama Komoditas SBH', 'Bobot / Avg |Andil|', ...regionHeaders];
    const rows: Array<Array<string | number>> = filteredSortedSbhRows.map((r, idx) => {
      const vals: Array<string | number> = [];
      jejer20Sbh.columns.forEach((col) => {
        const cell = r.cells[col.kodeKota];
        if (sbhMetric === 'ANDIL') {
          vals.push(cell ? Number(cell.andil.toFixed(4)) : '');
        } else if (sbhMetric === 'INFLASI') {
          vals.push(cell ? Number(cell.inflasi.toFixed(2)) : '');
        } else {
          vals.push(
            cell ? Number(cell.inflasi.toFixed(2)) : '',
            cell ? Number(cell.andil.toFixed(4)) : ''
          );
        }
      });
      return [
        idx + 1,
        r.commodity.kodeKomoditas,
        r.commodity.namaKomoditas,
        r.commodity.avgBobotSbh !== null
          ? Number(r.commodity.avgBobotSbh.toFixed(2))
          : Number(r.commodity.avgAbsAndil.toFixed(4)),
        ...vals,
      ];
    });

    exportTableToXlsx({
      fileName: `Tabel_Jejer_20_SBH_${activeProvinsi}_${sbhIndicatorLabel}_${filter.tahun}_${filter.bulan}.xlsx`,
      sheetName: 'Jejer_20_SBH',
      title: `TABEL JEJER 20 KOMODITAS ANDIL TERBESAR SBH — PROVINSI ${activeProvName}`,
      subtitle: `Periode: ${periodLabel} · Indikator: ${sbhIndicatorLabel} · Basis: ${top20Sbh.basisLabel}`,
      headers,
      rows,
    });
  };

  const handleDownloadJejerSbhPng = () => {
    downloadStructuredTableAsPng({
      fileName: `Tabel_Jejer_20_SBH_${activeProvinsi}_${sbhIndicatorLabel}_${filter.tahun}_${filter.bulan}.png`,
      title: `Tabel Jejer 20 Komoditas Andil Terbesar SBH (${sbhIndicatorLabel}) — ${periodLabel}`,
      subtitle: `Provinsi ${activeProvName} & Kab/Kota IHK · Basis: ${top20Sbh.basisLabel}`,
      headerTheme: 'slate',
      columns: [
        { key: 'no', label: 'No', align: 'center', minWidth: 44 },
        { key: 'nama', label: 'Komoditas Andil Terbesar SBH', align: 'left', minWidth: 230 },
        ...jejer20Sbh.columns.map((col) => ({
          key: col.kodeKota,
          codeLabel: col.kodeKota === KALBAR_PROVINCE_CODE ? '6100' : col.kodeKota,
          label: col.namaKota
            .replace(/^PROV\s+/i, 'Prov. ')
            .replace(/^KAB\s+/i, 'Kab. ')
            .replace(/^KOTA\s+/i, 'Kota '),
          align: 'right' as const,
          minWidth: sbhMetric === 'BOTH' ? 142 : 112,
          highlightHeader: col.regionLevel === 'PROVINSI',
        })),
      ],
      appearance: exportAppearance,
      rows: filteredSortedSbhRows.map((row, idx) => {
        const hl = highlightKelompok
          ? getKelompokHighlight(undefined, row.commodity.kodeKomoditas, config.kelompokColors)
          : null;
        return {
          cells: [
            { text: String(idx + 1), mono: true, color: '#64748b' },
            {
              text: row.commodity.namaKomoditas,
              bold: true,
              color: hl ? getContrastTextColor(hl.bgColor) : '#0f172a',
              bgColor: hl?.bgColor,
              accentColor: hl?.accentColor,
            },
          ...jejer20Sbh.columns.map((col) => {
            const cell = row.cells[col.kodeKota];
            if (!cell) {
              return { text: '—', bgColor: '#fde68a', color: '#475569', mono: true };
            }
            const refVal = sbhMetric === 'INFLASI' ? cell.inflasi : cell.andil;
            const valColor =
              refVal > 0.000001
                ? '#be123c'
                : refVal < -0.000001
                ? '#047857'
                : '#334155';
            const text =
              sbhMetric === 'ANDIL'
                ? formatAndil(cell.andil, 4)
                : sbhMetric === 'INFLASI'
                ? formatSignedPct(cell.inflasi, 2)
                : `${formatAndil(cell.andil, 4)} (${formatSignedPct(cell.inflasi, 2)})`;
            return {
              text,
              mono: true,
              bold: true,
              color: valColor,
              bgColor: col.regionLevel === 'PROVINSI' ? '#f0f9ff' : '#ffffff',
            };
          }),
        ],
        };
      }),
    });
  };

  const renderSortIcon = (sortCfg: SortConfig, key: string) => {
    if (!sortCfg || sortCfg.key !== key) {
      return <ArrowUpDown className="h-3 w-3 opacity-45 shrink-0" />;
    }
    return sortCfg.dir === 'asc' ? (
      <ArrowUp className="h-3 w-3 text-sky-700 shrink-0" />
    ) : (
      <ArrowDown className="h-3 w-3 text-sky-700 shrink-0" />
    );
  };

  const handleJejerHeaderSort = (key: string, defaultDir: 'asc' | 'desc') => {
    setJejerSort((prev) => ({
      ...prev,
      [jejerIndicator]: toggleColumnSort(prev[jejerIndicator], key, defaultDir),
    }));
  };

  const hasAnyTopFilter = Boolean(normalizedSearch);

  return (
    <div className="space-y-4">
      {/* Sub-Tab Pills */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          className="inline-flex flex-wrap items-center gap-1 rounded-full bg-slate-200/70 p-1"
          role="tablist"
          aria-label="Sub-menu Lintas Wilayah"
        >
          {(
            [
              { id: 'top10', label: 'Pendorong & Penahan' },
              { id: 'jejer', label: 'Tabel Jejer Komoditas' },
              { id: 'sbh20', label: 'Tabel Jejer 20 Komoditas SBH' },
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

        <span className="text-xs text-slate-500">
          Kalbar (6100) &amp; Kab/Kota IHK · {periodLabel}
        </span>
      </div>

      {/* Sub-Tab 1: Pendorong & Penahan per Kab/Kota */}
      {activeSubTab === 'top10' && (
        <section className="bg-white border border-slate-200 rounded-xl shadow-xs overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-3.5">
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                {getLimitLabel(topLimit)} Komoditas{' '}
                {directionDisplay === 'PENDORONG'
                  ? 'Pendorong Inflasi'
                  : directionDisplay === 'PENAHAN'
                  ? 'Penahan Inflasi'
                  : 'Pendorong & Penahan Inflasi'}{' '}
                ({activePresetMeta.label}) — {displayPaparanRegionName}
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                {periodLabel} · {getLimitLabel(topLimit)} · Indikator aktif: {activePresetMeta.label}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {hasAnyTopFilter && (
                <button
                  type="button"
                  onClick={() => setTopSearch('')}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span>Reset</span>
                </button>
              )}
              <button
                type="button"
                onClick={handleDownloadKabTopNPng}
                disabled={paparanRowCount === 0}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap"
              >
                <ImageDown className="h-3.5 w-3.5" />
                <span>Download PNG</span>
              </button>
              <button
                type="button"
                onClick={handleExportKabTopN}
                disabled={paparanRowCount === 0}
                className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-bold text-white hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap"
              >
                <Download className="h-3.5 w-3.5" />
                <span>Export Excel (.xlsx)</span>
              </button>
            </div>
          </div>

          {/* Flexible Controls Bar (Dropdowns) */}
          <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-slate-200 bg-slate-50/70 px-5 py-2.5">
            <div className="flex flex-wrap items-center gap-2.5">
              {/* Direction Selector Dropdown */}
              <div className="flex items-center gap-1.5">
                <label htmlFor="top-dir-select" className="text-[11px] font-semibold text-slate-500">
                  Kelompok
                </label>
                <select
                  id="top-dir-select"
                  value={directionDisplay}
                  onChange={(e) => setDirectionDisplay(e.target.value as PaparanDirectionDisplay)}
                  className="h-8 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-900 focus:border-slate-900 focus:outline-none"
                >
                  {DIRECTION_OPTIONS.map((opt) => (
                    <option key={`dir-${opt.id}`} value={opt.id}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              {/* Indikator Selector Dropdown */}
              <div className="flex items-center gap-1.5">
                <label htmlFor="top-ind-select" className="text-[11px] font-semibold text-slate-500">
                  Indikator
                </label>
                <select
                  id="top-ind-select"
                  value={paparanPreset}
                  onChange={(e) => setPaparanPreset(e.target.value as PaparanPresetId)}
                  className="h-8 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-900 focus:border-slate-900 focus:outline-none"
                >
                  {PAPARAN_PRESETS.map((preset) => (
                    <option key={`pp-${preset.id}`} value={preset.id}>
                      {preset.label}
                    </option>
                  ))}
                </select>
              </div>

              {/* Jumlah Selector Dropdown */}
              <div className="flex items-center gap-1.5">
                <label htmlFor="top-limit-select" className="text-[11px] font-semibold text-slate-500">
                  Jumlah
                </label>
                <select
                  id="top-limit-select"
                  value={String(topLimit)}
                  onChange={(e) => {
                    const v = e.target.value;
                    setTopLimit(v === 'ALL' ? 'ALL' : (Number(v) as TopLimitOption));
                  }}
                  className="h-8 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-900 focus:border-slate-900 focus:outline-none"
                >
                  {LIMIT_OPTIONS.map((opt) => (
                    <option key={`top-lim-${String(opt.value)}`} value={String(opt.value)}>
                      {opt.value === 'ALL' ? 'Semua Komoditas' : `Top ${opt.label}`}
                    </option>
                  ))}
                </select>
              </div>

              {/* Nilai Ditampilkan Dropdown */}
              <div className="flex items-center gap-1.5">
                <label htmlFor="top-metric-select" className="text-[11px] font-semibold text-slate-500">
                  Nilai
                </label>
                <select
                  id="top-metric-select"
                  value={topMetricDisplay}
                  onChange={(e) => setTopMetricDisplay(e.target.value as MetricDisplayMode)}
                  className="h-8 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-900 focus:border-slate-900 focus:outline-none"
                >
                  {METRIC_OPTIONS.map((opt) => (
                    <option key={`top-met-${opt.value}`} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {/* Highlight Kelompok Toggle + Atur Warna */}
              <div className="inline-flex items-center rounded-lg border border-slate-200 bg-white overflow-hidden">
                <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold text-slate-700 cursor-pointer select-none whitespace-nowrap">
                  <input
                    type="checkbox"
                    checked={highlightKelompok}
                    onChange={(e) => setHighlightKelompok(e.target.checked)}
                    className="h-3.5 w-3.5 rounded border-slate-300 text-slate-900 focus:ring-slate-900"
                  />
                  <span>Highlight Kelompok</span>
                </label>
                <button
                  type="button"
                  onClick={() => openCustomizer('highlight')}
                  title="Kustomisasi warna highlight per kelompok pengeluaran"
                  className="inline-flex items-center gap-1 border-l border-slate-200 bg-slate-50/80 px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 hover:text-slate-900 whitespace-nowrap"
                >
                  <Palette className="h-3 w-3" />
                  <span>Atur Warna</span>
                </button>
              </div>

              {/* Search Input */}
              <div className="relative">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={topSearch}
                  onChange={(e) => setTopSearch(e.target.value)}
                  placeholder="Cari komoditas..."
                  className="h-8 w-40 rounded-lg border border-slate-200 bg-white pl-8 pr-2.5 text-xs text-slate-800 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none"
                />
              </div>
            </div>
          </div>

          <div className="overflow-x-auto max-h-[650px] p-4 bg-slate-50/40 space-y-3">
            {paparanRowCount === 0 ? (
              <div className="rounded-lg border border-slate-200 bg-white py-10 text-center text-xs text-slate-500">
                Tidak ada data komoditas pendorong atau penahan pada {periodLabel}.
              </div>
            ) : (
              <>
                <table
                  className={`${
                    config.columnFitMode === 'relaxed' ? 'w-full min-w-max' : 'w-auto'
                  } border-collapse bg-white text-xs border border-slate-400`}
                >
                  <thead className="sticky top-0 z-20">
                    {/* Level 1: Region + Indicator Banner */}
                    <tr>
                      {paparanBlocks.map((block, bIdx) => {
                        const cfg = PAPARAN_BANNER_CONFIG[block.indicatorKey];
                        const sideSpan = topMetricDisplay === 'BOTH' ? 4 : 3;
                        const activeSides = (showPendorongSide ? 1 : 0) + (showPenahanSide ? 1 : 0);
                        const isLastBlock = bIdx === paparanBlocks.length - 1;
                        return (
                          <th
                            key={`p-l1-${block.indicatorKey}`}
                            colSpan={sideSpan * activeSides}
                            className={`px-3 py-1.5 text-center text-xs font-bold tracking-tight border-b border-slate-300 ${
                              cfg.className
                            } ${isLastBlock ? '' : 'border-r-2 border-r-slate-600'}`}
                          >
                            {block.bannerLabel}
                          </th>
                        );
                      })}
                    </tr>

                    {/* Level 2: Pendorong Inflasi | Penahan Inflasi */}
                    <tr>
                      {paparanBlocks.map((block, bIdx) => {
                        const sideSpan = topMetricDisplay === 'BOTH' ? 4 : 3;
                        const isLastBlock = bIdx === paparanBlocks.length - 1;
                        return (
                          <React.Fragment key={`p-l2-${block.indicatorKey}`}>
                            {showPendorongSide && (
                              <th
                                colSpan={sideSpan}
                                className={`bg-[#ffc000] text-slate-950 px-2 py-1 text-center font-bold border-b border-slate-300 ${
                                  showPenahanSide
                                    ? 'border-r border-r-slate-300'
                                    : isLastBlock
                                    ? ''
                                    : 'border-r-2 border-r-slate-600'
                                }`}
                              >
                                Pendorong Inflasi
                              </th>
                            )}
                            {showPenahanSide && (
                              <th
                                colSpan={sideSpan}
                                className={`bg-[#ffe699] text-slate-950 px-2 py-1 text-center font-bold border-b border-slate-300 ${
                                  isLastBlock ? '' : 'border-r-2 border-r-slate-600'
                                }`}
                              >
                                Penahan Inflasi
                              </th>
                            )}
                          </React.Fragment>
                        );
                      })}
                    </tr>

                    {/* Level 3: No | Komoditas | [Inf] | [Andil] */}
                    <tr>
                      {paparanBlocks.map((block, bIdx) => {
                        const isLastBlock = bIdx === paparanBlocks.length - 1;
                        const renderSideSubHeaders = (side: 'P' | 'D') => {
                          const endBorder =
                            side === 'P' && showPenahanSide
                              ? 'border-r border-r-slate-400'
                              : isLastBlock
                              ? ''
                              : 'border-r-2 border-r-slate-600';
                          const showInf =
                            topMetricDisplay === 'INFLASI' || topMetricDisplay === 'BOTH';
                          const showAndil =
                            topMetricDisplay === 'ANDIL' || topMetricDisplay === 'BOTH';
                          return (
                            <>
                              <th className="bg-[#fce4d6] text-slate-900 px-1.5 py-1 text-center font-bold border-b border-r border-dotted border-slate-300 whitespace-nowrap">
                                No
                              </th>
                              <th className="bg-[#f8cbad] text-slate-900 px-2.5 py-1 text-center font-bold border-b border-r border-dotted border-slate-300 whitespace-nowrap">
                                Komoditas
                              </th>
                              {showInf && (
                                <th
                                  className={`bg-[#e2efda] text-slate-900 px-2 py-1 text-center font-bold border-b border-slate-300 whitespace-nowrap ${
                                    showAndil
                                      ? 'border-r border-dotted border-r-slate-300'
                                      : endBorder
                                  }`}
                                >
                                  Inf (%)
                                </th>
                              )}
                              {showAndil && (
                                <th
                                  className={`bg-[#d9e1f2] text-slate-900 px-2 py-1 text-center font-bold border-b border-slate-300 whitespace-nowrap ${endBorder}`}
                                >
                                  Andil
                                </th>
                              )}
                            </>
                          );
                        };
                        return (
                          <React.Fragment key={`p-l3-${block.indicatorKey}`}>
                            {showPendorongSide && renderSideSubHeaders('P')}
                            {showPenahanSide && renderSideSubHeaders('D')}
                          </React.Fragment>
                        );
                      })}
                    </tr>
                  </thead>

                  <tbody>
                    {Array.from({ length: paparanRowCount }, (_, rIdx) => (
                      <tr key={`prow-${rIdx}`} className="hover:bg-slate-50/90">
                        {paparanBlocks.map((block, bIdx) => {
                          const isLastBlock = bIdx === paparanBlocks.length - 1;
                          const showInf =
                            topMetricDisplay === 'INFLASI' || topMetricDisplay === 'BOTH';
                          const showAndil =
                            topMetricDisplay === 'ANDIL' || topMetricDisplay === 'BOTH';

                          const renderSideCells = (
                            item: PaparanSideItem | undefined,
                            side: 'P' | 'D'
                          ) => {
                            const endBorder =
                              side === 'P' && showPenahanSide
                                ? 'border-r border-r-slate-400'
                                : isLastBlock
                                ? ''
                                : 'border-r-2 border-r-slate-600';
                            const hlCls =
                              highlightKelompok && item?.kelompokKode
                                ? `rilis-hl-cell-${item.kelompokKode}`
                                : '';
                            return (
                              <>
                                <td className="px-1.5 py-1.5 text-center font-mono tabular-nums text-slate-500 border-b border-r border-dotted border-slate-300 whitespace-nowrap">
                                  {item ? item.rank : ''}
                                </td>
                                <td
                                  className={`px-2.5 py-1.5 text-left font-medium text-slate-900 border-b border-r border-dotted border-slate-300 whitespace-normal break-words leading-snug ${
                                    config.columnFitMode === 'compact'
                                      ? 'min-w-[110px] max-w-[145px]'
                                      : config.columnFitMode === 'relaxed'
                                      ? 'min-w-[155px] max-w-[225px]'
                                      : 'min-w-[125px] max-w-[175px]'
                                  } ${hlCls}`}
                                  title={
                                    item
                                      ? `${item.namaKomoditas}${
                                          item.kelompokKode
                                            ? ` — Kelompok ${item.kelompokKode}: ${item.kelompokNama ?? ''}`
                                            : ''
                                        }`
                                      : undefined
                                  }
                                >
                                  {item ? item.namaKomoditas : ''}
                                </td>
                                {showInf && (
                                  <td
                                    className={`px-2 py-1.5 text-right font-mono tabular-nums text-slate-800 border-b border-slate-300 whitespace-nowrap ${
                                      showAndil
                                        ? 'border-r border-dotted border-r-slate-300'
                                        : endBorder
                                    }`}
                                  >
                                    {item ? item.infText : ''}
                                  </td>
                                )}
                                {showAndil && (
                                  <td
                                    className={`px-2 py-1.5 text-right font-mono tabular-nums text-slate-900 border-b border-slate-300 whitespace-nowrap ${endBorder}`}
                                  >
                                    {item ? item.andilText : ''}
                                  </td>
                                )}
                              </>
                            );
                          };

                          return (
                            <React.Fragment key={`pcell-${block.indicatorKey}-${rIdx}`}>
                              {showPendorongSide && renderSideCells(block.pendorong[rIdx], 'P')}
                              {showPenahanSide && renderSideCells(block.penahan[rIdx], 'D')}
                            </React.Fragment>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>

                {/* Highlight Kelompok Legend Strip */}
                {highlightKelompok && usedPaparanKelompokList.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2">
                    <span className="text-[11px] font-bold text-slate-500 mr-1">
                      Kelompok Pengeluaran:
                    </span>
                    {usedPaparanKelompokList.map((k) => (
                      <span
                        key={`leg-${k.kode}`}
                        title={k.fullLabel}
                        className={`inline-flex items-center gap-1.5 rounded border px-2 py-0.5 text-[11px] font-semibold rilis-hl-chip-${k.kode}`}
                      >
                        <span
                          className={`inline-block h-2 w-2 rounded-full rilis-hl-dot-${k.kode}`}
                        />
                        <span>{k.shortLabel}</span>
                      </span>
                    ))}
                    <button
                      type="button"
                      onClick={() => openCustomizer('highlight')}
                      className="ml-auto inline-flex items-center gap-1 rounded border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-100"
                    >
                      <Palette className="h-3 w-3" />
                      <span>Atur Warna</span>
                    </button>
                  </div>
                )}
              </>
            )}
          </div>
        </section>
      )}

      {/* Sub-Tab 2: Tabel Jejer Komoditas */}
      {activeSubTab === 'jejer' && (
        <section className="bg-white border border-slate-200 rounded-xl shadow-xs overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-3.5">
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                Tabel Jejer {jejerLimit === 'ALL' ? 'Semua' : jejerLimit} Komoditas —{' '}
                {jejerMetric === 'ANDIL'
                  ? `Andil ${jejerIndicatorLabel}`
                  : jejerMetric === 'INFLASI'
                  ? `Inflasi ${jejerIndicatorLabel}`
                  : `Inf & Andil ${jejerIndicatorLabel}`}{' '}
                ({periodLabel})
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Menampilkan {displayJejerRows.length} komoditas · Klik header kolom untuk urutkan
                (↑↓) · Sel kuning = tidak masuk paket SBH wilayah
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {currentJejerSort && (
                <button
                  type="button"
                  onClick={() =>
                    setJejerSort((prev) => ({ ...prev, [jejerIndicator]: null }))
                  }
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span>Reset</span>
                </button>
              )}
              <button
                type="button"
                onClick={handleDownloadJejerMatrixPng}
                disabled={displayJejerRows.length === 0}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap"
              >
                <ImageDown className="h-3.5 w-3.5" />
                <span>Download PNG</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  handleExportJejerMatrix(jejerIndicator, jejerMatrix.columns, displayJejerRows)
                }
                className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-bold text-white hover:bg-slate-800 whitespace-nowrap"
              >
                <Download className="h-3.5 w-3.5" />
                <span>Export Excel (.xlsx)</span>
              </button>
            </div>
          </div>

          {/* Card Sub-Toolbar (Dropdowns) */}
          <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-slate-200 bg-slate-50/70 px-5 py-2.5">
            <div className="flex flex-wrap items-center gap-2.5">
              <div className="flex items-center gap-1.5">
                <label htmlFor="jejer-cat-select" className="text-[11px] font-semibold text-slate-500">
                  Kategori
                </label>
                <select
                  id="jejer-cat-select"
                  value={jejerCategoryFilter}
                  onChange={(e) => setJejerCategoryFilter(e.target.value as JejerCategoryFilter)}
                  className="h-8 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-900 focus:border-slate-900 focus:outline-none"
                >
                  <option value="ALL">Semua</option>
                  <option value="INFLASI">Pendorong Inflasi (+)</option>
                  <option value="DEFLASI">Penahan Inflasi (-)</option>
                </select>
              </div>

              <div className="flex items-center gap-1.5">
                <label htmlFor="jejer-ind-select" className="text-[11px] font-semibold text-slate-500">
                  Indikator
                </label>
                <select
                  id="jejer-ind-select"
                  value={jejerIndicator}
                  onChange={(e) => setJejerIndicator(e.target.value as RilisExtendedIndicator)}
                  className="h-8 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-900 focus:border-slate-900 focus:outline-none"
                >
                  {INDICATOR_OPTIONS.map((opt) => (
                    <option key={`ji-${opt.value}`} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex items-center gap-1.5">
                <label htmlFor="jejer-met-select" className="text-[11px] font-semibold text-slate-500">
                  Nilai
                </label>
                <select
                  id="jejer-met-select"
                  value={jejerMetric}
                  onChange={(e) => setJejerMetric(e.target.value as MetricDisplayMode)}
                  className="h-8 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-900 focus:border-slate-900 focus:outline-none"
                >
                  {METRIC_OPTIONS.map((opt) => (
                    <option key={`jm-${opt.value}`} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex items-center gap-1.5">
                <label htmlFor="jejer-lim-select" className="text-[11px] font-semibold text-slate-500">
                  Jumlah
                </label>
                <select
                  id="jejer-lim-select"
                  value={String(jejerLimit)}
                  onChange={(e) => {
                    const v = e.target.value;
                    setJejerLimit(v === 'ALL' ? 'ALL' : (Number(v) as TopLimitOption));
                  }}
                  className="h-8 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-900 focus:border-slate-900 focus:outline-none"
                >
                  {LIMIT_OPTIONS.map((opt) => (
                    <option key={`jl-${String(opt.value)}`} value={String(opt.value)}>
                      {opt.value === 'ALL' ? 'Semua Komoditas' : `Top ${opt.label}`}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="inline-flex items-center rounded-lg border border-slate-200 bg-white overflow-hidden">
              <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold text-slate-700 cursor-pointer select-none whitespace-nowrap">
                <input
                  type="checkbox"
                  checked={highlightKelompok}
                  onChange={(e) => setHighlightKelompok(e.target.checked)}
                  className="h-3.5 w-3.5 rounded border-slate-300 text-slate-900 focus:ring-slate-900"
                />
                <span>Highlight Kelompok</span>
              </label>
              <button
                type="button"
                onClick={() => openCustomizer('highlight')}
                title="Kustomisasi warna highlight per kelompok pengeluaran"
                className="inline-flex items-center gap-1 border-l border-slate-200 bg-slate-50/80 px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 hover:text-slate-900 whitespace-nowrap"
              >
                <Palette className="h-3 w-3" />
                <span>Atur Warna</span>
              </button>
            </div>
          </div>

          <div className="overflow-x-auto max-h-[680px]">
            <table
              className={`${
                config.columnFitMode === 'relaxed' ? 'min-w-full' : 'w-auto'
              } text-xs border-collapse`}
            >
              <thead className="sticky top-0 z-20">
                <tr>
                  <th
                    rowSpan={2}
                    className="sticky left-0 z-30 bg-slate-100 text-slate-900 px-2.5 py-2 text-center font-bold border-b border-r border-slate-300 w-[88px] min-w-[88px]"
                  >
                    <button
                      type="button"
                      onClick={() => handleJejerHeaderSort('kode', 'asc')}
                      className="inline-flex items-center justify-center gap-1 w-full hover:text-sky-700"
                    >
                      <span>Kode</span>
                      {renderSortIcon(currentJejerSort, 'kode')}
                    </button>
                  </th>
                  <th
                    rowSpan={2}
                    className={`sticky left-[88px] z-30 bg-slate-100 text-slate-900 px-3 py-2 text-left font-bold border-b border-r-2 border-slate-700 ${
                      config.columnFitMode === 'relaxed'
                        ? 'min-w-[205px] max-w-[240px]'
                        : config.columnFitMode === 'compact'
                        ? 'min-w-[140px] max-w-[175px]'
                        : 'min-w-[165px] max-w-[205px]'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => handleJejerHeaderSort('nama', 'asc')}
                      className="inline-flex items-center justify-between gap-2 w-full hover:text-sky-700"
                    >
                      <span>Nama Komoditas</span>
                      {renderSortIcon(currentJejerSort, 'nama')}
                    </button>
                  </th>
                  <th
                    colSpan={jejerMatrix.columns.length}
                    className="bg-amber-400 text-slate-950 px-3 py-1.5 text-center font-bold border-b border-amber-500"
                  >
                    {jejerMetric === 'ANDIL'
                      ? `Andil ${jejerIndicatorLabel}`
                      : jejerMetric === 'INFLASI'
                      ? `Inflasi ${jejerIndicatorLabel} (%)`
                      : `Andil & Inflasi ${jejerIndicatorLabel}`}
                  </th>
                </tr>
                <tr>
                  {jejerMatrix.columns.map((col) => {
                    const sortKey = `region:${col.kodeKota}`;
                    const isActiveSort = currentJejerSort?.key === sortKey;
                    const defaultDir = jejerCategoryFilter === 'DEFLASI' ? 'asc' : 'desc';
                    return (
                      <th
                        key={`jh-${col.kodeKota}`}
                        className={`px-2.5 py-1.5 text-right font-bold border-b border-r border-slate-300 ${
                          config.columnFitMode === 'relaxed' ? 'min-w-[108px]' : 'min-w-[78px]'
                        } whitespace-nowrap transition-colors ${
                          isActiveSort ? 'bg-amber-200 text-slate-950' : 'bg-amber-100 text-slate-900'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => handleJejerHeaderSort(sortKey, defaultDir)}
                          className="inline-flex items-center justify-end gap-1.5 w-full hover:text-sky-900"
                        >
                          <div className="text-right">
                            <div className="font-mono text-xs">{col.displayCode}</div>
                            <div className="text-[10px] font-semibold text-slate-600">
                              {col.shortName}
                            </div>
                          </div>
                          {renderSortIcon(currentJejerSort, sortKey)}
                        </button>
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody>
                {displayJejerRows.length === 0 ? (
                  <tr>
                    <td
                      colSpan={2 + jejerMatrix.columns.length}
                      className="px-4 py-10 text-center text-slate-500"
                    >
                      Tidak ada komoditas untuk filter kategori ini pada {periodLabel}.
                    </td>
                  </tr>
                ) : (
                  displayJejerRows.map((row, rIdx) => {
                    const isBoundary = showSplitBoundary && rIdx === firstInfIdx;
                    const kKode = getNormalizedKelompokKode(undefined, row.kodeKomoditas);
                    const hlCls =
                      highlightKelompok && kKode ? `rilis-hl-cell-${kKode}` : 'bg-white';
                    return (
                      <tr
                        key={`jr-${row.direction}-${row.kodeKomoditas}`}
                        className={`hover:bg-slate-50 ${
                          isBoundary ? 'border-t-2 border-emerald-700' : 'border-t border-slate-200'
                        }`}
                      >
                        <td className="sticky left-0 z-10 bg-white px-2.5 py-2 font-mono text-slate-700 border-r border-slate-200 whitespace-nowrap w-[88px] min-w-[88px]">
                          {row.kodeKomoditas}
                        </td>
                        <td
                          className={`sticky left-[88px] z-10 px-3 py-2 font-semibold text-slate-900 border-r-2 border-slate-700 whitespace-normal break-words leading-snug ${
                            config.columnFitMode === 'relaxed'
                              ? 'min-w-[205px] max-w-[240px]'
                              : config.columnFitMode === 'compact'
                              ? 'min-w-[140px] max-w-[175px]'
                              : 'min-w-[165px] max-w-[205px]'
                          } ${hlCls}`}
                          title={row.kelompokNama}
                        >
                          {row.namaKomoditas}
                        </td>
                        {jejerMatrix.columns.map((col) => {
                          const cell = row.cells[col.kodeKota];
                          const isAnchor = col.kodeKota === jejerMatrix.anchorCode;
                          if (!cell) {
                            return (
                              <td
                                key={`jc-${row.kodeKomoditas}-${col.kodeKota}`}
                                title={`${row.namaKomoditas} tidak tersedia di paket SBH ${col.displayCode} (${col.shortName})`}
                                className="px-2.5 py-2 text-right font-mono border-r border-slate-200 bg-amber-300/80 text-slate-700"
                              >
                                &nbsp;
                              </td>
                            );
                          }
                          const refVal = jejerMetric === 'INFLASI' ? cell.inflasi : cell.andil;
                          const colorCls =
                            refVal > 1e-6
                              ? 'text-rose-600'
                              : refVal < -1e-6
                              ? 'text-emerald-600'
                              : 'text-slate-700';

                          return (
                            <td
                              key={`jc-${row.kodeKomoditas}-${col.kodeKota}`}
                              className={`px-2.5 py-2 text-right font-mono tabular-nums border-r border-slate-200 whitespace-nowrap ${
                                isAnchor ? 'font-bold bg-slate-50/80' : ''
                              } ${colorCls}`}
                            >
                              {jejerMetric === 'ANDIL' ? (
                                formatNumber(cell.andil, 4)
                              ) : jejerMetric === 'INFLASI' ? (
                                formatSignedPct(cell.inflasi, 2)
                              ) : (
                                <div className="leading-tight">
                                  <div>{formatNumber(cell.andil, 4)}</div>
                                  <div className="text-[10px] font-normal text-slate-500">
                                    Inf: {formatSignedPct(cell.inflasi, 2)}
                                  </div>
                                </div>
                              )}
                            </td>
                          );
                        })}
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Sub-Tab 3: Tabel Jejer 20 Komoditas SBH */}
      {activeSubTab === 'sbh20' && (
        <section className="bg-white border border-slate-200 rounded-xl shadow-xs overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-3.5">
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                Tabel Jejer 20 Komoditas Andil Terbesar SBH ({sbhIndicatorLabel})
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Provinsi {activeProvName} &amp; Kab/Kota ({filteredSortedSbhRows.length} komoditas) ·
                Basis: <strong className="text-slate-700">{top20Sbh.basisLabel}</strong>
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {sbhSort && (
                <button
                  type="button"
                  onClick={() => setSbhSort(null)}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span>Reset</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setSbhModalOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-50 whitespace-nowrap"
              >
                <SlidersHorizontal className="h-3.5 w-3.5" />
                <span>Atur 20 Komoditas SBH</span>
              </button>
              <button
                type="button"
                onClick={handleDownloadJejerSbhPng}
                disabled={filteredSortedSbhRows.length === 0}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap"
              >
                <ImageDown className="h-3.5 w-3.5" />
                <span>Download PNG</span>
              </button>
              <button
                type="button"
                onClick={handleExportJejerSbh}
                className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-bold text-white hover:bg-slate-800 whitespace-nowrap"
              >
                <Download className="h-3.5 w-3.5" />
                <span>Export Excel (.xlsx)</span>
              </button>
            </div>
          </div>

          {/* SBH Sub-Toolbar (Dropdowns) */}
          <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-slate-200 bg-slate-50/70 px-5 py-2.5">
            <div className="flex flex-wrap items-center gap-2.5">
              <div className="flex items-center gap-1.5">
                <label htmlFor="sbh-cat-select" className="text-[11px] font-semibold text-slate-500">
                  Kategori
                </label>
                <select
                  id="sbh-cat-select"
                  value={sbhCategoryFilter}
                  onChange={(e) => setSbhCategoryFilter(e.target.value as JejerCategoryFilter)}
                  className="h-8 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-900 focus:border-slate-900 focus:outline-none"
                >
                  <option value="ALL">Semua</option>
                  <option value="INFLASI">Pendorong Inflasi (+)</option>
                  <option value="DEFLASI">Penahan Inflasi (-)</option>
                </select>
              </div>

              <div className="flex items-center gap-1.5">
                <label htmlFor="sbh-ind-select" className="text-[11px] font-semibold text-slate-500">
                  Indikator
                </label>
                <select
                  id="sbh-ind-select"
                  value={sbhIndicator}
                  onChange={(e) => setSbhIndicator(e.target.value as RilisExtendedIndicator)}
                  className="h-8 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-900 focus:border-slate-900 focus:outline-none"
                >
                  {INDICATOR_OPTIONS.map((opt) => (
                    <option key={`sbhi-${opt.value}`} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex items-center gap-1.5">
                <label htmlFor="sbh-met-select" className="text-[11px] font-semibold text-slate-500">
                  Nilai
                </label>
                <select
                  id="sbh-met-select"
                  value={sbhMetric}
                  onChange={(e) => setSbhMetric(e.target.value as MetricDisplayMode)}
                  className="h-8 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-900 focus:border-slate-900 focus:outline-none"
                >
                  {METRIC_OPTIONS.map((opt) => (
                    <option key={`sbhm-${opt.value}`} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="inline-flex items-center rounded-lg border border-slate-200 bg-white overflow-hidden">
              <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold text-slate-700 cursor-pointer select-none whitespace-nowrap">
                <input
                  type="checkbox"
                  checked={highlightKelompok}
                  onChange={(e) => setHighlightKelompok(e.target.checked)}
                  className="h-3.5 w-3.5 rounded border-slate-300 text-slate-900 focus:ring-slate-900"
                />
                <span>Highlight Kelompok</span>
              </label>
              <button
                type="button"
                onClick={() => openCustomizer('highlight')}
                title="Kustomisasi warna highlight per kelompok pengeluaran"
                className="inline-flex items-center gap-1 border-l border-slate-200 bg-slate-50/80 px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 hover:text-slate-900 whitespace-nowrap"
              >
                <Palette className="h-3 w-3" />
                <span>Atur Warna</span>
              </button>
            </div>
          </div>

          <div className="overflow-x-auto max-h-[640px]">
            <table
              className={`${
                config.columnFitMode === 'relaxed' ? 'min-w-full' : 'w-auto'
              } text-xs border-collapse`}
            >
              <thead className="bg-slate-900 text-white sticky top-0 z-20">
                <tr>
                  <th
                    className={`sticky left-0 z-30 bg-slate-900 px-3 py-2.5 text-left font-bold border-r border-slate-700 ${
                      config.columnFitMode === 'relaxed'
                        ? 'min-w-[215px] max-w-[250px]'
                        : config.columnFitMode === 'compact'
                        ? 'min-w-[155px] max-w-[190px]'
                        : 'min-w-[180px] max-w-[215px]'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => setSbhSort((prev) => toggleColumnSort(prev, 'nama', 'asc'))}
                      className="inline-flex items-center justify-between gap-2 w-full hover:text-sky-200"
                    >
                      <span>Komoditas Andil Terbesar SBH</span>
                      {renderSortIcon(sbhSort, 'nama')}
                    </button>
                  </th>
                  {jejer20Sbh.columns.map((col) => {
                    const sortKey = `region:${col.kodeKota}`;
                    const defaultDir = sbhCategoryFilter === 'DEFLASI' ? 'asc' : 'desc';
                    return (
                      <th
                        key={`sbh-col-${col.kodeKota}`}
                        className={`px-3 py-2.5 text-right font-bold border-r border-slate-700 ${
                          config.columnFitMode === 'relaxed' ? 'min-w-[116px]' : 'min-w-[84px]'
                        } whitespace-nowrap ${
                          col.regionLevel === 'PROVINSI' ? 'bg-sky-900' : ''
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() =>
                            setSbhSort((prev) => toggleColumnSort(prev, sortKey, defaultDir))
                          }
                          className="inline-flex items-center justify-end gap-1.5 w-full hover:text-sky-200"
                        >
                          <div className="text-right">
                            <div className="font-mono text-[11px] text-slate-300">
                              {col.kodeKota === KALBAR_PROVINCE_CODE ? '6100' : col.kodeKota}
                            </div>
                            <div>{col.namaKota}</div>
                          </div>
                          {renderSortIcon(sbhSort, sortKey)}
                        </button>
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredSortedSbhRows.length === 0 ? (
                  <tr>
                    <td
                      colSpan={1 + jejer20Sbh.columns.length}
                      className="px-4 py-8 text-center text-slate-500"
                    >
                      Tidak ada komoditas SBH pada {periodLabel}.
                    </td>
                  </tr>
                ) : (
                  filteredSortedSbhRows.map((row, idx) => {
                    const kKode = getNormalizedKelompokKode(
                      undefined,
                      row.commodity.kodeKomoditas
                    );
                    const hlCls =
                      highlightKelompok && kKode ? `rilis-hl-cell-${kKode}` : 'bg-white';
                    return (
                    <tr key={`sbh-${row.commodity.kodeKomoditas}`} className="hover:bg-slate-50">
                      <td
                        className={`sticky left-0 z-10 px-3 py-2 border-r border-slate-200 whitespace-normal break-words leading-snug ${
                          config.columnFitMode === 'relaxed'
                            ? 'min-w-[215px] max-w-[250px]'
                            : config.columnFitMode === 'compact'
                            ? 'min-w-[155px] max-w-[190px]'
                            : 'min-w-[180px] max-w-[215px]'
                        } ${hlCls}`}
                      >
                        <div className="flex items-start gap-2">
                          <span className="font-mono text-slate-400 tabular-nums w-5 shrink-0">
                            {idx + 1}.
                          </span>
                          <div className="min-w-0">
                            <div className="font-semibold text-slate-900 whitespace-normal break-words">
                              {row.commodity.namaKomoditas}
                            </div>
                            <div className="text-[11px] font-mono text-slate-500">
                              {row.commodity.kodeKomoditas}
                              {row.commodity.avgBobotSbh !== null
                                ? ` · Bobot ${formatNumber(row.commodity.avgBobotSbh, 2)}%`
                                : ` · Avg |Andil| ${formatNumber(row.commodity.avgAbsAndil, 4)}`}
                            </div>
                          </div>
                        </div>
                      </td>
                      {jejer20Sbh.columns.map((col) => {
                        const cell = row.cells[col.kodeKota];
                        const refVal = cell
                          ? sbhMetric === 'INFLASI'
                            ? cell.inflasi
                            : cell.andil
                          : 0;
                        return (
                          <td
                            key={`sbh-${row.commodity.kodeKomoditas}-${col.kodeKota}`}
                            className={`px-3 py-2 text-right border-r border-slate-100 font-mono tabular-nums whitespace-nowrap ${
                              !cell
                                ? 'bg-amber-200/70'
                                : col.regionLevel === 'PROVINSI'
                                ? 'bg-slate-50/70'
                                : ''
                            }`}
                          >
                            {cell ? (
                              sbhMetric === 'BOTH' ? (
                                <div className="leading-tight">
                                  <span
                                    className={`inline-block rounded px-1.5 py-0.5 font-bold ${
                                      cell.andil > 1e-6
                                        ? 'text-rose-600 bg-rose-50'
                                        : cell.andil < -1e-6
                                        ? 'text-emerald-600 bg-emerald-50'
                                        : 'text-slate-600'
                                    }`}
                                  >
                                    {formatAndil(cell.andil, 4)}
                                  </span>
                                  <div className="text-[10px] text-slate-500 mt-0.5">
                                    Inf: {formatSignedPct(cell.inflasi, 2)}
                                  </div>
                                </div>
                              ) : (
                                <span
                                  className={`inline-block rounded px-1.5 py-0.5 font-bold ${
                                    refVal > 1e-6
                                      ? 'text-rose-600 bg-rose-50'
                                      : refVal < -1e-6
                                      ? 'text-emerald-600 bg-emerald-50'
                                      : 'text-slate-600'
                                  }`}
                                >
                                  {sbhMetric === 'INFLASI'
                                    ? formatSignedPct(cell.inflasi, 2)
                                    : formatAndil(cell.andil, 4)}
                                </span>
                              )
                            ) : (
                              <span className="text-slate-500">—</span>
                            )}
                          </td>
                        );
                      })}
                    </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {sbhModalOpen && (
        <SbhTop20Modal
          catalog={catalog}
          lockedCodes={lockedSbhCodes}
          onSaveLockedCodes={onSaveLockedSbhCodes}
          onClose={() => setSbhModalOpen(false)}
        />
      )}
    </div>
  );
};
