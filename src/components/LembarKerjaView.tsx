import React, { useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  CheckCircle2,
  Download,
  Loader2,
  Lock,
  RefreshCw,
  RotateCcw,
} from 'lucide-react';
import type {
  AdminRole,
  KabKotaCode,
  LKCalculatedRow,
  PeriodSelection,
  RegionCode,
  RegionLKResult,
} from '../types/inflasi';
import type { SupabaseConnectionStatus } from '../lib/supabase';
import {
  formatPeriodLabel,
  getCurrentMonthLabel,
  getPrevMonthLabel,
  getRegionInfo,
  KAB_KOTA_CODES,
} from '../data/regions';
import {
  formatAndil,
  formatIndex,
  formatNK,
  formatNKCompact,
  formatNumber,
  formatSignedPct,
} from '../utils/formatters';
import { exportSingleRegionWorkbook } from '../utils/excelExporter';
import { useTableSort } from '../hooks/useTableSort';
import { CompactToolbar, type ToolbarActionItem } from './ui/CompactToolbar';

interface LembarKerjaViewProps {
  results: Record<RegionCode, RegionLKResult>;
  period: PeriodSelection;
  selectedRegion: RegionCode;
  userRole: AdminRole;
  allowedRegion: RegionCode;
  connectionStatus?: SupabaseConnectionStatus;
  onRolloverPrevMonth?: (targetRegions: KabKotaCode[]) => Promise<{
    totalRolledRows: number;
    prevPeriod: PeriodSelection;
    perRegionCounts: Partial<Record<KabKotaCode, number>>;
  }>;
  onUpdateCommodityInput: (
    regionCode: KabKotaCode,
    kode: string,
    field: 'nkPrev' | 'rhCurrent',
    value: number
  ) => void;
}

type LevelFilter = 'ALL' | 'SUMMARY' | 'COMMODITY';
type LKSortKey =
  | 'DEFAULT'
  | 'KODE'
  | 'NAMA'
  | 'NK0'
  | 'NK_PREV'
  | 'NK_CURR'
  | 'PCT_PREV'
  | 'PCT_CURR'
  | 'RH'
  | 'ANDIL'
  | 'IHK_PREV'
  | 'IHK_CURR'
  | 'INFLASI'
  | 'ANDIL_YTD'
  | 'INFLASI_YTD';

