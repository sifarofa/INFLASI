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
  const regions = useMemo(() => getKalbarRegionsInDatabase(records), [records]);

  const kabKotaOptions = useMemo(
    () => regions.filter((r) => r.regionLevel === 'KABKOTA'),
    [regions]
  );

  const defaultKabKota = useMemo(() => {
    const ptk = kabKotaOptions.find((r) => r.kodeKota === '6171');
    return ptk?.kodeKota ?? kabKotaOptions[0]?.kodeKota ?? regions[0]?.kodeKota ?? '';
  }, [kabKotaOptions, regions]);

  const [selectedKabKota, setSelectedKabKota] = useState<string>(defaultKabKota);
  const activeKabKota = (kabKotaOptions.length > 0 ? kabKotaOptions : regions).some(
    (r) => r.kodeKota === selectedKabKota
  )
    ? selectedKabKota
    : defaultKabKota;

  const activeProvinsi = KALBAR_PROVINCE_CODE;

  const [sbhModalOpen, setSbhModalOpen] = useState(false);
  const [jejerViewMode, setJejerViewMode] = useState<'BOTH' | 'MOM' | 'YOY'>('BOTH');
  const [jejerCategoryFilter, setJejerCategoryFilter] = useState<JejerCategoryFilter>('ALL');
  const [jejerSort, setJejerSort] = useState<Record<'MOM' | 'YOY', JejerSortConfig>>({
    MOM: null,
    YOY: null,
  });
  const [sbhSort, setSbhSort] = useState<JejerSortConfig>(null);

  const periodLabel = formatFullBulanTahun(filter.tahun, filter.bulan);
  const indicatorLabel = filter.indicator === 'MOM' ? 'MtM' : 'YoY';

  const top10KabKota = useMemo(
    () => getKabKotaTop10(records, filter.tahun, filter.bulan, activeKabKota, filter.indicator),
    [records, filter.tahun, filter.bulan, activeKabKota, filter.indicator]
  );

  const jejerMtM = useMemo(
    () => getJejerAnchored20Matrix(records, filter.tahun, filter.bulan, 'MOM', 20),
    [records, filter.tahun, filter.bulan]
  );

  const jejerYoY = useMemo(
    () => getJejerAnchored20Matrix(records, filter.tahun, filter.bulan, 'YOY', 20),
    [records, filter.tahun, filter.bulan]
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

  const activeKabKotaName =
    regions.find((r) => r.kodeKota === activeKabKota)?.namaKota ?? activeKabKota;
  const activeProvName = 'KALIMANTAN BARAT';

  const handleExportKabTop10 = () => {
    const rows: Array<Array<string | number>> = [];
    for (let i = 0; i < 10; i++) {
      const inf = top10KabKota.topInflation[i];
      const def = top10KabKota.topDeflation[i];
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
      fileName: `Top10_Komoditas_${activeKabKota}_${indicatorLabel}_${filter.tahun}_${filter.bulan}.xlsx`,
      sheetName: 'Top10_KabKota',
      title: `TOP 10 KOMODITAS PENDORONG INFLASI & DEFLASI — ${activeKabKotaName}`,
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
    const headers = [
      'Kode Komoditas',
      'Nama Komoditas',
      'Kategori',
      ...columns.map((c) => `${c.displayCode} (${c.shortName})`),
    ];

    const rows: Array<Array<string | number | null>> = rowsToExport.map((row) => [
      row.kodeKomoditas,
      row.namaKomoditas,
      row.direction === 'DEFLASI' ? 'Penahan Inflasi (-)' : 'Pendorong Inflasi (+)',
      ...columns.map((col) => {
        const cell = row.cells[col.kodeKota];
        return cell ? Number(cell.andil.toFixed(4)) : null;
      }),
    ]);

    exportTableToXlsx({
      fileName: `Tabel_Jejer_Andil_${indLabel}_Kalbar_${filter.tahun}_${filter.bulan}.xlsx`,
      sheetName: `Jejer_Andil_${indLabel}`,
      title: `TABEL JEJER KOMODITAS — ANDIL ${indLabel.toUpperCase()} (${periodLabel})`,
      subtitle: `Provinsi Kalimantan Barat (6100) & Kab/Kota IHK · Kategori: ${catLabel}`,
      headers,
      rows,
    });
  };

  const handleDownloadJejerMatrixPng = (
    ind: RilisIndicator,
    groupLabel: string,
    columns: JejerAnchoredColumn[],
    rowsToExport: JejerAnchoredRow[],
    showSplitBoundary: boolean,
    firstInfIdx: number
  ) => {
    const indLabel = ind === 'MOM' ? 'MtM' : 'YoY';
    const catLabel =
      jejerCategoryFilter === 'INFLASI'
        ? 'Pendorong Inflasi (+)'
        : jejerCategoryFilter === 'DEFLASI'
        ? 'Penahan Inflasi (-)'
        : 'Penahan & Pendorong Inflasi';

    downloadStructuredTableAsPng({
      fileName: `Tabel_Jejer_Andil_${indLabel}_Kalbar_${filter.tahun}_${filter.bulan}.png`,
      title: `Tabel Jejer 20 Komoditas — ${groupLabel} (${periodLabel})`,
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
        ...columns.map((col) => ({
          key: col.kodeKota,
          codeLabel: col.displayCode,
          label: col.shortName,
          align: 'right' as const,
          minWidth: 102,
          highlightHeader: col.kodeKota === KALBAR_PROVINCE_CODE,
        })),
      ],
      rows: rowsToExport.map((row, rIdx) => ({
        topBorderColor: showSplitBoundary && rIdx === firstInfIdx ? '#047857' : undefined,
        cells: [
          { text: row.kodeKomoditas, mono: true, color: '#1e293b' },
          { text: row.namaKomoditas, bold: true, color: '#0f172a' },
          ...columns.map((col) => {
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

  return (
    <div className="space-y-6">
      {/* 2.1 Top 10 Komoditas per Kab/Kota */}
      <section className="rounded-lg border border-slate-200 bg-white">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-4 py-3">
          <div>
            <h3 className="text-sm font-bold text-slate-900">
              1. Top 10 Komoditas & Nilai Andil per Kabupaten/Kota ({indicatorLabel})
            </h3>
            <p className="text-xs text-slate-500">
              Peringkat 1–10 komoditas pendorong Inflasi (+) dan Deflasi (-) untuk Kab/Kota terpilih pada {periodLabel}.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <label htmlFor="lw-kabkota" className="text-xs font-semibold text-slate-600">
              Kab/Kota:
            </label>
            <select
              id="lw-kabkota"
              value={activeKabKota}
              onChange={(e) => setSelectedKabKota(e.target.value)}
              className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-bold text-slate-900 max-w-xs"
            >
              {(kabKotaOptions.length > 0 ? kabKotaOptions : regions).map((r) => (
                <option key={r.kodeKota} value={r.kodeKota}>
                  {r.kodeKota} — {r.namaKota} ({r.provinsiNama})
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={handleExportKabTop10}
              className="inline-flex items-center gap-1.5 rounded-md bg-sky-700 px-3 py-1.5 text-xs font-bold text-white hover:bg-sky-800 whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Export Excel (.xlsx)</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 divide-y lg:divide-y-0 lg:divide-x divide-slate-200">
          {/* Top 10 Inflasi */}
          <div className="min-w-0">
            <div className="bg-rose-50/70 border-b border-slate-200 px-4 py-2.5 text-sm font-bold text-rose-900">
              Top 10 Pendorong Inflasi ({indicatorLabel}) — {activeKabKotaName}
            </div>
            <div className="overflow-x-auto">
              <table className="w-full table-fixed text-sm border-collapse">
                <thead className="bg-slate-50 text-slate-600 text-[13px] border-b border-slate-200">
                  <tr>
                    <th className="px-2.5 py-2.5 text-center font-semibold w-12">No</th>
                    <th className="px-3 py-2.5 text-left font-semibold">Komoditas</th>
                    <th className="px-3 py-2.5 text-right font-semibold w-28 whitespace-nowrap">Inf {indicatorLabel}</th>
                    <th className="px-3 py-2.5 text-right font-semibold w-32 whitespace-nowrap">Andil {indicatorLabel}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {top10KabKota.topInflation.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="px-4 py-6 text-center text-slate-500">
                        Tidak ada komoditas pendorong inflasi pada periode ini.
                      </td>
                    </tr>
                  ) : (
                    top10KabKota.topInflation.map((r, idx) => (
                      <tr key={`t10inf-${r.kodeKomoditas}`} className="hover:bg-slate-50">
                        <td className="px-2.5 py-2.5 text-center font-mono text-slate-500 tabular-nums">
                          {idx + 1}
                        </td>
                        <td className="px-3 py-2.5 font-semibold text-slate-900 truncate" title={r.namaKomoditas}>
                          {r.namaKomoditas}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                          {formatSignedPct(getInfByIndicator(r, filter.indicator), 2)}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono tabular-nums font-bold text-rose-700 whitespace-nowrap">
                          {formatAndil(getAndilByIndicator(r, filter.indicator), 4)}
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
            <div className="bg-emerald-50/70 border-b border-slate-200 px-4 py-2.5 text-sm font-bold text-emerald-900">
              Top 10 Pendorong Deflasi ({indicatorLabel}) — {activeKabKotaName}
            </div>
            <div className="overflow-x-auto">
              <table className="w-full table-fixed text-sm border-collapse">
                <thead className="bg-slate-50 text-slate-600 text-[13px] border-b border-slate-200">
                  <tr>
                    <th className="px-2.5 py-2.5 text-center font-semibold w-12">No</th>
                    <th className="px-3 py-2.5 text-left font-semibold">Komoditas</th>
                    <th className="px-3 py-2.5 text-right font-semibold w-28 whitespace-nowrap">Inf {indicatorLabel}</th>
                    <th className="px-3 py-2.5 text-right font-semibold w-32 whitespace-nowrap">Andil {indicatorLabel}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {top10KabKota.topDeflation.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="px-4 py-6 text-center text-slate-500">
                        Tidak ada komoditas pendorong deflasi pada periode ini.
                      </td>
                    </tr>
                  ) : (
                    top10KabKota.topDeflation.map((r, idx) => (
                      <tr key={`t10def-${r.kodeKomoditas}`} className="hover:bg-slate-50">
                        <td className="px-2.5 py-2.5 text-center font-mono text-slate-500 tabular-nums">
                          {idx + 1}
                        </td>
                        <td className="px-3 py-2.5 font-semibold text-slate-900 truncate" title={r.namaKomoditas}>
                          {r.namaKomoditas}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                          {formatSignedPct(getInfByIndicator(r, filter.indicator), 2)}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono tabular-nums font-bold text-emerald-700 whitespace-nowrap">
                          {formatAndil(getAndilByIndicator(r, filter.indicator), 4)}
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

      {/* Kalbar Scope, Category Filter & Display Switch Strip for Tabel Jejer */}
      <div className="rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="text-xs font-semibold text-slate-800">
          Cakupan Tabel Jejer: Prov. Kalimantan Barat (6100) &amp; Kab/Kota IHK di Kalbar ·{' '}
          <span className="font-mono text-slate-600">{periodLabel}</span>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {/* Category Filter: Pendorong / Penahan Inflasi */}
          <div className="flex items-center gap-1.5">
            <span className="text-xs font-semibold text-slate-600">Kategori:</span>
            <div className="inline-flex items-center rounded-md bg-white border border-slate-200 p-0.5">
              {(
                [
                  { id: 'ALL', label: 'Semua (Penahan & Pendorong)' },
                  { id: 'INFLASI', label: 'Pendorong Inflasi (+)' },
                  { id: 'DEFLASI', label: 'Penahan Inflasi (-)' },
                ] as const
              ).map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setJejerCategoryFilter(cat.id)}
                  className={`rounded px-2.5 py-1 text-xs font-semibold transition-colors whitespace-nowrap ${
                    jejerCategoryFilter === cat.id
                      ? cat.id === 'INFLASI'
                        ? 'bg-rose-700 text-white'
                        : cat.id === 'DEFLASI'
                        ? 'bg-emerald-700 text-white'
                        : 'bg-slate-900 text-white'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {cat.label}
                </button>
              ))}
            </div>
          </div>

          {/* Display Indicator Switch */}
          <div className="inline-flex items-center rounded-md bg-white border border-slate-200 p-0.5">
            {(
              [
                { id: 'BOTH', label: 'MtM & YoY' },
                { id: 'MOM', label: 'MtM Saja' },
                { id: 'YOY', label: 'YoY Saja' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setJejerViewMode(opt.id)}
                className={`rounded px-2.5 py-1 text-xs font-semibold transition-colors whitespace-nowrap ${
                  jejerViewMode === opt.id
                    ? 'bg-sky-700 text-white'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* 2.2 Tabel Jejer Andil MtM & Andil YoY (20 Komoditas Penahan & 20 Komoditas Pendorong) */}
      {(
        [
          {
            id: 'MOM' as const,
            show: jejerViewMode === 'BOTH' || jejerViewMode === 'MOM',
            title: '2A. Tabel Jejer 20 Komoditas Penahan & Pendorong Inflasi — Andil MtM',
            groupLabel: 'Andil MtM',
            matrix: jejerMtM,
          },
          {
            id: 'YOY' as const,
            show: jejerViewMode === 'BOTH' || jejerViewMode === 'YOY',
            title: '2B. Tabel Jejer 20 Komoditas Penahan & Pendorong Inflasi — Andil YoY',
            groupLabel: 'Andil YoY',
            matrix: jejerYoY,
          },
        ] as const
      )
        .filter((cfg) => cfg.show)
        .map((cfg) => {
          const currentSort = jejerSort[cfg.id];
          const displayRows = getFilteredSortedJejerRows(
            cfg.matrix,
            jejerCategoryFilter,
            currentSort
          );
          const showSplitBoundary =
            jejerCategoryFilter === 'ALL' &&
            currentSort === null &&
            cfg.matrix.deflationRows.length > 0 &&
            cfg.matrix.inflationRows.length > 0;
          const firstInfIdx = cfg.matrix.deflationRows.length;

          const renderSortIcon = (key: string) => {
            if (!currentSort || currentSort.key !== key) {
              return <ArrowUpDown className="h-3 w-3 opacity-45 shrink-0" />;
            }
            return currentSort.dir === 'asc' ? (
              <ArrowUp className="h-3 w-3 text-sky-700 shrink-0" />
            ) : (
              <ArrowDown className="h-3 w-3 text-sky-700 shrink-0" />
            );
          };

          const handleHeaderSort = (key: string, defaultDir: 'asc' | 'desc') => {
            setJejerSort((prev) => ({
              ...prev,
              [cfg.id]: toggleColumnSort(prev[cfg.id], key, defaultDir),
            }));
          };

          return (
            <section key={`jejer-${cfg.id}`} className="rounded-lg border border-slate-200 bg-white">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-4 py-3">
                <div>
                  <h3 className="text-sm font-bold text-slate-900">
                    {cfg.title} ({periodLabel})
                  </h3>
                  <p className="text-xs text-slate-500">
                    Menampilkan {displayRows.length} komoditas · Klik header kolom mana saja untuk mengurutkan (↑↓) · Sel kuning menandakan komoditas tidak tersedia di paket wilayah tersebut.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {currentSort && (
                    <button
                      type="button"
                      onClick={() =>
                        setJejerSort((prev) => ({ ...prev, [cfg.id]: null }))
                      }
                      className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      <span>Reset Urutan</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() =>
                      handleDownloadJejerMatrixPng(
                        cfg.id,
                        cfg.groupLabel,
                        cfg.matrix.columns,
                        displayRows,
                        showSplitBoundary,
                        firstInfIdx
                      )
                    }
                    disabled={displayRows.length === 0}
                    className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap"
                  >
                    <ImageDown className="h-3.5 w-3.5" />
                    <span>Download PNG</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleExportJejerMatrix(cfg.id, cfg.matrix.columns, displayRows)}
                    className="inline-flex items-center gap-1.5 rounded-md bg-sky-700 px-3 py-1.5 text-xs font-bold text-white hover:bg-sky-800 whitespace-nowrap"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>Export Excel (.xlsx)</span>
                  </button>
                </div>
              </div>

              <div className="overflow-x-auto max-h-[760px]">
                <table className="min-w-full text-xs border-collapse">
                  <thead className="sticky top-0 z-20">
                    <tr>
                      <th
                        rowSpan={2}
                        className="sticky left-0 z-30 bg-slate-100 text-slate-900 px-2.5 py-2 text-center font-bold border-b border-r border-slate-300 w-[116px] min-w-[116px]"
                      >
                        <button
                          type="button"
                          onClick={() => handleHeaderSort('kode', 'asc')}
                          className="inline-flex items-center justify-center gap-1 w-full hover:text-sky-800"
                          title="Urutkan berdasarkan Kode Komoditas"
                        >
                          <span>Kode Komoditas</span>
                          {renderSortIcon('kode')}
                        </button>
                      </th>
                      <th
                        rowSpan={2}
                        className="sticky left-[116px] z-30 bg-slate-100 text-slate-900 px-3 py-2 text-left font-bold border-b border-r-2 border-slate-700 min-w-[240px]"
                      >
                        <button
                          type="button"
                          onClick={() => handleHeaderSort('nama', 'asc')}
                          className="inline-flex items-center justify-between gap-2 w-full hover:text-sky-800"
                          title="Urutkan berdasarkan Nama Komoditas"
                        >
                          <span>Nama Komoditas</span>
                          {renderSortIcon('nama')}
                        </button>
                      </th>
                      <th
                        colSpan={cfg.matrix.columns.length}
                        className="bg-amber-400 text-slate-950 px-3 py-1.5 text-center font-bold border-b border-amber-500"
                      >
                        {cfg.groupLabel}
                      </th>
                    </tr>
                    <tr>
                      {cfg.matrix.columns.map((col) => {
                        const sortKey = `region:${col.kodeKota}`;
                        const isActiveSort = currentSort?.key === sortKey;
                        const defaultDir = jejerCategoryFilter === 'DEFLASI' ? 'asc' : 'desc';
                        return (
                          <th
                            key={`jh-${cfg.id}-${col.kodeKota}`}
                            className={`px-2.5 py-1.5 text-right font-bold border-b border-r border-slate-300 min-w-[108px] whitespace-nowrap transition-colors ${
                              isActiveSort ? 'bg-amber-200 text-slate-950' : 'bg-amber-100 text-slate-900'
                            }`}
                            title={`Urutkan berdasarkan Andil ${col.displayCode} (${col.namaKota})`}
                          >
                            <button
                              type="button"
                              onClick={() => handleHeaderSort(sortKey, defaultDir)}
                              className="inline-flex items-center justify-end gap-1.5 w-full hover:text-sky-900"
                            >
                              <div className="text-right">
                                <div className="font-mono text-xs">{col.displayCode}</div>
                                <div className="text-[10px] font-semibold text-slate-600">
                                  {col.shortName}
                                </div>
                              </div>
                              {renderSortIcon(sortKey)}
                            </button>
                          </th>
                        );
                      })}
                    </tr>
                  </thead>
                  <tbody>
                    {displayRows.length === 0 ? (
                      <tr>
                        <td
                          colSpan={2 + cfg.matrix.columns.length}
                          className="px-4 py-8 text-center text-slate-500"
                        >
                          Tidak ada komoditas untuk filter kategori ini pada {periodLabel}.
                        </td>
                      </tr>
                    ) : (
                      displayRows.map((row, rIdx) => {
                        const isBoundary = showSplitBoundary && rIdx === firstInfIdx;
                        return (
                          <tr
                            key={`jr-${cfg.id}-${row.direction}-${row.kodeKomoditas}`}
                            className={`hover:bg-sky-50/40 ${
                              isBoundary ? 'border-t-2 border-emerald-700' : 'border-t border-slate-200'
                            }`}
                          >
                            <td className="sticky left-0 z-10 bg-white px-2.5 py-1.5 font-mono text-slate-800 border-r border-slate-200 whitespace-nowrap w-[116px] min-w-[116px]">
                              {row.kodeKomoditas}
                            </td>
                            <td className="sticky left-[116px] z-10 bg-white px-3 py-1.5 font-semibold text-slate-900 border-r-2 border-slate-700 whitespace-nowrap">
                              {row.namaKomoditas}
                            </td>
                            {cfg.matrix.columns.map((col) => {
                              const cell = row.cells[col.kodeKota];
                              const isAnchor = col.kodeKota === cfg.matrix.anchorCode;
                              if (!cell) {
                                return (
                                  <td
                                    key={`jc-${cfg.id}-${row.kodeKomoditas}-${col.kodeKota}`}
                                    title={`${row.namaKomoditas} tidak tersedia di paket SBH ${col.displayCode} (${col.shortName})`}
                                    className="px-2.5 py-1.5 text-right font-mono border-r border-slate-200 bg-amber-300/85 text-slate-700"
                                  >
                                    &nbsp;
                                  </td>
                                );
                              }
                              return (
                                <td
                                  key={`jc-${cfg.id}-${row.kodeKomoditas}-${col.kodeKota}`}
                                  className={`px-2.5 py-1.5 text-right font-mono tabular-nums border-r border-slate-200 whitespace-nowrap ${
                                    isAnchor ? 'font-bold text-slate-950 bg-slate-50/70' : 'text-slate-900'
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
          );
        })}

      {/* 2.3 Tabel Jejer Khusus 20 Komoditas Andil Terbesar SBH */}
      <section className="rounded-lg border border-slate-200 bg-white">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-4 py-3">
          <div>
            <h3 className="text-sm font-bold text-slate-900">
              3. Tabel Jejer Khusus 20 Komoditas Andil Terbesar SBH ({indicatorLabel})
            </h3>
            <p className="text-xs text-slate-500">
              Provinsi {activeProvName} &amp; Kab/Kota ({filteredSortedSbhRows.length} komoditas) · Basis:{' '}
              <strong className="text-slate-700">{top20Sbh.basisLabel}</strong>
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {sbhSort && (
              <button
                type="button"
                onClick={() => setSbhSort(null)}
                className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>Reset Urutan</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setSbhModalOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-50 whitespace-nowrap"
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              <span>Atur / Kunci 20 Komoditas SBH</span>
            </button>
            <button
              type="button"
              onClick={handleDownloadJejerSbhPng}
              disabled={filteredSortedSbhRows.length === 0}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap"
            >
              <ImageDown className="h-3.5 w-3.5" />
              <span>Download PNG</span>
            </button>
            <button
              type="button"
              onClick={handleExportJejerSbh}
              className="inline-flex items-center gap-1.5 rounded-md bg-sky-700 px-3 py-1.5 text-xs font-bold text-white hover:bg-sky-800 whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Export Excel (.xlsx)</span>
            </button>
          </div>
        </div>

        <div className="overflow-x-auto max-h-[600px]">
          <table className="min-w-full text-xs border-collapse">
            <thead className="bg-slate-900 text-white sticky top-0 z-20">
              <tr>
                <th className="sticky left-0 z-30 bg-slate-900 px-3 py-2.5 text-left font-bold border-r border-slate-700 min-w-[260px]">
                  <button
                    type="button"
                    onClick={() => setSbhSort((prev) => toggleColumnSort(prev, 'nama', 'asc'))}
                    className="inline-flex items-center justify-between gap-2 w-full hover:text-sky-200"
                  >
                    <span>Komoditas Andil Terbesar SBH</span>
                    {!sbhSort || sbhSort.key !== 'nama' ? (
                      <ArrowUpDown className="h-3.5 w-3.5 opacity-60 shrink-0" />
                    ) : sbhSort.dir === 'asc' ? (
                      <ArrowUp className="h-3.5 w-3.5 text-sky-300 shrink-0" />
                    ) : (
                      <ArrowDown className="h-3.5 w-3.5 text-sky-300 shrink-0" />
                    )}
                  </button>
                </th>
                {jejer20Sbh.columns.map((col) => {
                  const sortKey = `region:${col.kodeKota}`;
                  const defaultDir = jejerCategoryFilter === 'DEFLASI' ? 'asc' : 'desc';
                  return (
                    <th
                      key={`sbh-col-${col.kodeKota}`}
                      className={`px-3 py-2.5 text-right font-bold border-r border-slate-700 min-w-[116px] whitespace-nowrap ${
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
                        {!sbhSort || sbhSort.key !== sortKey ? (
                          <ArrowUpDown className="h-3.5 w-3.5 opacity-60 shrink-0" />
                        ) : sbhSort.dir === 'asc' ? (
                          <ArrowUp className="h-3.5 w-3.5 text-sky-300 shrink-0" />
                        ) : (
                          <ArrowDown className="h-3.5 w-3.5 text-sky-300 shrink-0" />
                        )}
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
                    Tidak ada komoditas SBH untuk filter kategori ini pada {periodLabel}.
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
                              ? 'bg-sky-50/30'
                              : ''
                          }`}
                        >
                          {cell ? (
                            <span
                              className={`font-bold ${
                                cell.andil > 0.000001
                                  ? 'text-rose-700'
                                  : cell.andil < -0.000001
                                  ? 'text-emerald-700'
                                  : 'text-slate-700'
                              }`}
                            >
                              {formatAndil(cell.andil, 4)}
                            </span>
                          ) : (
                            <span className="text-slate-600">—</span>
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
