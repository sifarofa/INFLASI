import React, { useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, ArrowUpDown, Download } from 'lucide-react';
import type { RilisInflasiRecord } from '../../types/rilisInflasi';
import {
  type BrsSubKelompokRow,
  getBrsSubKelompokBreakdown,
} from '../../utils/rilisInflasiAnalytics';
import { formatFullBulanTahun } from '../../utils/rilisInflasiParser';
import { formatAndil, formatIndex, formatSignedPct } from '../../utils/formatters';
import { exportTableToXlsx } from '../../utils/rilisExcelAndChartExport';
import { type TableSortDirection, useTableSort } from '../../hooks/useTableSort';
import { CompactToolbar } from '../ui/CompactToolbar';
import { isAndilHighlightedNeg, isAndilHighlightedPos } from '../../utils/brsNaskahGenerator';

export type BrsSubMetric = 'MOM' | 'YTD' | 'YOY';
type SubSortField =
  | 'kodeSubkelompok'
  | 'namaSubkelompok'
  | 'kelompokKode'
  | 'ihkCurr'
  | 'inf'
  | 'andil'
  | 'commodityCount';
type SubViewMode = 'grouped' | 'flat';

const SUB_ASC_KEYS: SubSortField[] = ['kodeSubkelompok', 'namaSubkelompok', 'kelompokKode'];

function getMetricLabel(metric: BrsSubMetric): string {
  if (metric === 'MOM') return 'MtM';
  if (metric === 'YTD') return 'YtD';
  return 'YoY';
}

function getMetricInf(
  r: { infMom: number; infYtd: number; infYoy: number },
  metric: BrsSubMetric
): number {
  if (metric === 'MOM') return r.infMom;
  if (metric === 'YTD') return r.infYtd;
  return r.infYoy;
}

function getMetricAndil(
  r: { andilMom: number; andilYtd: number; andilYoy: number },
  metric: BrsSubMetric
): number {
  if (metric === 'MOM') return r.andilMom;
  if (metric === 'YTD') return r.andilYtd;
  return r.andilYoy;
}

function valueTextClass(val: number): string {
  if (val > 1e-6) return 'text-rose-700 font-semibold';
  if (val < -1e-6) return 'text-emerald-700 font-semibold';
  return 'text-slate-600';
}

function getAndilHighlightCellClass(val: number): string {
  if (isAndilHighlightedPos(val)) {
    return 'bg-amber-200/75 text-rose-800 font-bold';
  }
  if (isAndilHighlightedNeg(val)) {
    return 'bg-emerald-200/75 text-emerald-900 font-bold';
  }
  return `font-bold ${valueTextClass(val)}`;
}

function sortSubRows(
  rows: BrsSubKelompokRow[],
  metric: BrsSubMetric,
  sortKey: SubSortField,
  sortDir: TableSortDirection
): BrsSubKelompokRow[] {
  return [...rows].sort((a, b) => {
    if (sortKey === 'kodeSubkelompok') {
      const cmp = a.kodeSubkelompok.localeCompare(b.kodeSubkelompok, 'id');
      return sortDir === 'asc' ? cmp : -cmp;
    }
    if (sortKey === 'namaSubkelompok') {
      const cmp = a.namaSubkelompok.localeCompare(b.namaSubkelompok, 'id');
      return sortDir === 'asc' ? cmp : -cmp;
    }
    if (sortKey === 'kelompokKode') {
      const cmp =
        a.kelompokKode.localeCompare(b.kelompokKode, 'id') ||
        a.kodeSubkelompok.localeCompare(b.kodeSubkelompok, 'id');
      return sortDir === 'asc' ? cmp : -cmp;
    }
    const va =
      sortKey === 'ihkCurr'
        ? a.ihkCurr
        : sortKey === 'inf'
        ? getMetricInf(a, metric)
        : sortKey === 'andil'
        ? getMetricAndil(a, metric)
        : a.commodityCount;
    const vb =
      sortKey === 'ihkCurr'
        ? b.ihkCurr
        : sortKey === 'inf'
        ? getMetricInf(b, metric)
        : sortKey === 'andil'
        ? getMetricAndil(b, metric)
        : b.commodityCount;
    const diff = sortDir === 'desc' ? vb - va : va - vb;
    if (Math.abs(diff) > 1e-12) return diff;
    return a.kodeSubkelompok.localeCompare(b.kodeSubkelompok, 'id');
  });
}

