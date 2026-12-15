import React, { useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Download,
  ImageDown,
  RotateCcw,
  SlidersHorizontal,
} from 'lucide-react';
import type { GlobalRilisFilter, RilisIndicator, RilisInflasiRecord } from '../../types/rilisInflasi';
import {
  detectTop20SbhCommodities,
  getAndilByIndicator,
  getCommodityCatalog,
  getInfByIndicator,
  getJejer20SbhMatrix,
  getJejerAnchored20Matrix,
  getKabKotaTop10,
  getKalbarRegionsInDatabase,
  type JejerAnchoredColumn,
  type JejerAnchoredRow,
  type JejerSbhRow,
} from '../../utils/rilisInflasiAnalytics';
import { formatFullBulanTahun, KALBAR_PROVINCE_CODE } from '../../utils/rilisInflasiParser';
import { formatAndil, formatNumber, formatSignedPct } from '../../utils/formatters';
import {
  downloadStructuredTableAsPng,
  exportTableToXlsx,
} from '../../utils/rilisExcelAndChartExport';
import { SbhTop20Modal } from './SbhTop20Modal';

type LintasSubTab = 'top10' | 'jejer' | 'sbh20';
type JejerCategoryFilter = 'ALL' | 'INFLASI' | 'DEFLASI';
type JejerSortConfig = { key: string; dir: 'asc' | 'desc' } | null;

function toggleColumnSort(
  current: JejerSortConfig,
  key: string,
  defaultDir: 'asc' | 'desc'
): JejerSortConfig {
  if (!current || current.key !== key) return { key, dir: defaultDir };
  if (current.dir === defaultDir) {
    return { key, dir: defaultDir === 'asc' ? 'desc' : 'asc' };
  }
  return null;
}

