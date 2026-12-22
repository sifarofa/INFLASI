import React, { useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ExternalLink,
  FileSpreadsheet,
  GitCompareArrows,
  Minus,
  X,
} from 'lucide-react';
import type {
  HierarchyNodeMeta,
  PeriodSelection,
  RegionCode,
  RegionLKResult,
  TabelJejerRow,
} from '../types/inflasi';
import {
  classifyRhDirection,
  HARMONISASI_COMMODITIES,
  HARMONISASI_KABKOTA_ORDER,
  HARMONISASI_REFERENCE_LABEL,
  HARMONISASI_REGION_LABELS,
  HARMONISASI_REGION_ORDER,
  resolveHarmonisasiNode,
  type HarmonisasiCommodityItem,
  type PriceDirection,
} from '../data/harmonisasiCommodities';
import { formatPeriodLabel } from '../data/regions';
import { formatAndil, formatNumber, formatSignedPct } from '../utils/formatters';
import {
  exportHarmonisasiMatrixWorkbook,
  type ExportHarmonisasiRow,
} from '../utils/excelExporter';
import { CompactToolbar } from './ui/CompactToolbar';

type DisplayMode = 'rh_direction' | 'direction' | 'rh';
type DirectionFilter =
  | 'all'
  | 'has_up'
  | 'has_down'
  | 'all_flat'
  | 'mixed'
  | 'mismatch_csv'
  | 'not_in_pakom';

interface HarmonisasiMatrixViewProps {
  period: PeriodSelection;
  results: Record<RegionCode, RegionLKResult>;
  jejerRows: TabelJejerRow[];
  allNodes: HierarchyNodeMeta[];
  onNavigateToLK?: (regionCode: RegionCode) => void;
}

interface MatrixCellData {
  inPakom: boolean;
  rh: number | null;
  ihk: number | null;
  inflasi: number | null;
  andil: number | null;
  direction: PriceDirection | null;
  refDirection: PriceDirection | null;
  isMismatch: boolean;
}

interface MatrixRowData {
  item: HarmonisasiCommodityItem;
  resolvedNode: HierarchyNodeMeta | null;
  cells: Record<RegionCode, MatrixCellData>;
  activeKabCount: number;
  naikCount: number;
  turunCount: number;
  stabilCount: number;
  mismatchCount: number;
  isInAnyPakom: boolean;
  statusPakom: string;
}

const DIRECTION_STYLES: Record<
  PriceDirection,
  {
    cellBg: string;
    cellBgKalbar: string;
    text: string;
    label: string;
  }
> = {
  Naik: {
    cellBg: 'bg-rose-50/70 group-hover:bg-rose-100/75',
    cellBgKalbar: 'bg-rose-100/70 group-hover:bg-rose-100',
    text: 'text-rose-700',
    label: 'Naik',
  },
  Turun: {
    cellBg: 'bg-emerald-50/70 group-hover:bg-emerald-100/75',
    cellBgKalbar: 'bg-emerald-100/70 group-hover:bg-emerald-100',
    text: 'text-emerald-700',
    label: 'Turun',
  },
  Stabil: {
    cellBg: 'bg-slate-50/60 group-hover:bg-slate-100/80',
    cellBgKalbar: 'bg-slate-100/80 group-hover:bg-slate-200/70',
    text: 'text-slate-600',
    label: 'Stabil',
  },
};

function DirectionIcon({ direction, className = 'h-3 w-3' }: { direction: PriceDirection; className?: string }) {
  if (direction === 'Naik') return <ArrowUp className={className} />;
  if (direction === 'Turun') return <ArrowDown className={className} />;
  return <Minus className={className} />;
}