function getSortLabel(key: SubSortField, metric: BrsSubMetric): string {
  const m = getMetricLabel(metric);
  switch (key) {
    case 'kodeSubkelompok':
      return 'Kode';
    case 'namaSubkelompok':
      return 'Subkelompok';
    case 'kelompokKode':
      return 'Kelompok';
    case 'ihkCurr':
      return 'IHK';
    case 'inf':
      return `Inf ${m}`;
    case 'andil':
      return `Andil ${m}`;
    case 'commodityCount':
      return 'Komoditas';
  }
}

interface BrsSubKelompokViewProps {
  records: RilisInflasiRecord[];
  tahun: number;
  bulan: number;
  activeRegion: string;
  activeRegionLabel: string;
  metric: BrsSubMetric;
  onMetricChange: (metric: BrsSubMetric) => void;
  selectedKelompok: string;
  onSelectedKelompokChange: (kode: string) => void;
  onInspectSubKelompok: (kelompokKode: string, subKodePrefix: string) => void;
}

export const BrsSubKelompokView: React.FC<BrsSubKelompokViewProps> = ({
  records,
  tahun,
  bulan,
  activeRegion,
  activeRegionLabel,
  metric,
  onMetricChange,
  selectedKelompok,
  onSelectedKelompokChange,
  onInspectSubKelompok,
}) => {
  const [viewMode, setViewMode] = useState<SubViewMode>('grouped');
  const [search, setSearch] = useState('');

  const sort = useTableSort<SubSortField>({
    initialKey: 'andil',
    initialDir: 'desc',
    ascByDefaultKeys: SUB_ASC_KEYS,
  });

  const metricLabel = getMetricLabel(metric);
  const periodLabel = formatFullBulanTahun(tahun, bulan);

  const breakdown = useMemo(
    () => getBrsSubKelompokBreakdown(records, tahun, bulan, activeRegion),
    [records, tahun, bulan, activeRegion]
  );

  const kelompokOptions = useMemo(() => {
    const counts = new Map<string, number>();
    const names = new Map<string, string>();
    for (const r of breakdown.rows) {
      counts.set(r.kelompokKode, (counts.get(r.kelompokKode) ?? 0) + 1);
      if (!names.has(r.kelompokKode)) names.set(r.kelompokKode, r.kelompokNama);
    }
    return Array.from(counts.entries())
      .map(([kelompokKode, count]) => ({
        kelompokKode,
        kelompokNama:
          breakdown.kelompokHeaders.get(kelompokKode)?.kelompokNama ??
          names.get(kelompokKode) ??
          `Kelompok ${kelompokKode}`,
        count,
      }))
      .sort((a, b) => a.kelompokKode.localeCompare(b.kelompokKode));
  }, [breakdown]);

  const effectiveKelompok = useMemo(() => {
    if (selectedKelompok === 'ALL') return 'ALL';
    return kelompokOptions.some((k) => k.kelompokKode === selectedKelompok)
      ? selectedKelompok
      : 'ALL';
  }, [selectedKelompok, kelompokOptions]);

  const selectedKelompokMeta = useMemo(
    () =>
      effectiveKelompok === 'ALL'
        ? null
        : kelompokOptions.find((k) => k.kelompokKode === effectiveKelompok) ?? null,
    [effectiveKelompok, kelompokOptions]
  );

  const matchingRows = useMemo(() => {
    const byKel =
      effectiveKelompok === 'ALL'
        ? breakdown.rows
        : breakdown.rows.filter((r) => r.kelompokKode === effectiveKelompok);
    const q = search.trim().toLowerCase();
    return q
      ? byKel.filter(
          (r) =>
            r.namaSubkelompok.toLowerCase().includes(q) ||
            r.kodeSubkelompok.toLowerCase().includes(q) ||
            r.kelompokKode.toLowerCase().includes(q) ||
            r.kelompokNama.toLowerCase().includes(q)
        )
      : byKel;
  }, [breakdown.rows, effectiveKelompok, search]);

  const sortedFlatRows = useMemo(
    () => sortSubRows(matchingRows, metric, sort.sortKey, sort.sortDir),
    [matchingRows, metric, sort.sortKey, sort.sortDir]
  );

  const groupedSections = useMemo(() => {
    const byKel = new Map<string, BrsSubKelompokRow[]>();
    for (const r of matchingRows) {
      const list = byKel.get(r.kelompokKode) ?? [];
      list.push(r);
      byKel.set(r.kelompokKode, list);
    }
    return Array.from(byKel.keys())
      .sort((a, b) => a.localeCompare(b))
      .map((kode) => {
        const items = sortSubRows(byKel.get(kode) ?? [], metric, sort.sortKey, sort.sortDir);
        const header = breakdown.kelompokHeaders.get(kode) ?? null;
        const sumAndil = items.reduce((acc, it) => acc + getMetricAndil(it, metric), 0);
        return {
          kelompokKode: kode,
          kelompokNama: header?.kelompokNama ?? items[0]?.kelompokNama ?? `Kelompok ${kode}`,
          header,
          items,
          sumAndil,
        };
      });
  }, [matchingRows, metric, sort.sortKey, sort.sortDir, breakdown.kelompokHeaders]);

  const stats = useMemo(() => {
    let pos = 0;
    let neg = 0;
    let totalAndil = 0;
    for (const r of matchingRows) {
      const v = getMetricAndil(r, metric);
      totalAndil += v;
      if (isAndilHighlightedPos(v)) pos += 1;
      else if (isAndilHighlightedNeg(v)) neg += 1;
    }
    return { pos, neg, totalAndil };
  }, [matchingRows, metric]);

  const handleExport = () => {
    const exportRows =
      viewMode === 'grouped'
        ? groupedSections.flatMap((sec) => sec.items)
        : sortedFlatRows;

    exportTableToXlsx({
      fileName: `BRS_Andil_Subkelompok_${metricLabel}_${activeRegion}${
        selectedKelompokMeta ? `_Kel_${selectedKelompokMeta.kelompokKode}` : ''
      }_${tahun}_${bulan}.xlsx`,
      sheetName: `Subkelompok_${metricLabel}`,
      title: `BRS — ANDIL SUBKELOMPOK ${metricLabel.toUpperCase()} (${activeRegionLabel})`,
      subtitle: `Periode: ${periodLabel} · Indikator: ${metricLabel}${
        selectedKelompokMeta
          ? ` · Kelompok: ${selectedKelompokMeta.kelompokKode} — ${selectedKelompokMeta.kelompokNama}`
          : ' · Semua Kelompok'
      }`,
      headers: [
        'No',
        'Kode Kelompok',
        'Kelompok Pengeluaran',
        'Kode Subkelompok',
        'Subkelompok',
        'IHK Tahun Lalu',
        'IHK Berjalan',
        `Inf ${metricLabel} (%)`,
        `Andil ${metricLabel}`,
        'Jumlah Komoditas',
      ],
      rows: exportRows.map((r, idx) => [
        idx + 1,
        r.kelompokKode,
        r.kelompokNama,
        r.kodeSubkelompok,
        r.namaSubkelompok,
        r.ihkPrevYear !== null ? Number(r.ihkPrevYear.toFixed(2)) : null,
        Number(r.ihkCurr.toFixed(2)),
        Number(getMetricInf(r, metric).toFixed(2)),
        Number(getMetricAndil(r, metric).toFixed(4)),
        r.commodityCount,
      ]),
    });
  };

  const renderSortIcon = (isSorted: boolean, sortDir: TableSortDirection) => {
    if (!isSorted) return <ArrowUpDown className="h-3 w-3 opacity-40 shrink-0" />;
    return sortDir === 'asc' ? (
      <ArrowUp className="h-3 w-3 text-slate-900 shrink-0" />
    ) : (
      <ArrowDown className="h-3 w-3 text-slate-900 shrink-0" />
    );
  };

  const renderHeader = (
    field: SubSortField,
    label: string,
    align: 'left' | 'right' | 'center' = 'right'
  ) => {
    const active = sort.isSorted(field);
    return (
      <th
        aria-sort={active ? (sort.sortDir === 'asc' ? 'ascending' : 'descending') : 'none'}
        className={`px-2.5 py-2 font-semibold whitespace-nowrap ${
          align === 'left' ? 'text-left' : align === 'center' ? 'text-center' : 'text-right'
        }`}
      >
        <button
          type="button"
          onClick={() => sort.toggleSort(field)}
          title={`Urutkan berdasarkan ${label}`}
          className={`inline-flex items-center gap-1 transition-colors hover:text-slate-900 ${
            active ? 'text-slate-900 font-bold' : 'text-slate-600'
          }`}
        >
          <span>{label}</span>
          {renderSortIcon(active, sort.sortDir)}
        </button>
      </th>
    );
  };

  return (
    <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
      <CompactToolbar
        title={`Andil Subkelompok (${metricLabel}) — ${activeRegionLabel}`}
        subtitle={`${periodLabel} · ${matchingRows.length} subkelompok${
          selectedKelompokMeta
            ? ` · ${selectedKelompokMeta.kelompokKode} — ${selectedKelompokMeta.kelompokNama}`
            : ` · ${groupedSections.length} kelompok`
        }`}
        tooltip="Menampilkan IHK, tingkat inflasi, dan andil subkelompok (flag 2) menurut kelompok pengeluaran. Klik angka komoditas untuk membuka rincian komoditasnya."
        filters={
          <div className="flex flex-wrap items-center gap-2">
            <div
              className="inline-flex h-8 items-center rounded-md border border-slate-300 bg-slate-100 p-0.5"
              role="group"
              aria-label="Filter indikator subkelompok"
            >
              {(
                [
                  { id: 'MOM', label: 'MtM' },
                  { id: 'YTD', label: 'YtD' },
                  { id: 'YOY', label: 'YoY' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  aria-pressed={metric === opt.id}
                  onClick={() => onMetricChange(opt.id)}
                  className={`h-full rounded px-2.5 text-xs font-bold transition-colors whitespace-nowrap ${
                    metric === opt.id
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <div
              className="inline-flex h-8 items-center rounded-md border border-slate-300 bg-slate-100 p-0.5"
              role="group"
              aria-label="Mode tampilan subkelompok"
            >
              {(
                [
                  { id: 'grouped', label: 'Per Kelompok' },
                  { id: 'flat', label: 'Daftar Datar' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  aria-pressed={viewMode === opt.id}
                  onClick={() => setViewMode(opt.id)}
                  className={`h-full rounded px-2 text-xs font-semibold transition-colors whitespace-nowrap ${
                    viewMode === opt.id
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <select
              aria-label="Filter kelompok pengeluaran subkelompok"
              value={effectiveKelompok}
              onChange={(e) => onSelectedKelompokChange(e.target.value)}
              className="h-8 max-w-[260px] rounded-md border border-slate-300 bg-white px-2.5 text-xs font-semibold text-slate-800 focus:border-slate-900 focus:outline-none"
            >
              <option value="ALL">Semua Kelompok ({breakdown.rows.length})</option>
              {kelompokOptions.map((k) => (
                <option key={k.kelompokKode} value={k.kelompokKode}>
                  {k.kelompokKode} — {k.kelompokNama} ({k.count})
                </option>
              ))}
            </select>

            {effectiveKelompok !== 'ALL' && (
              <button
                type="button"
                onClick={() => onSelectedKelompokChange('ALL')}
                className="h-8 rounded-md border border-slate-300 bg-slate-50 px-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 hover:text-slate-900 whitespace-nowrap"
              >
                Reset
              </button>
            )}
          </div>
        }
        search={{
          value: search,
          onChange: setSearch,
          placeholder: 'Cari subkelompok...',
          widthClassName: 'w-44',
        }}
        primaryAction={{
          label: 'Export Excel',
          icon: <Download className="h-3.5 w-3.5" />,
          tone: 'secondary',
          onClick: handleExport,
        }}
      />

      <div className="bg-slate-50 border-b border-slate-200 px-4 py-1.5 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600">
        <div className="flex flex-wrap items-center gap-3">
          <span>
            Urut: <strong className="text-slate-900">{getSortLabel(sort.sortKey, metric)}</strong> (
            {sort.sortDir === 'asc' ? 'naik' : 'turun'})
          </span>
          <span className="inline-flex items-center gap-1.5 text-amber-800 font-medium">
            <span className="inline-block h-2.5 w-2.5 rounded-xs bg-amber-300 border border-amber-500" />
            Andil {metricLabel} ≥ 0,0100 ({stats.pos})
          </span>
          <span className="inline-flex items-center gap-1.5 text-emerald-800 font-medium">
            <span className="inline-block h-2.5 w-2.5 rounded-xs bg-emerald-300 border border-emerald-500" />
            Andil {metricLabel} ≤ -0,0100 ({stats.neg})
          </span>
        </div>
        <span className="font-medium text-slate-600">
          Total Andil {metricLabel}:{' '}
          <strong className={`font-mono tabular-nums ${valueTextClass(stats.totalAndil)}`}>
            {formatAndil(stats.totalAndil, 4)}
          </strong>
        </span>
      </div>

      {breakdown.rows.length === 0 ? (
        <div className="px-4 py-10 text-center text-xs text-slate-500">
          Data subkelompok (flag 2) belum tersedia untuk <strong>{activeRegionLabel}</strong> pada{' '}
          <strong>{periodLabel}</strong>. Pastikan file LK BRS menyertakan baris subkelompok.
        </div>
      ) : matchingRows.length === 0 ? (
        <div className="px-4 py-8 text-center text-xs text-slate-500">
          Tidak ada subkelompok yang sesuai filter.
        </div>
      ) : viewMode === 'grouped' ? (
        <div className="overflow-x-auto max-h-[640px]">
          <table className="min-w-full text-xs border-collapse">
            <thead className="bg-slate-50 text-slate-600 sticky top-0 z-10 border-b border-slate-200">
              <tr>
                <th className="px-2.5 py-2 text-center font-semibold w-10">#</th>
                {renderHeader('kodeSubkelompok', 'Kode', 'left')}
                {renderHeader('namaSubkelompok', 'Subkelompok', 'left')}
                {renderHeader('ihkCurr', 'IHK')}
                {renderHeader('inf', `Inf ${metricLabel}`)}
                {renderHeader('andil', `Andil ${metricLabel}`)}
                {renderHeader('commodityCount', 'Komoditas', 'center')}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {groupedSections.map((sec) => {
                const kelInf = sec.header ? getMetricInf(sec.header, metric) : null;
                const kelAndil = sec.header ? getMetricAndil(sec.header, metric) : sec.sumAndil;
                return (
                  <React.Fragment key={`grp-${sec.kelompokKode}`}>
                    <tr className="bg-orange-50/90 border-t border-b border-orange-200/80 text-slate-900">
                      <td className="px-2.5 py-2 text-center font-mono text-[11px] font-bold text-orange-700">
                        {sec.kelompokKode}
                      </td>
                      <td colSpan={2} className="px-2.5 py-2 font-bold text-orange-900">
                        {sec.kelompokNama}
                        <span className="ml-2 text-[10.5px] font-medium text-orange-700/80">
                          ({sec.items.length} subkelompok)
                        </span>
                      </td>
                      <td className="px-2.5 py-2 text-right font-mono tabular-nums font-semibold text-slate-700 whitespace-nowrap">
                        {sec.header?.ihkCurr != null ? formatIndex(sec.header.ihkCurr, 2) : '—'}
                      </td>
                      <td
                        className={`px-2.5 py-2 text-right font-mono tabular-nums whitespace-nowrap ${
                          kelInf !== null ? valueTextClass(kelInf) : 'text-slate-400'
                        }`}
                      >
                        {kelInf !== null ? formatSignedPct(kelInf, 2) : '—'}
                      </td>
                      <td
                        className={`px-2.5 py-2 text-right font-mono tabular-nums font-bold whitespace-nowrap ${valueTextClass(
                          kelAndil
                        )}`}
                      >
                        {formatAndil(kelAndil, 4)}
                      </td>
                      <td className="px-2.5 py-2 text-center">
                        <button
                          type="button"
                          onClick={() => onInspectSubKelompok(sec.kelompokKode, '')}
                          className="text-[11px] font-semibold text-orange-700 hover:underline whitespace-nowrap"
                        >
                          Lihat
                        </button>
                      </td>
                    </tr>
                    {sec.items.map((r, idx) => {
                      const activeInf = getMetricInf(r, metric);
                      const activeAndil = getMetricAndil(r, metric);
                      const isPosHigh = isAndilHighlightedPos(activeAndil);
                      const isNegHigh = isAndilHighlightedNeg(activeAndil);
                      const rowClass = isPosHigh
                        ? 'bg-amber-50/75 hover:bg-amber-100/70'
                        : isNegHigh
                        ? 'bg-emerald-50/75 hover:bg-emerald-100/70'
                        : 'hover:bg-slate-50/80';
                      const idxClass = isPosHigh
                        ? 'text-amber-800 font-semibold shadow-[inset_3px_0_0_#f59e0b]'
                        : isNegHigh
                        ? 'text-emerald-800 font-semibold shadow-[inset_3px_0_0_#10b981]'
                        : 'text-slate-400';

                      return (
                        <tr key={`sub-${r.kodeSubkelompok}`} className={rowClass}>
                          <td className={`px-2.5 py-2 text-center font-mono tabular-nums ${idxClass}`}>
                            {idx + 1}
                          </td>
                          <td className="px-2.5 py-2 font-mono text-slate-500 whitespace-nowrap">
                            {r.kodeSubkelompok}
                          </td>
                          <td className="px-2.5 py-2 font-semibold text-slate-900 whitespace-normal break-words leading-snug">
                            {r.namaSubkelompok}
                          </td>
                          <td className="px-2.5 py-2 text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                            {formatIndex(r.ihkCurr, 2)}
                          </td>
                          <td
                            className={`px-2.5 py-2 text-right font-mono tabular-nums whitespace-nowrap ${valueTextClass(
                              activeInf
                            )}`}
                          >
                            {formatSignedPct(activeInf, 2)}
                          </td>
                          <td
                            className={`px-2.5 py-2 text-right font-mono tabular-nums whitespace-nowrap ${getAndilHighlightCellClass(
                              activeAndil
                            )}`}
                          >
                            {formatAndil(activeAndil, 4)}
                          </td>
                          <td className="px-2.5 py-2 text-center">
                            {r.commodityCount > 0 ? (
                              <button
                                type="button"
                                onClick={() =>
                                  onInspectSubKelompok(r.kelompokKode, r.kodeSubkelompok)
                                }
                                title={`Tampilkan ${r.commodityCount} komoditas di subkelompok ${r.kodeSubkelompok}`}
                                className="font-mono text-[11px] font-bold text-slate-700 hover:text-orange-700 hover:underline tabular-nums"
                              >
                                {r.commodityCount}
                              </button>
                            ) : (
                              <span className="text-slate-400">—</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </React.Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="overflow-x-auto max-h-[640px]">
          <table className="min-w-full text-xs border-collapse">
            <thead className="bg-slate-50 text-slate-600 sticky top-0 z-10 border-b border-slate-200">
              <tr>
                <th className="px-2.5 py-2 text-center font-semibold w-10">#</th>
                {renderHeader('kodeSubkelompok', 'Kode', 'left')}
                {renderHeader('namaSubkelompok', 'Subkelompok', 'left')}
                {renderHeader('kelompokKode', 'Kelompok', 'left')}
                {renderHeader('ihkCurr', 'IHK')}
                {renderHeader('inf', `Inf ${metricLabel}`)}
                {renderHeader('andil', `Andil ${metricLabel}`)}
                {renderHeader('commodityCount', 'Komoditas', 'center')}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {sortedFlatRows.map((r, idx) => {
                const activeInf = getMetricInf(r, metric);
                const activeAndil = getMetricAndil(r, metric);
                const isPosHigh = isAndilHighlightedPos(activeAndil);
                const isNegHigh = isAndilHighlightedNeg(activeAndil);
                const rowClass = isPosHigh
                  ? 'bg-amber-50/80 hover:bg-amber-100/75'
                  : isNegHigh
                  ? 'bg-emerald-50/80 hover:bg-emerald-100/75'
                  : 'hover:bg-slate-50/80';
                const idxClass = isPosHigh
                  ? 'text-amber-800 font-semibold shadow-[inset_3px_0_0_#f59e0b]'
                  : isNegHigh
                  ? 'text-emerald-800 font-semibold shadow-[inset_3px_0_0_#10b981]'
                  : 'text-slate-400';

                return (
                  <tr key={`flat-sub-${r.kodeSubkelompok}`} className={rowClass}>
                    <td className={`px-2.5 py-2 text-center font-mono tabular-nums ${idxClass}`}>
                      {idx + 1}
                    </td>
                    <td className="px-2.5 py-2 font-mono text-slate-500 whitespace-nowrap">
                      {r.kodeSubkelompok}
                    </td>
                    <td className="px-2.5 py-2 font-semibold text-slate-900 whitespace-normal break-words leading-snug min-w-[160px] max-w-[260px]">
                      {r.namaSubkelompok}
                    </td>
                    <td className="px-2.5 py-2 text-[11px] text-slate-600 whitespace-normal break-words leading-snug min-w-[150px] max-w-[260px]">
                      <span className="font-mono font-semibold text-slate-700">
                        {r.kelompokKode}
                      </span>{' '}
                      {r.kelompokNama}
                    </td>
                    <td className="px-2.5 py-2 text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                      {formatIndex(r.ihkCurr, 2)}
                    </td>
                    <td
                      className={`px-2.5 py-2 text-right font-mono tabular-nums whitespace-nowrap ${valueTextClass(
                        activeInf
                      )}`}
                    >
                      {formatSignedPct(activeInf, 2)}
                    </td>
                    <td
                      className={`px-2.5 py-2 text-right font-mono tabular-nums whitespace-nowrap ${getAndilHighlightCellClass(
                        activeAndil
                      )}`}
                    >
                      {formatAndil(activeAndil, 4)}
                    </td>
                    <td className="px-2.5 py-2 text-center">
                      {r.commodityCount > 0 ? (
                        <button
                          type="button"
                          onClick={() => onInspectSubKelompok(r.kelompokKode, r.kodeSubkelompok)}
                          title={`Tampilkan ${r.commodityCount} komoditas di subkelompok ${r.kodeSubkelompok}`}
                          className="font-mono text-[11px] font-bold text-slate-700 hover:text-orange-700 hover:underline tabular-nums"
                        >
                          {r.commodityCount}
                        </button>
                      ) : (
                        <span className="text-slate-400">—</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
};