export const LembarKerjaView: React.FC<LembarKerjaViewProps> = ({
  results,
  period,
  selectedRegion,
  userRole,
  allowedRegion,
  connectionStatus = 'local',
  onRolloverPrevMonth,
  onUpdateCommodityInput,
}) => {
  const isProvinsi = userRole === 'PROVINSI';
  const activeRegion = isProvinsi ? selectedRegion : allowedRegion;

  const [kelompokFilter, setKelompokFilter] = useState<string>('ALL');
  const [levelFilter, setLevelFilter] = useState<LevelFilter>('ALL');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const { sortKey, sortDir, toggleSort, resetSort } = useTableSort<LKSortKey>({
    initialKey: 'DEFAULT',
    initialDir: 'asc',
    ascByDefaultKeys: ['DEFAULT', 'KODE', 'NAMA'],
  });

  const [isRollingOver, setIsRollingOver] = useState<boolean>(false);
  const [rolloverNotice, setRolloverNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(
    null
  );
  const [editingCell, setEditingCell] = useState<{
    kode: string;
    field: 'nkPrev' | 'rhCurrent';
    draft: string;
  } | null>(null);
  const navigatingCellRef = useRef<boolean>(false);

  const regionInfo = getRegionInfo(activeRegion);
  const lk = results[activeRegion];
  const prevMonth = getPrevMonthLabel(period);
  const currMonth = getCurrentMonthLabel(period);
  const isReadOnly = regionInfo.isAggregated;

  const renderSortIcon = (key: Exclude<LKSortKey, 'DEFAULT'>) => {
    if (sortKey !== key) {
      return <ArrowUpDown className="h-3 w-3 opacity-35 shrink-0" />;
    }
    return sortDir === 'asc' ? (
      <ArrowUp className="h-3 w-3 text-slate-900 shrink-0" />
    ) : (
      <ArrowDown className="h-3 w-3 text-slate-900 shrink-0" />
    );
  };

  const filteredRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = lk.rows.filter((row) => {
      if (row.flag === 0) return false;
      if (kelompokFilter !== 'ALL' && row.kelompokCode !== kelompokFilter) return false;
      if (levelFilter === 'SUMMARY' && row.flag === 3) return false;
      if (levelFilter === 'COMMODITY' && row.flag !== 3) return false;
      if (q) {
        const hitKode = row.kode.toLowerCase().includes(q) || row.lkKode.toLowerCase().includes(q);
        const hitNama = row.nama.toLowerCase().includes(q);
        if (!hitKode && !hitNama) return false;
      }
      return true;
    });

    if (sortKey === 'DEFAULT') return list;

    return [...list].sort((a, b) => {
      if (sortKey === 'KODE') {
        return sortDir === 'asc' ? a.kode.localeCompare(b.kode) : b.kode.localeCompare(a.kode);
      }
      if (sortKey === 'NAMA') {
        return sortDir === 'asc' ? a.nama.localeCompare(b.nama) : b.nama.localeCompare(a.nama);
      }
      const getNum = (r: LKCalculatedRow): number | null => {
        switch (sortKey) {
          case 'NK0':
            return r.nk0;
          case 'NK_PREV':
            return r.nkPrev;
          case 'NK_CURR':
            return r.nkCurrent;
          case 'PCT_PREV':
            return r.pctNkPrev;
          case 'PCT_CURR':
            return r.pctNkCurrent;
          case 'RH':
            return r.rhCurrent;
          case 'ANDIL':
            return r.andilInflasi;
          case 'IHK_PREV':
            return r.ihkPrev;
          case 'IHK_CURR':
            return r.ihkCurrent;
          case 'INFLASI':
            return r.inflasi;
          case 'ANDIL_YTD':
            return r.andilYtd;
          case 'INFLASI_YTD':
            return r.inflasiYtd;
          default:
            return 0;
        }
      };
      const va = getNum(a);
      const vb = getNum(b);
      if (va === null && vb === null) return a.kode.localeCompare(b.kode);
      if (va === null) return 1;
      if (vb === null) return -1;
      if (va === vb) return a.kode.localeCompare(b.kode);
      return sortDir === 'desc' ? vb - va : va - vb;
    });
  }, [lk.rows, kelompokFilter, levelFilter, searchQuery, sortKey, sortDir]);

  const startEdit = (row: LKCalculatedRow, field: 'nkPrev' | 'rhCurrent') => {
    if (isReadOnly || row.flag !== 3) return;
    const rawVal = field === 'nkPrev' ? row.nkPrev : row.rhCurrent;
    setEditingCell({
      kode: row.kode,
      field,
      draft: String(Number(rawVal.toFixed(field === 'nkPrev' ? 2 : 6))),
    });
  };

  const commitEdit = (moveToNextRow = false) => {
    if (!editingCell || isReadOnly) {
      setEditingCell(null);
      return;
    }

    const currentKode = editingCell.kode;
    const currentField = editingCell.field;
    const parsed = Number(editingCell.draft.replace(',', '.'));
    if (Number.isFinite(parsed) && parsed >= 0) {
      onUpdateCommodityInput(activeRegion as KabKotaCode, currentKode, currentField, parsed);
    }

    if (!moveToNextRow) {
      setEditingCell(null);
      return;
    }

    const currentIdx = filteredRows.findIndex((r) => r.kode === currentKode);
    const nextCommodityRow =
      currentIdx >= 0
        ? filteredRows.slice(currentIdx + 1).find((r) => r.flag === 3)
        : undefined;

    if (nextCommodityRow) {
      navigatingCellRef.current = true;
      startEdit(nextCommodityRow, currentField);
      requestAnimationFrame(() => {
        navigatingCellRef.current = false;
      });
    } else {
      setEditingCell(null);
    }
  };

  const handleRolloverAction = async () => {
    if (!onRolloverPrevMonth) return;
    setIsRollingOver(true);
    setRolloverNotice(null);
    try {
      const targets = activeRegion === '6100' ? KAB_KOTA_CODES : [activeRegion as KabKotaCode];
      const res = await onRolloverPrevMonth(targets);
      setRolloverNotice({
        type: 'ok',
        text: `Rollover sukses: ${res.totalRolledRows} baris dari ${formatPeriodLabel(
          res.prevPeriod
        )} disalin menjadi NK (N-1) periode aktif.`,
      });
    } catch (err) {
      setRolloverNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal rollover data bulan lalu.',
      });
    } finally {
      setIsRollingOver(false);
    }
  };

  const secondaryActions: ToolbarActionItem[] = [];
  if (isProvinsi && onRolloverPrevMonth) {
    secondaryActions.push({
      id: 'rollover-prev',
      label: isRollingOver ? 'Menarik NK (N) bulan lalu...' : 'Tarik NK (N) Bulan Lalu → NK (N-1)',
      description:
        connectionStatus === 'local'
          ? 'Membutuhkan koneksi Supabase aktif'
          : `Salin NK (N) periode sebelumnya ke NK (N-1) ${activeRegion}`,
      icon: isRollingOver ? (
        <Loader2 className="h-3.5 w-3.5 animate-spin text-sky-700" />
      ) : (
        <RefreshCw className="h-3.5 w-3.5 text-sky-700" />
      ),
      onClick: () => void handleRolloverAction(),
      disabled: isRollingOver || connectionStatus === 'local',
    });
  }
  if (sortKey !== 'DEFAULT') {
    secondaryActions.push({
      id: 'reset-hierarchy',
      label: 'Reset Urutan Hierarki',
      description: 'Kembalikan urutan baris Kelompok → Subkelompok → Komoditas',
      icon: <RotateCcw className="h-3.5 w-3.5 text-slate-600" />,
      onClick: resetSort,
      dividerBefore: secondaryActions.length > 0,
    });
  }

  const rowStyle = (flag: number) => {
    if (flag === 1) return 'bg-slate-100/90 font-bold text-slate-900';
    if (flag === 2) return 'bg-slate-50/90 font-semibold text-slate-800';
    return 'bg-white text-slate-800 hover:bg-slate-50/90';
  };

  const inflasiColor = (val: number) => {
    if (val > 0.0001) return 'text-rose-700';
    if (val < -0.0001) return 'text-emerald-700';
    return 'text-slate-600';
  };

  return (
    <div className="space-y-3">
      {/* Live MtM & YtD Prediction Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
        <div className="rounded-lg border border-slate-900 bg-slate-900 text-white px-3.5 py-2.5">
          <span className="text-[11px] font-mono font-semibold text-slate-300">
            {activeRegion} · Inflasi MtM
          </span>
          <p
            className={`mt-0.5 text-lg font-extrabold font-mono tabular-nums ${
              lk.umum.inflasi > 0.0005
                ? 'text-rose-300'
                : lk.umum.inflasi < -0.0005
                ? 'text-emerald-300'
                : 'text-white'
            }`}
          >
            {formatSignedPct(lk.umum.inflasi, 3)}
          </p>
          <p className="text-[10.5px] text-slate-400">
            {currMonth} vs {prevMonth}
          </p>
        </div>

        <div
          className="rounded-lg border border-slate-200 bg-white px-3.5 py-2.5"
          title={
            lk.hasYtdBaseline
              ? `Dihitung otomatis dari basis ${
                  lk.ytdBaselineSource === 'BRS'
                    ? 'Final BRS & Paparan'
                    : lk.ytdBaselineSource === 'MIXED'
                    ? 'Final BRS & LK'
                    : 'Lembar Kerja'
                } Desember ${lk.ytdBaselineYear}`
              : Math.abs(lk.umum.ihkCurrent - 100) < 0.005 &&
                Math.abs(lk.umum.inflasi) < 0.0005
              ? 'Data bulan berjalan belum tersedia di Lembar Kerja (masih kerangka NK0)'
              : `Data Final BRS / LK Desember ${lk.ytdBaselineYear} belum tersedia di database`
          }
        >
          <span className="text-[11px] font-semibold text-slate-500">
            Prediksi Inflasi YtD
          </span>
          <p
            className={`mt-0.5 text-lg font-extrabold font-mono tabular-nums ${
              lk.umum.inflasiYtd === null
                ? 'text-slate-400'
                : lk.umum.inflasiYtd > 0.0005
                ? 'text-rose-700'
                : lk.umum.inflasiYtd < -0.0005
                ? 'text-emerald-700'
                : 'text-slate-900'
            }`}
          >
            {lk.umum.inflasiYtd !== null ? formatSignedPct(lk.umum.inflasiYtd, 3) : '—'}
          </p>
          <p className="text-[10.5px] font-mono text-slate-500 truncate">
            {lk.hasYtdBaseline
              ? (() => {
                  const srcTag =
                    lk.ytdBaselineSource === 'BRS'
                      ? 'Final BRS'
                      : lk.ytdBaselineSource === 'MIXED'
                      ? 'BRS+LK'
                      : 'LK';
                  return activeRegion === '6100'
                    ? `vs ${srcTag} Des '${String(lk.ytdBaselineYear).slice(-2)} · ${lk.ytdRegionsReadyCount}/5 Kab/Kota`
                    : `vs ${srcTag} Des ${lk.ytdBaselineYear}`;
                })()
              : Math.abs(lk.umum.ihkCurrent - 100) < 0.005 &&
                Math.abs(lk.umum.inflasi) < 0.0005
              ? 'Data periode aktif belum diisi'
              : `Basis Des ${lk.ytdBaselineYear} belum di DB`}
          </p>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white px-3.5 py-2.5">
          <span className="text-[11px] font-semibold text-slate-500">IHK Berjalan & Basis</span>
          <p className="mt-0.5 text-lg font-extrabold font-mono tabular-nums text-slate-900">
            {formatIndex(lk.umum.ihkCurrent, 2)}
          </p>
          <p className="text-[10.5px] font-mono text-slate-500 truncate">
            {prevMonth.slice(0, 3)} {formatIndex(lk.umum.ihkPrev, 2)} · Des{' '}
            {lk.umum.ihkDesPrev !== null ? formatIndex(lk.umum.ihkDesPrev, 2) : '—'}
          </p>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white px-3.5 py-2.5">
          <span className="text-[11px] font-semibold text-slate-500">Total NK Berjalan</span>
          <p className="mt-0.5 text-lg font-extrabold font-mono tabular-nums text-slate-900">
            {formatNKCompact(lk.umum.nkCurrent)}
          </p>
          <p className="text-[10.5px] font-mono text-slate-500 truncate">
            {lk.pakomCount} Pakom · Des{' '}
            {lk.umum.nkDesPrev !== null ? formatNKCompact(lk.umum.nkDesPrev) : '—'}
          </p>
        </div>
      </div>

      <div className="rounded-lg border border-slate-200 bg-white overflow-hidden">
        <CompactToolbar
          title="Lembar Kerja"
          subtitle={`${activeRegion} · ${lk.regionName}`}
          tooltip={
            isReadOnly
              ? `6100 Kalimantan Barat dihitung otomatis sebagai agregasi tertimbang 5 Kab/Kota (Read-only). Kolom Rumus: NK(${currMonth}), %NK, Andil, IHK, Inflasi.`
              : `Kolom Input: NK(${prevMonth}) & RH(${currMonth}) — klik sel komoditas untuk ubah langsung, tekan Enter untuk lanjut ke baris bawahnya. Kolom Rumus otomatis menghitung NK(${currMonth}), %NK, Andil, IHK, Inflasi.`
          }
          filters={
            <>
              <select
                id="lk-kelompok"
                aria-label="Filter Kelompok Pengeluaran"
                value={kelompokFilter}
                onChange={(e) => setKelompokFilter(e.target.value)}
                className="h-8 rounded-md border border-slate-300 bg-white px-2.5 text-xs font-semibold text-slate-800 focus:border-slate-900 focus:outline-none max-w-[210px]"
              >
                <option value="ALL">Semua Kelompok (01–11)</option>
                {lk.kelompokList.map((k) => (
                  <option key={k.kode} value={k.kode}>
                    {k.kode} — {k.nama}
                  </option>
                ))}
              </select>

              <select
                id="lk-level"
                aria-label="Filter Tampilan Baris"
                value={levelFilter}
                onChange={(e) => setLevelFilter(e.target.value as LevelFilter)}
                className="h-8 rounded-md border border-slate-300 bg-white px-2.5 text-xs font-semibold text-slate-800 focus:border-slate-900 focus:outline-none"
              >
                <option value="ALL">Semua Baris ({Math.max(0, lk.rows.length - 1)})</option>
                <option value="SUMMARY">
                  Kelompok & Sub ({lk.kelompokList.length + lk.subkelompokList.length})
                </option>
                <option value="COMMODITY">Komoditas ({lk.pakomCount} Pakom)</option>
              </select>
            </>
          }
          search={{
            value: searchQuery,
            onChange: setSearchQuery,
            placeholder: 'Cari kode / komoditas...',
            widthClassName: 'w-44 sm:w-52',
          }}
          rightSlot={
            <span className="hidden xl:inline-flex items-center gap-1.5 text-[11px] font-mono text-slate-500 mr-1">
              {isReadOnly ? (
                <>
                  <Lock className="h-3 w-3 text-slate-400" />
                  <span>Read-only</span>
                </>
              ) : (
                <span>{filteredRows.length} baris</span>
              )}
            </span>
          }
          primaryAction={{
            label: `Export LK ${activeRegion} (.xlsx)`,
            icon: <Download className="h-3.5 w-3.5" />,
            onClick: () => exportSingleRegionWorkbook(lk, period),
          }}
          secondaryActions={secondaryActions}
        />

        {rolloverNotice && (
          <div
            className={`mx-4 my-2.5 rounded-md border px-3 py-2 text-xs flex items-center gap-2 ${
              rolloverNotice.type === 'ok'
                ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                : 'border-rose-200 bg-rose-50 text-rose-800'
            }`}
          >
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>{rolloverNotice.text}</span>
          </div>
        )}

        {/* Main LK Data Table */}
        <div className="overflow-auto max-h-[75vh]">
          <table className="w-full min-w-[1060px] table-fixed text-left border-collapse text-[11px]">
            <colgroup>
              <col className="w-[6%]" />
              <col className="w-[19%]" />
              <col className="w-[6.5%]" />
              <col className="w-[7.5%]" />
              <col className="w-[7%]" />
              <col className="w-[5.5%]" />
              <col className="w-[5.5%]" />
              <col className="w-[7%]" />
              <col className="w-[6%]" />
              <col className="w-[6%]" />
              <col className="w-[6%]" />
              <col className="w-[6%]" />
              <col className="w-[6%]" />
              <col className="w-[6%]" />
            </colgroup>
            <thead className="sticky top-0 z-20 bg-slate-100 border-b border-slate-300 shadow-xs">
              <tr className="text-[10.5px] font-bold text-slate-800 select-none leading-tight">
                <th
                  onClick={() => toggleSort('KODE')}
                  className="py-2 px-1.5 border-r border-slate-200 bg-slate-100 cursor-pointer hover:bg-slate-200/70 align-middle"
                >
                  <span className="inline-flex items-center gap-0.5">
                    Kode {renderSortIcon('KODE')}
                  </span>
                </th>
                <th
                  onClick={() => toggleSort('NAMA')}
                  className="py-2 px-2 border-r border-slate-200 bg-slate-100 cursor-pointer hover:bg-slate-200/70 align-middle"
                >
                  <span className="inline-flex items-center gap-1">
                    Komoditas / Hierarki {renderSortIcon('NAMA')}
                  </span>
                </th>
                <th
                  onClick={() => toggleSort('NK0')}
                  className="py-2 px-1.5 text-right bg-slate-100 cursor-pointer hover:bg-slate-200/70 align-middle"
                  title="NK0 = SBH2022 (Bobot Dasar)"
                >
                  <span className="inline-flex items-center justify-end gap-0.5">
                    NK0 {renderSortIcon('NK0')}
                  </span>
                  <span className="block text-[9px] font-normal text-slate-500 truncate">SBH2022</span>
                </th>
                <th
                  onClick={() => toggleSort('NK_PREV')}
                  className="py-2 px-1.5 text-right bg-slate-100 border-x border-slate-200 border-b-2 border-b-sky-500 text-slate-900 cursor-pointer hover:bg-slate-200/70 align-middle"
                  title={`NK (${prevMonth}) — Input Dinamis`}
                >
                  <span className="inline-flex items-center justify-end gap-0.5">
                    <span className="text-sky-600 text-[8px]">●</span>
                    NK(N-1) {renderSortIcon('NK_PREV')}
                  </span>
                  <span className="block text-[9px] font-semibold text-sky-700 truncate">
                    {prevMonth.slice(0, 3)}
                  </span>
                </th>
                <th
                  onClick={() => toggleSort('NK_CURR')}
                  className="py-2 px-1.5 text-right bg-slate-100 cursor-pointer hover:bg-slate-200/70 align-middle"
                  title={`NK (${currMonth}) = NK(N-1) × RH / 100`}
                >
                  <span className="inline-flex items-center justify-end gap-0.5">
                    NK(N) {renderSortIcon('NK_CURR')}
                  </span>
                  <span className="block text-[9px] font-normal text-slate-500 truncate">
                    {currMonth.slice(0, 3)}
                  </span>
                </th>
                <th
                  onClick={() => toggleSort('PCT_PREV')}
                  className="py-2 px-1.5 text-right bg-slate-100 cursor-pointer hover:bg-slate-200/70 align-middle"
                  title={`%NK ${prevMonth}`}
                >
                  <span className="inline-flex items-center justify-end gap-0.5">
                    %NK {renderSortIcon('PCT_PREV')}
                  </span>
                  <span className="block text-[9px] font-normal text-slate-500">N-1</span>
                </th>
                <th
                  onClick={() => toggleSort('PCT_CURR')}
                  className="py-2 px-1.5 text-right bg-slate-100 cursor-pointer hover:bg-slate-200/70 align-middle"
                  title={`%NK ${currMonth}`}
                >
                  <span className="inline-flex items-center justify-end gap-0.5">
                    %NK {renderSortIcon('PCT_CURR')}
                  </span>
                  <span className="block text-[9px] font-normal text-slate-500">N</span>
                </th>
                <th
                  onClick={() => toggleSort('RH')}
                  className="py-2 px-1.5 text-right bg-slate-100 border-x border-slate-200 border-b-2 border-b-amber-500 text-slate-900 cursor-pointer hover:bg-slate-200/70 align-middle"
                  title={`RH (${currMonth}) — Input Dinamis`}
                >
                  <span className="inline-flex items-center justify-end gap-0.5">
                    <span className="text-amber-600 text-[8px]">●</span>
                    RH(N) {renderSortIcon('RH')}
                  </span>
                  <span className="block text-[9px] font-semibold text-amber-700 truncate">
                    {isReadOnly ? 'TIMBANG' : currMonth.slice(0, 3)}
                  </span>
                </th>
                <th
                  onClick={() => toggleSort('ANDIL')}
                  className="py-2 px-1.5 text-right bg-slate-100 cursor-pointer hover:bg-slate-200/70 align-middle"
                >
                  <span className="inline-flex items-center justify-end gap-0.5">
                    Andil {renderSortIcon('ANDIL')}
                  </span>
                  <span className="block text-[9px] font-normal text-slate-500">(%)</span>
                </th>
                <th
                  onClick={() => toggleSort('IHK_PREV')}
                  className="py-2 px-1.5 text-right bg-slate-100 cursor-pointer hover:bg-slate-200/70 align-middle"
                  title={`IHK ${prevMonth}`}
                >
                  <span className="inline-flex items-center justify-end gap-0.5">
                    IHK {renderSortIcon('IHK_PREV')}
                  </span>
                  <span className="block text-[9px] font-normal text-slate-500">N-1</span>
                </th>
                <th
                  onClick={() => toggleSort('IHK_CURR')}
                  className="py-2 px-1.5 text-right bg-slate-100 cursor-pointer hover:bg-slate-200/70 align-middle"
                  title={`IHK ${currMonth}`}
                >
                  <span className="inline-flex items-center justify-end gap-0.5">
                    IHK {renderSortIcon('IHK_CURR')}
                  </span>
                  <span className="block text-[9px] font-normal text-slate-500">N</span>
                </th>
                <th
                  onClick={() => toggleSort('INFLASI')}
                  className="py-2 px-1.5 text-right bg-slate-100 cursor-pointer hover:bg-slate-200/70 align-middle"
                >
                  <span className="inline-flex items-center justify-end gap-0.5">
                    Inf MtM {renderSortIcon('INFLASI')}
                  </span>
                  <span className="block text-[9px] font-normal text-slate-500">(%)</span>
                </th>
                <th
                  onClick={() => toggleSort('ANDIL_YTD')}
                  className="py-2 px-1.5 text-right bg-slate-100 border-l border-slate-200 cursor-pointer hover:bg-slate-200/70 align-middle"
                  title={`Prediksi Andil YtD terhadap Desember ${lk.ytdBaselineYear}`}
                >
                  <span className="inline-flex items-center justify-end gap-0.5">
                    Andil YtD {renderSortIcon('ANDIL_YTD')}
                  </span>
                  <span className="block text-[9px] font-normal text-slate-500">
                    vs Des &apos;{String(lk.ytdBaselineYear).slice(-2)}
                  </span>
                </th>
                <th
                  onClick={() => toggleSort('INFLASI_YTD')}
                  className="py-2 px-1.5 text-right bg-slate-100 cursor-pointer hover:bg-slate-200/70 align-middle"
                  title={`Prediksi Inflasi YtD terhadap Desember ${lk.ytdBaselineYear}`}
                >
                  <span className="inline-flex items-center justify-end gap-0.5">
                    Inf YtD {renderSortIcon('INFLASI_YTD')}
                  </span>
                  <span className="block text-[9px] font-normal text-slate-500">(%)</span>
                </th>
              </tr>

              {/* Sticky Pinned Row: TOTAL / UMUM Summary */}
              <tr className="bg-slate-900 text-white font-mono text-[10.5px] border-t border-slate-700">
                <td className="py-2 px-1.5 border-r border-slate-700">0</td>
                <td
                  className="py-2 px-2 font-sans font-bold border-r border-slate-700 truncate"
                  title={`TOTAL / UMUM — ${lk.regionName.toUpperCase()}`}
                >
                  TOTAL / UMUM — {lk.regionName.toUpperCase()}
                </td>
                <td
                  className="py-2 px-1.5 text-right tabular-nums truncate"
                  title={`Rp ${formatNK(lk.umum.nk0)}`}
                >
                  {formatNKCompact(lk.umum.nk0)}
                </td>
                <td
                  className="py-2 px-1.5 text-right tabular-nums bg-slate-800 border-x border-slate-700 truncate"
                  title={`Rp ${formatNK(lk.umum.nkPrev)}`}
                >
                  {formatNKCompact(lk.umum.nkPrev)}
                </td>
                <td
                  className="py-2 px-1.5 text-right tabular-nums truncate"
                  title={`Rp ${formatNK(lk.umum.nkCurrent)}`}
                >
                  {formatNKCompact(lk.umum.nkCurrent)}
                </td>
                <td className="py-2 px-1.5 text-right tabular-nums">100,00</td>
                <td className="py-2 px-1.5 text-right tabular-nums">100,00</td>
                <td className="py-2 px-1.5 text-right tabular-nums bg-slate-800 border-x border-slate-700">
                  {formatNumber(lk.umum.rhCurrent, 3)}
                </td>
                <td className="py-2 px-1.5 text-right tabular-nums">
                  {formatAndil(lk.umum.andilInflasi, 4)}
                </td>
                <td className="py-2 px-1.5 text-right tabular-nums">
                  {formatIndex(lk.umum.ihkPrev, 2)}
                </td>
                <td className="py-2 px-1.5 text-right tabular-nums">
                  {formatIndex(lk.umum.ihkCurrent, 2)}
                </td>
                <td className="py-2 px-1.5 text-right tabular-nums font-bold">
                  {formatSignedPct(lk.umum.inflasi, 3)}
                </td>
                <td
                  className="py-2 px-1.5 text-right tabular-nums border-l border-slate-700"
                  title={
                    lk.umum.nkDesPrev !== null
                      ? `Basis NK Des ${lk.ytdBaselineYear}: Rp ${formatNK(lk.umum.nkDesPrev)}`
                      : `Basis Des ${lk.ytdBaselineYear} belum tersedia`
                  }
                >
                  {lk.umum.andilYtd !== null ? formatAndil(lk.umum.andilYtd, 4) : '—'}
                </td>
                <td className="py-2 px-1.5 text-right tabular-nums font-bold">
                  {lk.umum.inflasiYtd !== null ? formatSignedPct(lk.umum.inflasiYtd, 3) : '—'}
                </td>
              </tr>
            </thead>

            <tbody className="divide-y divide-slate-100">
              {filteredRows.length === 0 ? (
                <tr>
                  <td colSpan={14} className="py-10 text-center text-slate-500">
                    Tidak ada baris komoditas yang cocok dengan filter pencarian.
                  </td>
                </tr>
              ) : (
                filteredRows.map((row) => {
                  const isCommodity = row.flag === 3;
                  const isEditingNk =
                    editingCell?.kode === row.kode && editingCell.field === 'nkPrev';
                  const isEditingRh =
                    editingCell?.kode === row.kode && editingCell.field === 'rhCurrent';

                  return (
                    <tr key={row.kode} className={`${rowStyle(row.flag)} transition-colors`}>
                      <td className="py-1.5 px-1.5 font-mono text-[10.5px] text-slate-500 border-r border-slate-100 truncate">
                        {row.kode}
                      </td>
                      <td
                        className="py-1.5 px-2 border-r border-slate-100"
                        title={`${row.nama}${row.kuesioner ? ` (${row.kuesioner})` : ''}`}
                      >
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span
                            className={`truncate ${
                              sortKey === 'DEFAULT'
                                ? row.flag === 1
                                  ? 'uppercase tracking-tight'
                                  : row.flag === 2
                                  ? 'pl-1.5'
                                  : 'pl-3'
                                : ''
                            }`}
                          >
                            {row.nama}
                          </span>
                          {row.kuesioner && isCommodity && (
                            <span className="text-[9.5px] font-mono text-slate-400 shrink-0">
                              {row.kuesioner}
                            </span>
                          )}
                        </div>
                      </td>

                      {/* NK0 */}
                      <td
                        className="py-1.5 px-1.5 text-right font-mono tabular-nums text-slate-600 truncate"
                        title={`Rp ${formatNK(row.nk0)}`}
                      >
                        {formatNKCompact(row.nk0)}
                      </td>

                      {/* NK (N-1) Spreadsheet Cell */}
                      <td
                        onClick={() => !isEditingNk && startEdit(row, 'nkPrev')}
                        title={`Rp ${formatNK(row.nkPrev)}${
                          isCommodity && !isReadOnly ? ' — Klik untuk ubah (Enter = baris bawah)' : ''
                        }`}
                        className={`p-0.5 text-right font-mono tabular-nums border-x border-slate-100 ${
                          isCommodity && !isReadOnly ? 'cursor-text' : 'text-slate-700'
                        }`}
                      >
                        {isEditingNk ? (
                          <input
                            key={`${row.kode}-nkPrev`}
                            type="text"
                            autoFocus
                            onFocus={(e) => e.currentTarget.select()}
                            value={editingCell.draft}
                            onChange={(e) =>
                              setEditingCell({ ...editingCell, draft: e.target.value })
                            }
                            onBlur={() => {
                              if (!navigatingCellRef.current) commitEdit(false);
                            }}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                commitEdit(true);
                              } else if (e.key === 'Escape') {
                                setEditingCell(null);
                              }
                            }}
                            className="w-full min-w-0 rounded border border-sky-600 bg-white px-1 py-0.5 text-right text-[11px] font-mono text-slate-900 focus:outline-none"
                          />
                        ) : (
                          <div
                            className={`px-1 py-0.5 rounded border border-transparent truncate ${
                              isCommodity && !isReadOnly
                                ? 'hover:border-slate-300 hover:bg-slate-50 text-slate-900'
                                : ''
                            }`}
                          >
                            {formatNKCompact(row.nkPrev)}
                          </div>
                        )}
                      </td>

                      {/* NK (N) Formula */}
                      <td
                        className="py-1.5 px-1.5 text-right font-mono tabular-nums truncate"
                        title={`Rp ${formatNK(row.nkCurrent)}`}
                      >
                        {formatNKCompact(row.nkCurrent)}
                      </td>

                      {/* %NK Prev */}
                      <td className="py-1.5 px-1.5 text-right font-mono tabular-nums text-slate-600 truncate">
                        {formatNumber(row.pctNkPrev, 2)}
                      </td>

                      {/* %NK Curr */}
                      <td className="py-1.5 px-1.5 text-right font-mono tabular-nums text-slate-600 truncate">
                        {formatNumber(row.pctNkCurrent, 2)}
                      </td>

                      {/* RH (N) Spreadsheet Cell */}
                      <td
                        onClick={() => !isEditingRh && startEdit(row, 'rhCurrent')}
                        title={`${formatNumber(row.rhCurrent, 6)}${
                          isCommodity && !isReadOnly ? ' — Klik untuk ubah (Enter = baris bawah)' : ''
                        }`}
                        className={`p-0.5 text-right font-mono tabular-nums border-x border-slate-100 ${
                          isCommodity && !isReadOnly ? 'cursor-text font-medium' : 'text-slate-700'
                        }`}
                      >
                        {isEditingRh ? (
                          <input
                            key={`${row.kode}-rhCurrent`}
                            type="text"
                            autoFocus
                            onFocus={(e) => e.currentTarget.select()}
                            value={editingCell.draft}
                            onChange={(e) =>
                              setEditingCell({ ...editingCell, draft: e.target.value })
                            }
                            onBlur={() => {
                              if (!navigatingCellRef.current) commitEdit(false);
                            }}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                commitEdit(true);
                              } else if (e.key === 'Escape') {
                                setEditingCell(null);
                              }
                            }}
                            className="w-full min-w-0 rounded border border-amber-600 bg-white px-1 py-0.5 text-right text-[11px] font-mono text-slate-900 focus:outline-none"
                          />
                        ) : (
                          <div
                            className={`px-1 py-0.5 rounded border border-transparent truncate ${
                              isCommodity && !isReadOnly
                                ? 'hover:border-slate-300 hover:bg-slate-50 text-slate-900'
                                : ''
                            }`}
                          >
                            {formatNumber(row.rhCurrent, 3)}
                          </div>
                        )}
                      </td>

                      {/* Andil Inflasi */}
                      <td
                        className={`py-1.5 px-1.5 text-right font-mono tabular-nums truncate ${inflasiColor(
                          row.andilInflasi
                        )}`}
                      >
                        {formatAndil(row.andilInflasi, 4)}
                      </td>

                      {/* IHK Prev */}
                      <td className="py-1.5 px-1.5 text-right font-mono tabular-nums text-slate-600 truncate">
                        {formatIndex(row.ihkPrev, 2)}
                      </td>

                      {/* IHK Curr */}
                      <td className="py-1.5 px-1.5 text-right font-mono tabular-nums text-slate-800 truncate">
                        {formatIndex(row.ihkCurrent, 2)}
                      </td>

                      {/* Inflasi MtM */}
                      <td
                        className={`py-1.5 px-1.5 text-right font-mono tabular-nums font-semibold truncate ${inflasiColor(
                          row.inflasi
                        )}`}
                      >
                        {formatSignedPct(row.inflasi, 2)}
                      </td>

                      {/* Andil YtD */}
                      <td
                        title={
                          row.nkDesPrev !== null
                            ? `NK Des ${lk.ytdBaselineYear}: Rp ${formatNK(row.nkDesPrev)}${
                                row.ihkDesPrev !== null
                                  ? ` · IHK Des: ${formatIndex(row.ihkDesPrev, 2)}`
                                  : ''
                              }`
                            : `Basis Des ${lk.ytdBaselineYear} belum tersedia`
                        }
                        className={`py-1.5 px-1.5 text-right font-mono tabular-nums border-l border-slate-100 truncate ${
                          row.andilYtd === null ? 'text-slate-400' : inflasiColor(row.andilYtd)
                        }`}
                      >
                        {row.andilYtd !== null ? formatAndil(row.andilYtd, 4) : '—'}
                      </td>

                      {/* Inflasi YtD */}
                      <td
                        title={
                          row.nkDesPrev !== null
                            ? `NK Des ${lk.ytdBaselineYear}: Rp ${formatNK(row.nkDesPrev)}`
                            : `Basis Des ${lk.ytdBaselineYear} belum tersedia`
                        }
                        className={`py-1.5 px-1.5 text-right font-mono tabular-nums font-semibold truncate ${
                          row.inflasiYtd === null ? 'text-slate-400' : inflasiColor(row.inflasiYtd)
                        }`}
                      >
                        {row.inflasiYtd !== null ? formatSignedPct(row.inflasiYtd, 2) : '—'}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