export const HarmonisasiMatrixView: React.FC<HarmonisasiMatrixViewProps> = ({
  period,
  results,
  jejerRows,
  allNodes,
  onNavigateToLK,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [directionFilter, setDirectionFilter] = useState<DirectionFilter>('all');
  const [displayMode, setDisplayMode] = useState<DisplayMode>('rh_direction');
  const [compareCsv, setCompareCsv] = useState(false);
  const [selectedNo, setSelectedNo] = useState<number | null>(null);

  const jejerByCode = useMemo(() => {
    const map = new Map<string, TabelJejerRow>();
    for (const row of jejerRows) {
      if (row.flag === 3) {
        map.set(row.kode, row);
      }
    }
    return map;
  }, [jejerRows]);

  const rows: MatrixRowData[] = useMemo(() => {
    return HARMONISASI_COMMODITIES.map((item) => {
      const resolvedNode = resolveHarmonisasiNode(item, allNodes);
      const jejerRow = resolvedNode ? jejerByCode.get(resolvedNode.kode) : undefined;

      const cells = {} as Record<RegionCode, MatrixCellData>;
      let activeKabCount = 0;
      let naikCount = 0;
      let turunCount = 0;
      let stabilCount = 0;
      let mismatchCount = 0;
      let isInAnyPakom = false;

      for (const code of HARMONISASI_REGION_ORDER) {
        const refDirection = item.refDirections[code] ?? null;
        const jCell = jejerRow?.cells[code];
        const fallbackRow =
          !jCell && resolvedNode
            ? results[code]?.commodities.find((c) => c.kode === resolvedNode.kode)
            : undefined;

        const inPakom = Boolean(jCell?.inPakom || fallbackRow);
        const rh = jCell?.inPakom
          ? jCell.rhCurrent
          : fallbackRow
          ? fallbackRow.rhCurrent
          : null;
        const ihk = jCell?.inPakom
          ? jCell.ihkCurrent
          : fallbackRow
          ? fallbackRow.ihkCurrent
          : null;
        const inflasi = jCell?.inPakom
          ? jCell.inflasi
          : fallbackRow
          ? fallbackRow.inflasi
          : null;
        const andil = jCell?.inPakom
          ? jCell.andilInflasi
          : fallbackRow
          ? fallbackRow.andilInflasi
          : null;

        const direction = inPakom ? classifyRhDirection(rh) : null;
        const isMismatch =
          refDirection !== null && direction !== null && refDirection !== direction;

        if (inPakom) {
          isInAnyPakom = true;
          if (HARMONISASI_KABKOTA_ORDER.includes(code)) {
            activeKabCount += 1;
            if (direction === 'Naik') naikCount += 1;
            else if (direction === 'Turun') turunCount += 1;
            else if (direction === 'Stabil') stabilCount += 1;
          }
        }
        if (isMismatch) mismatchCount += 1;

        cells[code] = {
          inPakom,
          rh,
          ihk,
          inflasi,
          andil,
          direction,
          refDirection,
          isMismatch,
        };
      }

      let statusPakom = '';
      if (!resolvedNode) {
        statusPakom = 'Tidak ada di Pakom IHK';
      } else if (!isInAnyPakom) {
        statusPakom = 'Belum aktif di wilayah';
      } else if (resolvedNode.kode === '0113024' && item.nama === 'IKAN KEMBUNG') {
        statusPakom = `Padanan ${resolvedNode.kode}`;
      } else if (activeKabCount < 5) {
        statusPakom = `Aktif di ${activeKabCount}/5 Kab/Kota`;
      }

      return {
        item,
        resolvedNode,
        cells,
        activeKabCount,
        naikCount,
        turunCount,
        stabilCount,
        mismatchCount,
        isInAnyPakom,
        statusPakom,
      };
    });
  }, [allNodes, jejerByCode, results]);

  const kpis = useMemo(() => {
    const inPakom = rows.filter((r) => r.isInAnyPakom).length;
    const kalbarNaik = rows.filter((r) => r.cells['6100'].direction === 'Naik').length;
    const kalbarTurun = rows.filter((r) => r.cells['6100'].direction === 'Turun').length;
    const kalbarStabil = rows.filter((r) => r.cells['6100'].direction === 'Stabil').length;
    const notInPakom = rows.length - inPakom;
    const mismatchRows = rows.filter((r) => r.mismatchCount > 0).length;
    return {
      total: rows.length,
      inPakom,
      kalbarNaik,
      kalbarTurun,
      kalbarStabil,
      notInPakom,
      mismatchRows,
    };
  }, [rows]);

  const filteredRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return rows.filter((r) => {
      if (q) {
        const hitName = r.item.nama.toLowerCase().includes(q);
        const hitMaster = r.resolvedNode?.nama.toLowerCase().includes(q) ?? false;
        const hitCode = r.resolvedNode?.kode.toLowerCase().includes(q) ?? false;
        if (!hitName && !hitMaster && !hitCode) return false;
      }

      if (directionFilter === 'has_up') return r.naikCount > 0 || r.cells['6100'].direction === 'Naik';
      if (directionFilter === 'has_down') return r.turunCount > 0 || r.cells['6100'].direction === 'Turun';
      if (directionFilter === 'all_flat') {
        return r.activeKabCount > 0 && r.naikCount === 0 && r.turunCount === 0 && r.stabilCount === r.activeKabCount;
      }
      if (directionFilter === 'mixed') return r.naikCount > 0 && r.turunCount > 0;
      if (directionFilter === 'mismatch_csv') return r.mismatchCount > 0;
      if (directionFilter === 'not_in_pakom') return !r.isInAnyPakom;
      return true;
    });
  }, [rows, searchQuery, directionFilter]);

  const footerTotals = useMemo(() => {
    return HARMONISASI_REGION_ORDER.reduce(
      (acc, code) => {
        let naik = 0;
        let turun = 0;
        let stabil = 0;
        let aktif = 0;
        let mismatch = 0;
        for (const r of filteredRows) {
          const c = r.cells[code];
          if (c.inPakom) {
            aktif += 1;
            if (c.direction === 'Naik') naik += 1;
            else if (c.direction === 'Turun') turun += 1;
            else if (c.direction === 'Stabil') stabil += 1;
          }
          if (c.isMismatch) mismatch += 1;
        }
        acc[code] = { naik, turun, stabil, aktif, mismatch };
        return acc;
      },
      {} as Record<RegionCode, { naik: number; turun: number; stabil: number; aktif: number; mismatch: number }>
    );
  }, [filteredRows]);

  const selectedRow = useMemo(
    () => (selectedNo !== null ? rows.find((r) => r.item.no === selectedNo) ?? null : null),
    [rows, selectedNo]
  );

  const handleExportExcel = () => {
    const exportRows: ExportHarmonisasiRow[] = filteredRows.map((r) => {
      const regionsObj = {} as ExportHarmonisasiRow['regions'];
      for (const code of HARMONISASI_REGION_ORDER) {
        const c = r.cells[code];
        regionsObj[code] = {
          inPakom: c.inPakom,
          rh: c.rh,
          direction: c.direction,
          refDirection: c.refDirection,
        };
      }
      return {
        no: r.item.no,
        kode: r.resolvedNode?.kode ?? '',
        nama: r.item.nama,
        statusPakom: r.statusPakom,
        regions: regionsObj,
        naikCount: r.naikCount,
        turunCount: r.turunCount,
        stabilCount: r.stabilCount,
      };
    });

    exportHarmonisasiMatrixWorkbook({
      period,
      regionOrder: HARMONISASI_REGION_ORDER,
      regionLabels: HARMONISASI_REGION_LABELS,
      rows: exportRows,
      includeCsvRef: compareCsv,
    });
  };

  return (
    <div className="space-y-3">
      {/* KPI Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
        <div className="rounded-lg border border-slate-200 bg-white px-3.5 py-2.5">
          <p className="text-[11px] font-semibold text-slate-500">Total Komoditas</p>
          <p className="mt-0.5 text-lg font-extrabold text-slate-900 tabular-nums">{kpis.total}</p>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white px-3.5 py-2.5">
          <p className="text-[11px] font-semibold text-slate-500">Aktif di Pakom</p>
          <p className="mt-0.5 text-lg font-extrabold text-slate-900 tabular-nums">
            {kpis.inPakom}
            <span className="ml-1 text-xs font-medium text-slate-400">/ {kpis.total}</span>
          </p>
        </div>
        <div className="rounded-lg border border-rose-200 bg-rose-50/50 px-3.5 py-2.5">
          <p className="text-[11px] font-semibold text-rose-700">Kalbar Naik</p>
          <p className="mt-0.5 text-lg font-extrabold text-rose-700 tabular-nums inline-flex items-center gap-1">
            <ArrowUp className="h-4 w-4" />
            {kpis.kalbarNaik}
          </p>
        </div>
        <div className="rounded-lg border border-emerald-200 bg-emerald-50/50 px-3.5 py-2.5">
          <p className="text-[11px] font-semibold text-emerald-700">Kalbar Turun</p>
          <p className="mt-0.5 text-lg font-extrabold text-emerald-700 tabular-nums inline-flex items-center gap-1">
            <ArrowDown className="h-4 w-4" />
            {kpis.kalbarTurun}
          </p>
        </div>
        <div className="rounded-lg border border-slate-200 bg-slate-50/70 px-3.5 py-2.5">
          <p className="text-[11px] font-semibold text-slate-600">Kalbar Stabil</p>
          <p className="mt-0.5 text-lg font-extrabold text-slate-700 tabular-nums inline-flex items-center gap-1">
            <Minus className="h-4 w-4" />
            {kpis.kalbarStabil}
          </p>
        </div>
        <div className="rounded-lg border border-amber-200 bg-amber-50/50 px-3.5 py-2.5">
          <p className="text-[11px] font-semibold text-amber-800">
            {compareCsv ? 'Beda vs CSV' : 'Belum di Pakom'}
          </p>
          <p className="mt-0.5 text-lg font-extrabold text-amber-800 tabular-nums">
            {compareCsv ? kpis.mismatchRows : kpis.notInPakom}
          </p>
        </div>
      </div>

      {/* Main Matrix Card */}
      <div className="rounded-xl border border-slate-200 bg-white overflow-hidden shadow-xs">
        <CompactToolbar
          title="Matriks RH & Arah Harga"
          subtitle={`${formatPeriodLabel(period)} · 38 Komoditas Harmonisasi`}
          tooltip={`Arah dihitung langsung dari RH periode aktif: RH > 100,001 = Naik, RH < 99,999 = Turun, RH sekitar 100 = Stabil. Urutan wilayah mengikuti file harmonisasi (Ketapang, Sintang, Kayong Utara, Pontianak, Singkawang, Kalbar). Komoditas yang tidak tercantum di master IHK (${kpis.notInPakom} item) tetap ditampilkan sebagai catatan.`}
          search={{
            value: searchQuery,
            onChange: setSearchQuery,
            placeholder: 'Cari komoditas / kode...',
            widthClassName: 'w-44 sm:w-52',
          }}
          filters={
            <>
              <select
                aria-label="Filter arah harga"
                value={directionFilter}
                onChange={(e) => setDirectionFilter(e.target.value as DirectionFilter)}
                className="h-8 rounded-md border border-slate-300 bg-white px-2 text-xs font-semibold text-slate-800 focus:border-slate-900 focus:outline-none"
              >
                <option value="all">Semua ({rows.length})</option>
                <option value="has_up">Ada Naik</option>
                <option value="has_down">Ada Turun</option>
                <option value="mixed">Campuran Naik &amp; Turun</option>
                <option value="all_flat">Stabil Semua</option>
                <option value="mismatch_csv">Beda vs File CSV ({kpis.mismatchRows})</option>
                <option value="not_in_pakom">Tidak di Pakom ({kpis.notInPakom})</option>
              </select>

              <select
                aria-label="Mode tampilan sel"
                value={displayMode}
                onChange={(e) => setDisplayMode(e.target.value as DisplayMode)}
                className="h-8 rounded-md border border-slate-300 bg-white px-2 text-xs font-semibold text-slate-800 focus:border-slate-900 focus:outline-none"
              >
                <option value="rh_direction">RH + Arah</option>
                <option value="direction">Arah Saja</option>
                <option value="rh">RH Saja</option>
              </select>

              <button
                type="button"
                onClick={() => setCompareCsv((v) => !v)}
                aria-pressed={compareCsv}
                title={`Bandingkan arah live dengan referensi ${HARMONISASI_REFERENCE_LABEL}`}
                className={`h-8 inline-flex items-center gap-1.5 rounded-md border px-2.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                  compareCsv
                    ? 'border-amber-500 bg-amber-50 text-amber-900'
                    : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                <GitCompareArrows className="h-3.5 w-3.5" />
                <span>Bandingkan CSV</span>
              </button>
            </>
          }
          primaryAction={{
            label: 'Export Excel',
            onClick: handleExportExcel,
            icon: <FileSpreadsheet className="h-3.5 w-3.5" />,
            tone: 'emerald',
          }}
        />

        {/* Matrix Table */}
        <div className="overflow-auto max-h-[66vh]">
          <table className="min-w-full border-separate border-spacing-0 text-xs">
            <thead>
              <tr className="bg-slate-100 text-slate-700">
                <th className="sticky top-0 left-0 z-30 w-[42px] min-w-[42px] max-w-[42px] border-b border-r border-slate-300 bg-slate-100 px-2 py-2.5 text-center font-bold">
                  No.
                </th>
                <th className="sticky top-0 left-[42px] z-30 min-w-[195px] sm:min-w-[235px] border-b border-r-2 border-r-slate-300 border-b-slate-300 bg-slate-100 px-3 py-2.5 text-left font-bold shadow-[2px_0_4px_-2px_rgba(15,23,42,0.08)]">
                  Komoditas
                </th>
                {HARMONISASI_REGION_ORDER.map((code) => {
                  const isKalbar = code === '6100';
                  return (
                    <th
                      key={code}
                      className={`sticky top-0 z-20 min-w-[104px] border-b border-r border-slate-300 px-2.5 py-2 text-center font-bold ${
                        isKalbar
                          ? 'bg-slate-200 text-slate-900 border-l-2 border-l-slate-400'
                          : 'bg-slate-100 text-slate-700'
                      }`}
                    >
                      <div className="leading-tight whitespace-nowrap">
                        {HARMONISASI_REGION_LABELS[code]}
                      </div>
                      <div className="text-[10px] font-mono font-semibold text-slate-500">
                        {code}
                      </div>
                    </th>
                  );
                })}
                <th className="sticky top-0 z-20 min-w-[92px] border-b border-slate-300 bg-slate-100 px-2 py-2 text-center font-bold">
                  <div className="leading-tight">Sebaran</div>
                  <div className="text-[10px] font-medium text-slate-500">N / T / S</div>
                </th>
              </tr>
            </thead>
            <tbody>
              {filteredRows.length === 0 ? (
                <tr>
                  <td
                    colSpan={HARMONISASI_REGION_ORDER.length + 3}
                    className="px-4 py-10 text-center text-sm text-slate-500"
                  >
                    Tidak ada komoditas yang cocok dengan filter saat ini.
                  </td>
                </tr>
              ) : (
                filteredRows.map((row) => {
                  const isSelected = selectedNo === row.item.no;
                  const rowStickyBg = isSelected
                    ? 'bg-sky-50'
                    : !row.isInAnyPakom
                    ? 'bg-slate-50 group-hover:bg-slate-100'
                    : 'bg-white group-hover:bg-slate-50';

                  return (
                    <tr
                      key={row.item.no}
                      onClick={() =>
                        setSelectedNo((prev) => (prev === row.item.no ? null : row.item.no))
                      }
                      className={`group cursor-pointer transition-colors ${
                        isSelected ? 'ring-1 ring-inset ring-sky-400' : ''
                      }`}
                    >
                      <td
                        className={`sticky left-0 z-10 w-[42px] min-w-[42px] max-w-[42px] border-b border-r border-slate-200 px-2 py-2 text-center font-mono text-[11px] font-semibold text-slate-500 tabular-nums ${rowStickyBg}`}
                      >
                        {row.item.no}
                      </td>
                      <td
                        className={`sticky left-[42px] z-10 min-w-[195px] sm:min-w-[235px] border-b border-r-2 border-r-slate-300 border-b-slate-200 px-3 py-1.5 shadow-[2px_0_4px_-2px_rgba(15,23,42,0.06)] ${rowStickyBg}`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p
                              className={`text-xs font-bold leading-snug ${
                                row.isInAnyPakom ? 'text-slate-900' : 'text-slate-500'
                              }`}
                            >
                              {row.item.nama}
                            </p>
                            <div className="flex flex-wrap items-center gap-x-1.5 text-[10px] leading-tight text-slate-500 mt-0.5">
                              {row.resolvedNode ? (
                                <span className="font-mono">{row.resolvedNode.kode}</span>
                              ) : (
                                <span className="text-amber-700 font-medium">
                                  Tidak ada di Pakom IHK
                                </span>
                              )}
                              {row.resolvedNode && row.statusPakom && (
                                <>
                                  <span>·</span>
                                  <span>{row.statusPakom}</span>
                                </>
                              )}
                            </div>
                          </div>
                        </div>
                      </td>

                      {HARMONISASI_REGION_ORDER.map((code) => {
                        const cell = row.cells[code];
                        const isKalbar = code === '6100';
                        const showMismatchHighlight = compareCsv && cell.isMismatch;

                        if (!cell.inPakom || cell.rh === null || cell.direction === null) {
                          return (
                            <td
                              key={code}
                              title={`${HARMONISASI_REGION_LABELS[code]} (${code}) — Tidak ada di Pakom${
                                compareCsv && cell.refDirection
                                  ? ` · Ref CSV: ${cell.refDirection}`
                                  : ''
                              }`}
                              className={`border-b border-r border-slate-200 px-2 py-2 text-center align-middle ${
                                isKalbar
                                  ? 'bg-slate-100/60 border-l-2 border-l-slate-300'
                                  : 'bg-slate-50/40'
                              }`}
                            >
                              <span className="text-slate-300 font-medium">—</span>
                              {compareCsv && cell.refDirection && (
                                <div className="text-[9px] font-semibold text-slate-400 mt-0.5">
                                  CSV: {cell.refDirection}
                                </div>
                              )}
                            </td>
                          );
                        }

                        const style = DIRECTION_STYLES[cell.direction];
                        const tooltip = [
                          `${row.item.nama}`,
                          `${HARMONISASI_REGION_LABELS[code]} (${code})`,
                          `RH: ${formatNumber(cell.rh, 3)}`,
                          `Arah: ${cell.direction}`,
                          cell.inflasi !== null ? `MtM: ${formatSignedPct(cell.inflasi, 2)}` : '',
                          cell.andil !== null ? `Andil: ${formatAndil(cell.andil, 4)}` : '',
                          cell.refDirection ? `Ref CSV: ${cell.refDirection}` : '',
                        ]
                          .filter(Boolean)
                          .join(' | ');

                        return (
                          <td
                            key={code}
                            title={tooltip}
                            className={`relative border-b border-r border-slate-200 px-2 py-1.5 text-center align-middle transition-colors ${
                              isKalbar
                                ? `${style.cellBgKalbar} border-l-2 border-l-slate-400`
                                : style.cellBg
                            } ${
                              showMismatchHighlight
                                ? 'outline outline-2 -outline-offset-2 outline-amber-500'
                                : ''
                            }`}
                          >
                            {displayMode === 'rh_direction' && (
                              <div className="flex flex-col items-center leading-tight">
                                <span
                                  className={`font-mono text-[11.5px] font-bold tabular-nums tracking-tight ${
                                    isKalbar ? 'text-slate-900' : 'text-slate-800'
                                  }`}
                                >
                                  {formatNumber(cell.rh, 2)}
                                </span>
                                <span
                                  className={`inline-flex items-center gap-0.5 text-[10px] font-bold mt-0.5 ${style.text}`}
                                >
                                  <DirectionIcon direction={cell.direction} className="h-2.5 w-2.5" />
                                  {style.label}
                                </span>
                              </div>
                            )}

                            {displayMode === 'direction' && (
                              <span
                                className={`inline-flex items-center justify-center gap-1 text-[11px] font-bold ${style.text}`}
                              >
                                <DirectionIcon direction={cell.direction} className="h-3 w-3" />
                                {style.label}
                              </span>
                            )}

                            {displayMode === 'rh' && (
                              <span
                                className={`font-mono text-[11.5px] font-bold tabular-nums tracking-tight ${style.text}`}
                              >
                                {formatNumber(cell.rh, 3)}
                              </span>
                            )}

                            {compareCsv && cell.refDirection && (
                              <div
                                className={`mt-0.5 text-[9px] font-semibold leading-none ${
                                  cell.isMismatch ? 'text-amber-800' : 'text-slate-400'
                                }`}
                              >
                                CSV: {cell.refDirection}
                              </div>
                            )}
                          </td>
                        );
                      })}

                      <td
                        className={`border-b border-slate-200 px-2 py-2 text-center align-middle whitespace-nowrap ${rowStickyBg}`}
                      >
                        {row.activeKabCount > 0 ? (
                          <span className="font-mono text-[11px] font-bold tabular-nums">
                            <span className="text-rose-700">{row.naikCount}</span>
                            <span className="text-slate-300 mx-0.5">/</span>
                            <span className="text-emerald-700">{row.turunCount}</span>
                            <span className="text-slate-300 mx-0.5">/</span>
                            <span className="text-slate-500">{row.stabilCount}</span>
                          </span>
                        ) : (
                          <span className="text-slate-300">—</span>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
            <tfoot>
              <tr className="bg-slate-100/95 font-bold text-slate-800">
                <td className="sticky bottom-0 left-0 z-20 border-t-2 border-r border-slate-300 bg-slate-100 px-2 py-2 text-center text-[10px] text-slate-500">
                  Σ
                </td>
                <td className="sticky bottom-0 left-[42px] z-20 border-t-2 border-r-2 border-r-slate-300 border-t-slate-300 bg-slate-100 px-3 py-2 text-left text-[11px] text-slate-800 shadow-[2px_0_4px_-2px_rgba(15,23,42,0.08)]">
                  Ringkasan ({filteredRows.length} komoditas)
                </td>
                {HARMONISASI_REGION_ORDER.map((code) => {
                  const t = footerTotals[code];
                  const isKalbar = code === '6100';
                  return (
                    <td
                      key={`sum-${code}`}
                      className={`sticky bottom-0 z-10 border-t-2 border-r border-slate-300 px-2 py-2 text-center font-mono text-[11px] tabular-nums ${
                        isKalbar
                          ? 'bg-slate-200 border-l-2 border-l-slate-400'
                          : 'bg-slate-100'
                      }`}
                    >
                      <span className="text-rose-700" title="Jumlah Naik">
                        ▲{t.naik}
                      </span>{' '}
                      <span className="text-emerald-700" title="Jumlah Turun">
                        ▼{t.turun}
                      </span>{' '}
                      <span className="text-slate-600" title="Jumlah Stabil">
                        –{t.stabil}
                      </span>
                    </td>
                  );
                })}
                <td className="sticky bottom-0 z-10 border-t-2 border-slate-300 bg-slate-100 px-2 py-2 text-center text-[10px] font-semibold text-slate-500">
                  Aktif
                </td>
              </tr>
            </tfoot>
          </table>
        </div>

        {/* Compact Legend Strip */}
        <div className="border-t border-slate-200 bg-slate-50/70 px-4 py-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <span className="inline-flex items-center gap-1 font-semibold text-rose-700">
              <ArrowUp className="h-3 w-3" /> Naik (RH &gt; 100)
            </span>
            <span className="inline-flex items-center gap-1 font-semibold text-emerald-700">
              <ArrowDown className="h-3 w-3" /> Turun (RH &lt; 100)
            </span>
            <span className="inline-flex items-center gap-1 font-semibold text-slate-600">
              <Minus className="h-3 w-3" /> Stabil (RH = 100)
            </span>
            <span className="inline-flex items-center gap-1 text-slate-400">
              — Tidak ada di Pakom
            </span>
            {compareCsv && (
              <span className="inline-flex items-center gap-1 font-semibold text-amber-800">
                <span className="inline-block h-2.5 w-2.5 rounded-xs border-2 border-amber-500 bg-amber-50" />
                Beda vs {HARMONISASI_REFERENCE_LABEL}
              </span>
            )}
          </div>
          <span className="text-slate-500">Klik baris komoditas untuk rincian per wilayah.</span>
        </div>
      </div>

      {/* Selected Commodity Detail Panel */}
      {selectedRow && (
        <div className="rounded-xl border border-sky-200 bg-white overflow-hidden shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-sky-100 bg-sky-50/70 px-4 py-2.5">
            <div className="min-w-0">
              <p className="text-xs font-extrabold text-slate-900">
                {selectedRow.item.no}. {selectedRow.item.nama}
              </p>
              <p className="text-[11px] text-slate-600">
                {selectedRow.resolvedNode ? (
                  <>
                    Kode Master:{' '}
                    <span className="font-mono font-semibold">{selectedRow.resolvedNode.kode}</span>{' '}
                    · {selectedRow.resolvedNode.nama}
                  </>
                ) : (
                  'Komoditas ini tidak terdapat pada master hierarki IHK standar.'
                )}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setSelectedNo(null)}
              aria-label="Tutup rincian"
              className="rounded-md p-1 text-slate-500 hover:bg-white hover:text-slate-900 transition-colors"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="overflow-x-auto">
            <table className="min-w-full text-xs">
              <thead className="bg-slate-50 text-slate-600">
                <tr>
                  <th className="px-3 py-2 text-left font-bold border-b border-slate-200">Wilayah</th>
                  <th className="px-3 py-2 text-right font-bold border-b border-slate-200">RH</th>
                  <th className="px-3 py-2 text-center font-bold border-b border-slate-200">Arah Live</th>
                  <th className="px-3 py-2 text-center font-bold border-b border-slate-200">
                    Ref CSV ({HARMONISASI_REFERENCE_LABEL})
                  </th>
                  <th className="px-3 py-2 text-right font-bold border-b border-slate-200">Inflasi MtM</th>
                  <th className="px-3 py-2 text-right font-bold border-b border-slate-200">Andil MtM</th>
                  <th className="px-3 py-2 text-right font-bold border-b border-slate-200">IHK</th>
                  {onNavigateToLK && (
                    <th className="px-3 py-2 text-center font-bold border-b border-slate-200">LK</th>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {HARMONISASI_REGION_ORDER.map((code) => {
                  const c = selectedRow.cells[code];
                  const isKalbar = code === '6100';
                  return (
                    <tr key={`detail-${code}`} className={isKalbar ? 'bg-slate-50/90 font-semibold' : ''}>
                      <td className="px-3 py-2 whitespace-nowrap">
                        <span className="font-mono text-[11px] text-slate-500 mr-1.5">{code}</span>
                        <span className="text-slate-900 font-semibold">
                          {HARMONISASI_REGION_LABELS[code]}
                        </span>
                      </td>
                      <td className="px-3 py-2 text-right font-mono tabular-nums">
                        {c.inPakom && c.rh !== null ? formatNumber(c.rh, 4) : '—'}
                      </td>
                      <td className="px-3 py-2 text-center">
                        {c.direction ? (
                          <span
                            className={`inline-flex items-center gap-1 font-bold ${DIRECTION_STYLES[c.direction].text}`}
                          >
                            <DirectionIcon direction={c.direction} className="h-3 w-3" />
                            {c.direction}
                          </span>
                        ) : (
                          <span className="text-slate-400">Tidak di Pakom</span>
                        )}
                      </td>
                      <td className="px-3 py-2 text-center">
                        {c.refDirection ? (
                          <span
                            className={`text-[11px] font-semibold ${
                              c.isMismatch
                                ? 'text-amber-800 underline decoration-amber-500 decoration-2 underline-offset-2'
                                : 'text-slate-600'
                            }`}
                          >
                            {c.refDirection}
                            {c.isMismatch ? ' (Beda)' : ''}
                          </span>
                        ) : (
                          <span className="text-slate-300">—</span>
                        )}
                      </td>
                      <td className="px-3 py-2 text-right font-mono tabular-nums">
                        {c.inPakom && c.inflasi !== null ? formatSignedPct(c.inflasi, 2) : '—'}
                      </td>
                      <td className="px-3 py-2 text-right font-mono tabular-nums">
                        {c.inPakom && c.andil !== null ? formatAndil(c.andil, 4) : '—'}
                      </td>
                      <td className="px-3 py-2 text-right font-mono tabular-nums">
                        {c.inPakom && c.ihk !== null ? formatNumber(c.ihk, 2) : '—'}
                      </td>
                      {onNavigateToLK && (
                        <td className="px-3 py-2 text-center">
                          <button
                            type="button"
                            onClick={() => onNavigateToLK(code)}
                            className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2 py-0.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-100"
                          >
                            <span>Buka</span>
                            <ExternalLink className="h-3 w-3" />
                          </button>
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