function getFilteredSortedJejerRows(
  matrix: {
    deflationRows: JejerAnchoredRow[];
    inflationRows: JejerAnchoredRow[];
  },
  categoryFilter: JejerCategoryFilter,
  sortConfig: JejerSortConfig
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
      const va = a.cells[regCode]?.andil ?? null;
      const vb = b.cells[regCode]?.andil ?? null;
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
  const [activeSubTab, setActiveSubTab] = useState<LintasSubTab>('top10');
  const [jejerLimit, setJejerLimit] = useState<10 | 20>(10);
  const [jejerIndicator, setJejerIndicator] = useState<RilisIndicator>(filter.indicator);
  const [jejerCategoryFilter, setJejerCategoryFilter] = useState<JejerCategoryFilter>('ALL');
  const [jejerSort, setJejerSort] = useState<Record<'MOM' | 'YOY', JejerSortConfig>>({
    MOM: null,
    YOY: null,
  });
  const [sbhSort, setSbhSort] = useState<JejerSortConfig>(null);
  const [sbhModalOpen, setSbhModalOpen] = useState(false);

  const regions = useMemo(() => getKalbarRegionsInDatabase(records), [records]);
  const activeTop10Region = useMemo(() => {
    if (regions.some((r) => r.kodeKota === filter.wilayah)) return filter.wilayah;
    const ptk = regions.find((r) => r.kodeKota === '6171');
    return ptk?.kodeKota ?? regions[0]?.kodeKota ?? KALBAR_PROVINCE_CODE;
  }, [regions, filter.wilayah]);

  const activeProvinsi = KALBAR_PROVINCE_CODE;
  const periodLabel = formatFullBulanTahun(filter.tahun, filter.bulan);
  const indicatorLabel = filter.indicator === 'MOM' ? 'MtM' : 'YoY';

  const top10Wilayah = useMemo(
    () => getKabKotaTop10(records, filter.tahun, filter.bulan, activeTop10Region, filter.indicator),
    [records, filter.tahun, filter.bulan, activeTop10Region, filter.indicator]
  );

  const jejerMatrix = useMemo(
    () => getJejerAnchored20Matrix(records, filter.tahun, filter.bulan, jejerIndicator, jejerLimit),
    [records, filter.tahun, filter.bulan, jejerIndicator, jejerLimit]
  );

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
        filter.indicator,
        top20Sbh.items
      ),
    [records, filter.tahun, filter.bulan, activeProvinsi, filter.indicator, top20Sbh.items]
  );

  const currentJejerSort = jejerSort[jejerIndicator];
  const displayJejerRows = useMemo(
    () => getFilteredSortedJejerRows(jejerMatrix, jejerCategoryFilter, currentJejerSort),
    [jejerMatrix, jejerCategoryFilter, currentJejerSort]
  );

  const showSplitBoundary =
    jejerCategoryFilter === 'ALL' &&
    currentJejerSort === null &&
    jejerMatrix.deflationRows.length > 0 &&
    jejerMatrix.inflationRows.length > 0;
  const firstInfIdx = jejerMatrix.deflationRows.length;

  const filteredSortedSbhRows: JejerSbhRow[] = useMemo(() => {
    const anchorCol =
      jejer20Sbh.columns.find((c) => c.kodeKota === KALBAR_PROVINCE_CODE)?.kodeKota ??
      jejer20Sbh.columns[0]?.kodeKota ??
      KALBAR_PROVINCE_CODE;

    const filtered = jejer20Sbh.rows.filter((row) => {
      if (jejerCategoryFilter === 'ALL') return true;
      const val = row.cells[anchorCol]?.andil ?? null;
      if (val === null) return false;
      return jejerCategoryFilter === 'INFLASI' ? val > 1e-6 : val < -1e-6;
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
        const va = a.cells[regCode]?.andil ?? null;
        const vb = b.cells[regCode]?.andil ?? null;
        if (va === null && vb === null) return 0;
        if (va === null) return 1;
        if (vb === null) return -1;
        return sbhSort.dir === 'asc' ? va - vb : vb - va;
      }
      return 0;
    });
  }, [jejer20Sbh.rows, jejer20Sbh.columns, jejerCategoryFilter, sbhSort]);

  const activeTop10RegionName =
    regions.find((r) => r.kodeKota === activeTop10Region)?.namaKota ?? activeTop10Region;
  const activeProvName = 'KALIMANTAN BARAT';

  const handleExportKabTop10 = () => {
    const rows: Array<Array<string | number>> = [];
    for (let i = 0; i < 10; i++) {
      const inf = top10Wilayah.topInflation[i];
      const def = top10Wilayah.topDeflation[i];
      rows.push([
        i + 1,
        inf ? inf.kodeKomoditas : '',
        inf ? inf.namaKomoditas : '',
        inf ? Number(getInfByIndicator(inf, filter.indicator).toFixed(2)) : '',
        inf ? Number(getAndilByIndicator(inf, filter.indicator).toFixed(4)) : '',
        def ? def.kodeKomoditas : '',
        def ? def.namaKomoditas : '',
        def ? Number(getInfByIndicator(def, filter.indicator).toFixed(2)) : '',
        def ? Number(getAndilByIndicator(def, filter.indicator).toFixed(4)) : '',
      ]);
    }
    exportTableToXlsx({
      fileName: `Top10_Komoditas_${activeTop10Region}_${indicatorLabel}_${filter.tahun}_${filter.bulan}.xlsx`,
      sheetName: 'Top10_Wilayah',
      title: `TOP 10 KOMODITAS PENDORONG INFLASI & DEFLASI — ${activeTop10RegionName}`,
      subtitle: `Periode: ${periodLabel} · Indikator: ${indicatorLabel}`,
      headers: [
        'Peringkat',
        'Kode (Inf)',
        'Komoditas Inflasi (+)',
        `Inflasi ${indicatorLabel} (%) [Inf]`,
        `Andil ${indicatorLabel} [Inf]`,
        'Kode (Def)',
        'Komoditas Deflasi (-)',
        `Inflasi ${indicatorLabel} (%) [Def]`,
        `Andil ${indicatorLabel} [Def]`,
      ],
      rows,
    });
  };

  const handleDownloadKabTop10Png = (mode: 'BOTH' | 'INFLASI' | 'DEFLASI' = 'BOTH') => {
    if (mode === 'INFLASI') {
      downloadStructuredTableAsPng({
        fileName: `Top10_Pendorong_Inflasi_${activeTop10Region}_${indicatorLabel}_${filter.tahun}_${filter.bulan}.png`,
        title: `Top 10 Komoditas Pendorong Inflasi (${indicatorLabel}) — ${activeTop10RegionName}`,
        subtitle: `${periodLabel} · Pendorong Inflasi Positif (+)`,
        headerTheme: 'slate',
        columns: [
          { key: 'no', label: 'No', align: 'center', minWidth: 44 },
          { key: 'komoditas', label: 'Komoditas', align: 'left', minWidth: 250 },
          { key: 'inf', label: `Inf ${indicatorLabel}`, align: 'right', minWidth: 100 },
          { key: 'andil', label: `Andil ${indicatorLabel}`, align: 'right', minWidth: 110, highlightHeader: true },
        ],
        rows: top10Wilayah.topInflation.map((r, idx) => ({
          cells: [
            { text: String(idx + 1), mono: true, color: '#64748b' },
            { text: r.namaKomoditas, bold: true, color: '#0f172a' },
            {
              text: formatSignedPct(getInfByIndicator(r, filter.indicator), 2),
              mono: true,
              color: '#334155',
            },
            {
              text: formatAndil(getAndilByIndicator(r, filter.indicator), 4),
              mono: true,
              bold: true,
              color: '#be123c',
              bgColor: '#fff1f2',
            },
          ],
        })),
      });
      return;
    }

    if (mode === 'DEFLASI') {
      downloadStructuredTableAsPng({
        fileName: `Top10_Pendorong_Deflasi_${activeTop10Region}_${indicatorLabel}_${filter.tahun}_${filter.bulan}.png`,
        title: `Top 10 Komoditas Pendorong Deflasi (${indicatorLabel}) — ${activeTop10RegionName}`,
        subtitle: `${periodLabel} · Penahan Inflasi / Deflasi Negatif (-)`,
        headerTheme: 'slate',
        columns: [
          { key: 'no', label: 'No', align: 'center', minWidth: 44 },
          { key: 'komoditas', label: 'Komoditas', align: 'left', minWidth: 250 },
          { key: 'inf', label: `Inf ${indicatorLabel}`, align: 'right', minWidth: 100 },
          { key: 'andil', label: `Andil ${indicatorLabel}`, align: 'right', minWidth: 110, highlightHeader: true },
        ],
        rows: top10Wilayah.topDeflation.map((r, idx) => ({
          cells: [
            { text: String(idx + 1), mono: true, color: '#64748b' },
            { text: r.namaKomoditas, bold: true, color: '#0f172a' },
            {
              text: formatSignedPct(getInfByIndicator(r, filter.indicator), 2),
              mono: true,
              color: '#334155',
            },
            {
              text: formatAndil(getAndilByIndicator(r, filter.indicator), 4),
              mono: true,
              bold: true,
              color: '#047857',
              bgColor: '#ecfdf5',
            },
          ],
        })),
      });
      return;
    }

    const rowCount = Math.max(
      top10Wilayah.topInflation.length,
      top10Wilayah.topDeflation.length
    );
    if (rowCount === 0) return;

    const combinedRows = Array.from({ length: rowCount }, (_, idx) => {
      const inf = top10Wilayah.topInflation[idx];
      const def = top10Wilayah.topDeflation[idx];
      return {
        cells: [
          { text: String(idx + 1), mono: true, color: '#64748b', bgColor: '#f8fafc' },
          { text: inf ? inf.namaKomoditas : '—', bold: Boolean(inf), color: inf ? '#0f172a' : '#94a3b8' },
          {
            text: inf ? formatSignedPct(getInfByIndicator(inf, filter.indicator), 2) : '—',
            mono: true,
            color: inf ? '#334155' : '#94a3b8',
          },
          {
            text: inf ? formatAndil(getAndilByIndicator(inf, filter.indicator), 4) : '—',
            mono: true,
            bold: Boolean(inf),
            color: inf ? '#be123c' : '#94a3b8',
            bgColor: inf ? '#fff1f2' : '#ffffff',
          },
          { text: def ? def.namaKomoditas : '—', bold: Boolean(def), color: def ? '#0f172a' : '#94a3b8' },
          {
            text: def ? formatSignedPct(getInfByIndicator(def, filter.indicator), 2) : '—',
            mono: true,
            color: def ? '#334155' : '#94a3b8',
          },
          {
            text: def ? formatAndil(getAndilByIndicator(def, filter.indicator), 4) : '—',
            mono: true,
            bold: Boolean(def),
            color: def ? '#047857' : '#94a3b8',
            bgColor: def ? '#ecfdf5' : '#ffffff',
          },
        ],
      };
    });

    downloadStructuredTableAsPng({
      fileName: `Top10_Komoditas_${activeTop10Region}_${indicatorLabel}_${filter.tahun}_${filter.bulan}.png`,
      title: `Top 10 Komoditas Pendorong & Penahan (${indicatorLabel}) — ${activeTop10RegionName}`,
      subtitle: `${periodLabel} · Perbandingan Pendorong Inflasi (+) & Penahan/Deflasi (-)`,
      groupHeaders: [
        {
          startColIndex: 1,
          colSpan: 3,
          label: `Top 10 Pendorong Inflasi (${indicatorLabel}) · Positif (+)`,
          bgColor: '#ffe4e6',
          textColor: '#9f1239',
          borderColor: '#fecdd3',
          subHeaderBgColor: '#fff1f2',
          subHeaderTextColor: '#881337',
          dividerAfter: true,
        },
        {
          startColIndex: 4,
          colSpan: 3,
          label: `Top 10 Pendorong Deflasi (${indicatorLabel}) · Negatif (-)`,
          bgColor: '#d1fae5',
          textColor: '#065f46',
          borderColor: '#a7f3d0',
          subHeaderBgColor: '#ecfdf5',
          subHeaderTextColor: '#064e3b',
        },
      ],
      columns: [
        { key: 'no', label: 'No', align: 'center', minWidth: 44 },
        { key: 'inf_nama', label: 'Komoditas', align: 'left', minWidth: 210 },
        { key: 'inf_pct', label: `Inf ${indicatorLabel}`, align: 'right', minWidth: 88 },
        { key: 'inf_andil', label: `Andil ${indicatorLabel}`, align: 'right', minWidth: 98 },
        { key: 'def_nama', label: 'Komoditas', align: 'left', minWidth: 210 },
        { key: 'def_pct', label: `Inf ${indicatorLabel}`, align: 'right', minWidth: 88 },
        { key: 'def_andil', label: `Andil ${indicatorLabel}`, align: 'right', minWidth: 98 },
      ],
      rows: combinedRows,
    });
  };

  const handleExportJejerMatrix = (
    ind: RilisIndicator,
    columns: JejerAnchoredColumn[],
    rowsToExport: JejerAnchoredRow[]
  ) => {
    const indLabel = ind === 'MOM' ? 'MtM' : 'YoY';
    const catLabel =
      jejerCategoryFilter === 'INFLASI'
        ? 'Pendorong Inflasi (+)'
        : jejerCategoryFilter === 'DEFLASI'
        ? 'Penahan Inflasi (-)'
        : 'Penahan & Pendorong Inflasi';

    exportTableToXlsx({
      fileName: `Tabel_Jejer_${jejerLimit}_Andil_${indLabel}_Kalbar_${filter.tahun}_${filter.bulan}.xlsx`,
      sheetName: `Jejer_Andil_${indLabel}`,
      title: `TABEL JEJER ${jejerLimit} KOMODITAS — ANDIL ${indLabel.toUpperCase()} (${periodLabel})`,
      subtitle: `Provinsi Kalimantan Barat (6100) & Kab/Kota IHK · Kategori: ${catLabel}`,
      headers: [
        'Kode Komoditas',
        'Nama Komoditas',
        'Kategori',
        ...columns.map((c) => `${c.displayCode} (${c.shortName})`),
      ],
      rows: rowsToExport.map((row) => [
        row.kodeKomoditas,
        row.namaKomoditas,
        row.direction === 'DEFLASI' ? 'Penahan Inflasi (-)' : 'Pendorong Inflasi (+)',
        ...columns.map((col) => {
          const cell = row.cells[col.kodeKota];
          return cell ? Number(cell.andil.toFixed(4)) : null;
        }),
      ]),
    });
  };

  const handleDownloadJejerMatrixPng = () => {
    const indLabel = jejerIndicator === 'MOM' ? 'MtM' : 'YoY';
    const groupLabel = `Andil ${indLabel}`;
    const catLabel =
      jejerCategoryFilter === 'INFLASI'
        ? 'Pendorong Inflasi (+)'
        : jejerCategoryFilter === 'DEFLASI'
        ? 'Penahan Inflasi (-)'
        : 'Penahan & Pendorong Inflasi';

    downloadStructuredTableAsPng({
      fileName: `Tabel_Jejer_${jejerLimit}_Andil_${indLabel}_Kalbar_${filter.tahun}_${filter.bulan}.png`,
      title: `Tabel Jejer ${jejerLimit} Komoditas — ${groupLabel} (${periodLabel})`,
      subtitle: `Provinsi Kalimantan Barat (6100) & Kab/Kota IHK · Kategori: ${catLabel}`,
      headerTheme: 'amber',
      groupHeader: {
        startColIndex: 2,
        label: groupLabel,
        bgColor: '#fbbf24',
        textColor: '#0f172a',
      },
      columns: [
        { key: 'kode', label: 'Kode Komoditas', align: 'center', minWidth: 112 },
        { key: 'nama', label: 'Nama Komoditas', align: 'left', minWidth: 230 },
        ...jejerMatrix.columns.map((col) => ({
          key: col.kodeKota,
          codeLabel: col.displayCode,
          label: col.shortName,
          align: 'right' as const,
          minWidth: 102,
          highlightHeader: col.kodeKota === KALBAR_PROVINCE_CODE,
        })),
      ],
      rows: displayJejerRows.map((row, rIdx) => ({
        topBorderColor: showSplitBoundary && rIdx === firstInfIdx ? '#047857' : undefined,
        cells: [
          { text: row.kodeKomoditas, mono: true, color: '#1e293b' },
          { text: row.namaKomoditas, bold: true, color: '#0f172a' },
          ...jejerMatrix.columns.map((col) => {
            const cell = row.cells[col.kodeKota];
            if (!cell) {
              return { text: '', bgColor: '#fcd34d' };
            }
            const isAnchor = col.kodeKota === KALBAR_PROVINCE_CODE;
            return {
              text: formatNumber(cell.andil, 4),
              mono: true,
              bold: isAnchor,
              bgColor: isAnchor ? '#f8fafc' : '#ffffff',
              color: '#0f172a',
            };
          }),
        ],
      })),
    });
  };

  const handleExportJejerSbh = () => {
    const headers = [
      'No',
      'Kode',
      'Nama Komoditas SBH',
      'Bobot / Avg |Andil|',
      ...jejer20Sbh.columns.map((col) => `${col.namaKota} - Andil ${indicatorLabel}`),
    ];
    const rows: Array<Array<string | number>> = filteredSortedSbhRows.map((r, idx) => [
      idx + 1,
      r.commodity.kodeKomoditas,
      r.commodity.namaKomoditas,
      r.commodity.avgBobotSbh !== null
        ? Number(r.commodity.avgBobotSbh.toFixed(2))
        : Number(r.commodity.avgAbsAndil.toFixed(4)),
      ...jejer20Sbh.columns.map((col): string | number => {
        const cell = r.cells[col.kodeKota];
        return cell ? Number(cell.andil.toFixed(4)) : '';
      }),
    ]);

    exportTableToXlsx({
      fileName: `Tabel_Jejer_20_SBH_${activeProvinsi}_${indicatorLabel}_${filter.tahun}_${filter.bulan}.xlsx`,
      sheetName: 'Jejer_20_SBH',
      title: `TABEL JEJER 20 KOMODITAS ANDIL TERBESAR SBH — PROVINSI ${activeProvName}`,
      subtitle: `Periode: ${periodLabel} · Indikator: ${indicatorLabel} · Basis: ${top20Sbh.basisLabel}`,
      headers,
      rows,
    });
  };

  const handleDownloadJejerSbhPng = () => {
    downloadStructuredTableAsPng({
      fileName: `Tabel_Jejer_20_SBH_${activeProvinsi}_${indicatorLabel}_${filter.tahun}_${filter.bulan}.png`,
      title: `Tabel Jejer 20 Komoditas Andil Terbesar SBH (${indicatorLabel}) — ${periodLabel}`,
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
          minWidth: 112,
          highlightHeader: col.regionLevel === 'PROVINSI',
        })),
      ],
      rows: filteredSortedSbhRows.map((row, idx) => ({
        cells: [
          { text: String(idx + 1), mono: true, color: '#64748b' },
          { text: row.commodity.namaKomoditas, bold: true, color: '#0f172a' },
          ...jejer20Sbh.columns.map((col) => {
            const cell = row.cells[col.kodeKota];
            if (!cell) {
              return { text: '—', bgColor: '#fde68a', color: '#475569', mono: true };
            }
            const valColor =
              cell.andil > 0.000001
                ? '#be123c'
                : cell.andil < -0.000001
                ? '#047857'
                : '#334155';
            return {
              text: formatAndil(cell.andil, 4),
              mono: true,
              bold: true,
              color: valColor,
              bgColor: col.regionLevel === 'PROVINSI' ? '#f0f9ff' : '#ffffff',
            };
          }),
        ],
      })),
    });
  };

  const renderSortIcon = (sortCfg: JejerSortConfig, key: string) => {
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
              { id: 'top10', label: '1. Top 10 per Kab/Kota' },
              { id: 'jejer', label: '2. Tabel Jejer 10 Komoditas' },
              { id: 'sbh20', label: '3. Tabel Jejer 20 Komoditas SBH' },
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

      {/* Sub-Tab 1: Top 10 per Kab/Kota */}
      {activeSubTab === 'top10' && (
        <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-6 py-4">
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                Top 10 Komoditas Pendorong &amp; Penahan ({indicatorLabel}) — {activeTop10RegionName}
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                {periodLabel} · Wilayah mengikuti filter global di atas
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => handleDownloadKabTop10Png('BOTH')}
                disabled={
                  top10Wilayah.topInflation.length === 0 &&
                  top10Wilayah.topDeflation.length === 0
                }
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 hover:border-slate-300 disabled:opacity-50 transition-colors whitespace-nowrap"
              >
                <ImageDown className="h-3.5 w-3.5" />
                <span>Download PNG</span>
              </button>
              <button
                type="button"
                onClick={handleExportKabTop10}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 hover:border-slate-300 transition-colors whitespace-nowrap"
              >
                <Download className="h-3.5 w-3.5" />
                <span>Export Excel</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 divide-y lg:divide-y-0 lg:divide-x divide-slate-200">
            {/* Top 10 Inflasi */}
            <div className="min-w-0">
              <div className="bg-slate-50/70 border-b border-slate-200 px-5 py-2.5 flex items-center justify-between gap-2">
                <span className="text-sm font-bold text-slate-800">
                  Top 10 Pendorong Inflasi ({indicatorLabel})
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleDownloadKabTop10Png('INFLASI')}
                    disabled={top10Wilayah.topInflation.length === 0}
                    title="Download PNG Top 10 Pendorong Inflasi"
                    className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-0.5 text-[11px] font-semibold text-slate-600 hover:bg-slate-50 hover:border-slate-300 disabled:opacity-40 transition-colors"
                  >
                    <ImageDown className="h-3 w-3" />
                    <span>PNG</span>
                  </button>
                  <span className="rounded-full bg-rose-50 px-2.5 py-0.5 text-[11px] font-semibold text-rose-600">
                    Positif (+)
                  </span>
                </div>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full table-fixed text-sm border-collapse">
                  <thead className="bg-slate-50 text-slate-600 text-xs border-b border-slate-200">
                    <tr>
                      <th className="px-3 py-2.5 text-center font-semibold w-12">No</th>
                      <th className="px-3 py-2.5 text-left font-semibold">Komoditas</th>
                      <th className="px-3 py-2.5 text-right font-semibold w-28 whitespace-nowrap">
                        Inf {indicatorLabel}
                      </th>
                      <th className="px-3 py-2.5 text-right font-semibold w-32 whitespace-nowrap">
                        Andil {indicatorLabel}
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {top10Wilayah.topInflation.length === 0 ? (
                      <tr>
                        <td colSpan={4} className="px-4 py-8 text-center text-slate-500 text-xs">
                          Tidak ada komoditas pendorong inflasi pada periode ini.
                        </td>
                      </tr>
                    ) : (
                      top10Wilayah.topInflation.map((r, idx) => (
                        <tr key={`t10inf-${r.kodeKomoditas}`} className="hover:bg-slate-50/80">
                          <td className="px-3 py-2.5 text-center font-mono text-slate-400 tabular-nums">
                            {idx + 1}
                          </td>
                          <td className="px-3 py-2.5 font-semibold text-slate-900 truncate" title={r.namaKomoditas}>
                            {r.namaKomoditas}
                          </td>
                          <td className="px-3 py-2.5 text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                            {formatSignedPct(getInfByIndicator(r, filter.indicator), 2)}
                          </td>
                          <td className="px-3 py-2.5 text-right font-mono tabular-nums whitespace-nowrap">
                            <span className="inline-block rounded px-2 py-0.5 font-bold text-rose-600 bg-rose-50">
                              {formatAndil(getAndilByIndicator(r, filter.indicator), 4)}
                            </span>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Top 10 Deflasi */}
            <div className="min-w-0">
              <div className="bg-slate-50/70 border-b border-slate-200 px-5 py-2.5 flex items-center justify-between gap-2">
                <span className="text-sm font-bold text-slate-800">
                  Top 10 Pendorong Deflasi ({indicatorLabel})
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleDownloadKabTop10Png('DEFLASI')}
                    disabled={top10Wilayah.topDeflation.length === 0}
                    title="Download PNG Top 10 Pendorong Deflasi"
                    className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-0.5 text-[11px] font-semibold text-slate-600 hover:bg-slate-50 hover:border-slate-300 disabled:opacity-40 transition-colors"
                  >
                    <ImageDown className="h-3 w-3" />
                    <span>PNG</span>
                  </button>
                  <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-600">
                    Negatif (-)
                  </span>
                </div>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full table-fixed text-sm border-collapse">
                  <thead className="bg-slate-50 text-slate-600 text-xs border-b border-slate-200">
                    <tr>
                      <th className="px-3 py-2.5 text-center font-semibold w-12">No</th>
                      <th className="px-3 py-2.5 text-left font-semibold">Komoditas</th>
                      <th className="px-3 py-2.5 text-right font-semibold w-28 whitespace-nowrap">
                        Inf {indicatorLabel}
                      </th>
                      <th className="px-3 py-2.5 text-right font-semibold w-32 whitespace-nowrap">
                        Andil {indicatorLabel}
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {top10Wilayah.topDeflation.length === 0 ? (
                      <tr>
                        <td colSpan={4} className="px-4 py-8 text-center text-slate-500 text-xs">
                          Tidak ada komoditas pendorong deflasi pada periode ini.
                        </td>
                      </tr>
                    ) : (
                      top10Wilayah.topDeflation.map((r, idx) => (
                        <tr key={`t10def-${r.kodeKomoditas}`} className="hover:bg-slate-50/80">
                          <td className="px-3 py-2.5 text-center font-mono text-slate-400 tabular-nums">
                            {idx + 1}
                          </td>
                          <td className="px-3 py-2.5 font-semibold text-slate-900 truncate" title={r.namaKomoditas}>
                            {r.namaKomoditas}
                          </td>
                          <td className="px-3 py-2.5 text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                            {formatSignedPct(getInfByIndicator(r, filter.indicator), 2)}
                          </td>
                          <td className="px-3 py-2.5 text-right font-mono tabular-nums whitespace-nowrap">
                            <span className="inline-block rounded px-2 py-0.5 font-bold text-emerald-600 bg-emerald-50">
                              {formatAndil(getAndilByIndicator(r, filter.indicator), 4)}
                            </span>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* Sub-Tab 2: Tabel Jejer 10 (atau 20) Komoditas */}
      {activeSubTab === 'jejer' && (
        <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-6 py-4">
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                Tabel Jejer {jejerLimit} Komoditas — Andil {jejerIndicator === 'MOM' ? 'MtM' : 'YoY'} ({periodLabel})
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Menampilkan {displayJejerRows.length} komoditas · Klik header kolom untuk urutkan (↑↓) · Sel kuning = tidak masuk paket SBH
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
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 hover:border-slate-300 disabled:opacity-50 transition-colors whitespace-nowrap"
              >
                <ImageDown className="h-3.5 w-3.5" />
                <span>Download PNG</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  handleExportJejerMatrix(jejerIndicator, jejerMatrix.columns, displayJejerRows)
                }
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 hover:border-slate-300 transition-colors whitespace-nowrap"
              >
                <Download className="h-3.5 w-3.5" />
                <span>Export Excel</span>
              </button>
            </div>
          </div>

          {/* Card Sub-Toolbar */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-slate-50/70 px-5 py-2.5">
            <div className="inline-flex items-center rounded-lg bg-white border border-slate-200 p-0.5">
              {(
                [
                  { id: 'ALL', label: 'Semua' },
                  { id: 'INFLASI', label: 'Pendorong (+)' },
                  { id: 'DEFLASI', label: 'Penahan (-)' },
                ] as const
              ).map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setJejerCategoryFilter(cat.id)}
                  className={`rounded-md px-2.5 py-1 text-xs font-semibold transition-colors whitespace-nowrap ${
                    jejerCategoryFilter === cat.id
                      ? cat.id === 'INFLASI'
                        ? 'bg-rose-600 text-white'
                        : cat.id === 'DEFLASI'
                        ? 'bg-emerald-600 text-white'
                        : 'bg-slate-900 text-white'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {cat.label}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex items-center rounded-lg bg-white border border-slate-200 p-0.5">
                {(['MOM', 'YOY'] as const).map((ind) => (
                  <button
                    key={`ji-${ind}`}
                    type="button"
                    onClick={() => setJejerIndicator(ind)}
                    className={`rounded-md px-2.5 py-1 text-xs font-semibold transition-colors whitespace-nowrap ${
                      jejerIndicator === ind
                        ? 'bg-slate-900 text-white'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {ind === 'MOM' ? 'Andil MtM' : 'Andil YoY'}
                  </button>
                ))}
              </div>

              <div className="inline-flex items-center rounded-lg bg-white border border-slate-200 p-0.5">
                {([10, 20] as const).map((lim) => (
                  <button
                    key={`jl-${lim}`}
                    type="button"
                    onClick={() => setJejerLimit(lim)}
                    className={`rounded-md px-2.5 py-1 text-xs font-semibold transition-colors whitespace-nowrap ${
                      jejerLimit === lim
                        ? 'bg-slate-900 text-white'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {lim} Komoditas
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="overflow-x-auto max-h-[680px]">
            <table className="min-w-full text-xs border-collapse">
              <thead className="sticky top-0 z-20">
                <tr>
                  <th
                    rowSpan={2}
                    className="sticky left-0 z-30 bg-slate-50 text-slate-800 px-2.5 py-2 text-center font-semibold border-b border-r border-slate-200 w-[116px] min-w-[116px]"
                  >
                    <button
                      type="button"
                      onClick={() => handleJejerHeaderSort('kode', 'asc')}
                      className="inline-flex items-center justify-center gap-1 w-full hover:text-slate-950"
                    >
                      <span>Kode</span>
                      {renderSortIcon(currentJejerSort, 'kode')}
                    </button>
                  </th>
                  <th
                    rowSpan={2}
                    className="sticky left-[116px] z-30 bg-slate-50 text-slate-800 px-3 py-2 text-left font-semibold border-b border-r border-slate-300 min-w-[230px]"
                  >
                    <button
                      type="button"
                      onClick={() => handleJejerHeaderSort('nama', 'asc')}
                      className="inline-flex items-center justify-between gap-2 w-full hover:text-slate-950"
                    >
                      <span>Nama Komoditas</span>
                      {renderSortIcon(currentJejerSort, 'nama')}
                    </button>
                  </th>
                  <th
                    colSpan={jejerMatrix.columns.length}
                    className="bg-slate-100 text-slate-800 px-3 py-1.5 text-center font-bold border-b border-slate-200"
                  >
                    Andil {jejerIndicator === 'MOM' ? 'MtM' : 'YoY'}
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
                        className={`px-2.5 py-1.5 text-right font-semibold border-b border-r border-slate-200 min-w-[108px] whitespace-nowrap transition-colors ${
                          isActiveSort
                            ? 'bg-sky-50 text-slate-950'
                            : col.kodeKota === KALBAR_PROVINCE_CODE
                            ? 'bg-slate-100 text-slate-900'
                            : 'bg-slate-50 text-slate-800'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => handleJejerHeaderSort(sortKey, defaultDir)}
                          className="inline-flex items-center justify-end gap-1.5 w-full hover:text-slate-950"
                        >
                          <div className="text-right">
                            <div className="font-mono text-xs">{col.displayCode}</div>
                            <div className="text-[10px] font-medium text-slate-500">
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
                    return (
                      <tr
                        key={`jr-${row.direction}-${row.kodeKomoditas}`}
                        className={`hover:bg-slate-50 ${
                          isBoundary ? 'border-t-2 border-emerald-700' : 'border-t border-slate-200'
                        }`}
                      >
                        <td className="sticky left-0 z-10 bg-white px-2.5 py-2 font-mono text-slate-700 border-r border-slate-200 whitespace-nowrap w-[116px] min-w-[116px]">
                          {row.kodeKomoditas}
                        </td>
                        <td className="sticky left-[116px] z-10 bg-white px-3 py-2 font-semibold text-slate-900 border-r-2 border-slate-700 whitespace-nowrap">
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
                          return (
                            <td
                              key={`jc-${row.kodeKomoditas}-${col.kodeKota}`}
                              className={`px-2.5 py-2 text-right font-mono tabular-nums border-r border-slate-200 whitespace-nowrap ${
                                isAnchor ? 'font-bold bg-slate-50/80' : ''
                              } ${
                                cell.andil > 1e-6
                                  ? 'text-rose-600'
                                  : cell.andil < -1e-6
                                  ? 'text-emerald-600'
                                  : 'text-slate-700'
                              }`}
                            >
                              {formatNumber(cell.andil, 4)}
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
        <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-6 py-4">
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                Tabel Jejer 20 Komoditas Andil Terbesar SBH ({indicatorLabel})
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Provinsi {activeProvName} &amp; Kab/Kota ({filteredSortedSbhRows.length} komoditas) · Basis:{' '}
                <strong className="text-slate-700">{top20Sbh.basisLabel}</strong>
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
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 hover:border-slate-300 whitespace-nowrap"
              >
                <SlidersHorizontal className="h-3.5 w-3.5" />
                <span>Atur 20 Komoditas SBH</span>
              </button>
              <button
                type="button"
                onClick={handleDownloadJejerSbhPng}
                disabled={filteredSortedSbhRows.length === 0}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 hover:border-slate-300 disabled:opacity-50 transition-colors whitespace-nowrap"
              >
                <ImageDown className="h-3.5 w-3.5" />
                <span>Download PNG</span>
              </button>
              <button
                type="button"
                onClick={handleExportJejerSbh}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 hover:border-slate-300 transition-colors whitespace-nowrap"
              >
                <Download className="h-3.5 w-3.5" />
                <span>Export Excel</span>
              </button>
            </div>
          </div>

          <div className="overflow-x-auto max-h-[640px]">
            <table className="min-w-full text-xs border-collapse">
              <thead className="bg-slate-50 text-slate-700 sticky top-0 z-20 border-b border-slate-200">
                <tr>
                  <th className="sticky left-0 z-30 bg-slate-50 px-3 py-2.5 text-left font-bold border-r border-slate-200 min-w-[260px]">
                    <button
                      type="button"
                      onClick={() => setSbhSort((prev) => toggleColumnSort(prev, 'nama', 'asc'))}
                      className="inline-flex items-center justify-between gap-2 w-full hover:text-slate-950"
                    >
                      <span>Komoditas Andil Terbesar SBH</span>
                      {renderSortIcon(sbhSort, 'nama')}
                    </button>
                  </th>
                  {jejer20Sbh.columns.map((col) => {
                    const sortKey = `region:${col.kodeKota}`;
                    const defaultDir = jejerCategoryFilter === 'DEFLASI' ? 'asc' : 'desc';
                    return (
                      <th
                        key={`sbh-col-${col.kodeKota}`}
                        className={`px-3 py-2.5 text-right font-bold border-r border-slate-200 min-w-[116px] whitespace-nowrap ${
                          col.regionLevel === 'PROVINSI' ? 'bg-slate-100 text-slate-900' : ''
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() =>
                            setSbhSort((prev) => toggleColumnSort(prev, sortKey, defaultDir))
                          }
                          className="inline-flex items-center justify-end gap-1.5 w-full hover:text-slate-950"
                        >
                          <div className="text-right">
                            <div className="font-mono text-[11px] text-slate-500">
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
                  filteredSortedSbhRows.map((row, idx) => (
                    <tr key={`sbh-${row.commodity.kodeKomoditas}`} className="hover:bg-slate-50">
                      <td className="sticky left-0 z-10 bg-white px-3 py-2 border-r border-slate-200">
                        <div className="flex items-start gap-2">
                          <span className="font-mono text-slate-400 tabular-nums w-5 shrink-0">
                            {idx + 1}.
                          </span>
                          <div className="min-w-0">
                            <div className="font-semibold text-slate-900 truncate max-w-[220px]">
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
                            ) : (
                              <span className="text-slate-500">—</span>
                            )}
                          </td>
                        );
                      })}
                    </tr>
                  ))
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
