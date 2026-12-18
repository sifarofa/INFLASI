import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowDownRight,
  ArrowUp,
  ArrowUpDown,
  ArrowUpRight,
  Check,
  Columns3,
  Download,
  ExternalLink,
  RotateCcw,
} from 'lucide-react';
import type {
  AdminRole,
  HierarchyFlag,
  PeriodSelection,
  RegionCode,
  RegionLKResult,
  TabelJejerRow,
} from '../types/inflasi';
import {
  formatPeriodLabel,
  getCurrentMonthLabel,
  getRegionInfo,
  JEJER_COLUMN_ORDER,
  REGIONS,
} from '../data/regions';
import { formatIndex, formatNumber, formatSignedPct } from '../utils/formatters';
import { exportTabelJejerWorkbook, type JejerMetricExport } from '../utils/excelExporter';
import { useTableSort } from '../hooks/useTableSort';
import { CompactToolbar } from './ui/CompactToolbar';

interface DashboardViewProps {
  results: Record<RegionCode, RegionLKResult>;
  jejerRows: TabelJejerRow[];
  period: PeriodSelection;
  selectedRegion: RegionCode;
  userRole: AdminRole;
  allowedRegion: RegionCode;
  onSelectRegion: (code: RegionCode) => void;
  onNavigateToLK: (code: RegionCode) => void;
}

type DirectionFilter = 'ALL' | 'MOVED' | 'POSITIVE' | 'NEGATIVE';
type LevelView = 'COMMODITY' | 'KELOMPOK' | 'SUBKELOMPOK';
type ProvinsiSortKey = 'CODE' | 'NAMA' | 'ARAH' | RegionCode;
type KabKotaSortKey =
  | 'CODE'
  | 'NAMA'
  | 'ANDIL'
  | 'ANDIL_BPS'
  | 'INFLASI'
  | 'ANDIL_YTD'
  | 'INFLASI_YTD'
  | 'RH'
  | 'IHK'
  | 'ARAH';

const METRIC_OPTIONS: Array<{ id: JejerMetricExport; label: string; title: string }> = [
  { id: 'andil', label: 'Andil %', title: 'Andil Inflasi MtM (%)' },
  { id: 'andilBps', label: 'bps', title: 'Andil Inflasi MtM (bps / ×100)' },
  { id: 'inflasi', label: 'Inf %', title: 'Inflasi MtM (%)' },
  { id: 'andilYtd', label: 'Andil YtD', title: 'Prediksi Andil YtD (% vs Des T-1)' },
  { id: 'inflasiYtd', label: 'Inf YtD', title: 'Prediksi Inflasi YtD (% vs Des T-1)' },
  { id: 'rh', label: 'RH', title: 'Relatif Harga (RH)' },
  { id: 'ihk', label: 'IHK', title: 'Indeks Harga Konsumen (IHK)' },
];

const SHORT_REGION_LABEL: Record<RegionCode, string> = {
  '6100': 'Kalbar',
  '6106': 'Ketapang',
  '6107': 'Sintang',
  '6111': 'KKU',
  '6171': 'Pontianak',
  '6172': 'Singkawang',
};

export const DashboardView: React.FC<DashboardViewProps> = ({
  results,
  jejerRows,
  period,
  selectedRegion,
  userRole,
  allowedRegion,
  onSelectRegion,
  onNavigateToLK,
}) => {
  const isProvinsi = userRole === 'PROVINSI';
  const targetRegion: RegionCode = isProvinsi ? selectedRegion : allowedRegion;

  const [metric, setMetric] = useState<JejerMetricExport>('andil');
  const [levelView, setLevelView] = useState<LevelView>('COMMODITY');
  const [kelompokFilter, setKelompokFilter] = useState<string>('ALL');
  const [directionFilter, setDirectionFilter] = useState<DirectionFilter>('ALL');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [visibleRegions, setVisibleRegions] = useState<RegionCode[]>(JEJER_COLUMN_ORDER);
  const [regionFilterOpen, setRegionFilterOpen] = useState(false);
  const regionDropdownRef = useRef<HTMLDivElement>(null);

  const provSort = useTableSort<ProvinsiSortKey>({
    initialKey: '6100',
    initialDir: 'desc',
    ascByDefaultKeys: ['CODE', 'NAMA'],
  });

  const kabSort = useTableSort<KabKotaSortKey>({
    initialKey: 'ANDIL',
    initialDir: 'desc',
    ascByDefaultKeys: ['CODE', 'NAMA'],
  });

  useEffect(() => {
    if (!regionFilterOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (regionDropdownRef.current && !regionDropdownRef.current.contains(e.target as Node)) {
        setRegionFilterOpen(false);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setRegionFilterOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleKey);
    };
  }, [regionFilterOpen]);

  const currMonth = getCurrentMonthLabel(period);
  const periodShort = `${currMonth.slice(0, 3)} ${period.year}`;
  const regionMeta = getRegionInfo(targetRegion);
  const scopedResult = results[targetRegion];

  const kelompokOptions = useMemo(
    () => (isProvinsi ? results['6100'].kelompokList : scopedResult.kelompokList),
    [isProvinsi, results, scopedResult]
  );

  const umumRow = useMemo(() => jejerRows.find((r) => r.flag === 0), [jejerRows]);

  const activeRegionColumns = useMemo(
    () => JEJER_COLUMN_ORDER.filter((code) => visibleRegions.includes(code)),
    [visibleRegions]
  );

  const toggleRegionColumn = (code: RegionCode) => {
    setVisibleRegions((prev) => {
      if (prev.includes(code)) {
        if (prev.length === 1) return prev;
        return prev.filter((c) => c !== code);
      }
      return JEJER_COLUMN_ORDER.filter((c) => c === code || prev.includes(c));
    });
  };

  const isYtdMetric = metric === 'andilYtd' || metric === 'inflasiYtd';

  const getNumericVal = (row: TabelJejerRow, rCode: RegionCode): number | null => {
    const cell = row.cells[rCode];
    if (!cell || !cell.inPakom) return null;
    if (metric === 'andil') return cell.andilInflasi ?? 0;
    if (metric === 'andilBps') return (cell.andilInflasi ?? 0) * 100;
    if (metric === 'inflasi') return cell.inflasi ?? 0;
    if (metric === 'andilYtd') return cell.andilYtd;
    if (metric === 'inflasiYtd') return cell.inflasiYtd;
    if (metric === 'rh') return cell.rhCurrent ?? 100;
    return cell.ihkCurrent ?? 0;
  };

  // Provinsi: full 6-region Tabel Jejer filtering & sorting
  const provinsiRows = useMemo(() => {
    if (!isProvinsi) return [];
    const targetFlag: HierarchyFlag =
      levelView === 'COMMODITY' ? 3 : levelView === 'KELOMPOK' ? 1 : 2;
    const q = searchQuery.trim().toLowerCase();

    const filtered = jejerRows.filter((row) => {
      if (row.flag !== targetFlag) return false;
      if (kelompokFilter !== 'ALL' && row.kelompokCode !== kelompokFilter) return false;
      if (q) {
        const hitKode = row.kode.toLowerCase().includes(q);
        const hitNama = row.nama.toLowerCase().includes(q);
        if (!hitKode && !hitNama) return false;
      }
      if (directionFilter !== 'ALL') {
        const hasMovement = activeRegionColumns.some((c) => {
          const cell = row.cells[c];
          const val = isYtdMetric ? cell.andilYtd : cell.andilInflasi;
          return cell.inPakom && val !== null && Math.abs(val) > 0.000001;
        });
        const kalbarVal = isYtdMetric
          ? row.cells['6100']?.andilYtd ?? null
          : row.cells['6100']?.andilInflasi ?? null;
        if (directionFilter === 'MOVED' && !hasMovement) return false;
        if (directionFilter === 'POSITIVE' && (kalbarVal === null || kalbarVal <= 0.000001)) {
          return false;
        }
        if (directionFilter === 'NEGATIVE' && (kalbarVal === null || kalbarVal >= -0.000001)) {
          return false;
        }
      }
      return true;
    });

    return filtered.sort((a, b) => {
      if (provSort.sortKey === 'CODE') {
        return provSort.sortDir === 'asc'
          ? a.kode.localeCompare(b.kode)
          : b.kode.localeCompare(a.kode);
      }
      if (provSort.sortKey === 'NAMA') {
        return provSort.sortDir === 'asc'
          ? a.nama.localeCompare(b.nama)
          : b.nama.localeCompare(a.nama);
      }
      if (provSort.sortKey === 'ARAH') {
        const scoreA = isYtdMetric ? a.upCountYtd - a.downCountYtd : a.upCount - a.downCount;
        const scoreB = isYtdMetric ? b.upCountYtd - b.downCountYtd : b.upCount - b.downCount;
        if (scoreA !== scoreB) {
          return provSort.sortDir === 'desc' ? scoreB - scoreA : scoreA - scoreB;
        }
        return a.kode.localeCompare(b.kode);
      }
      const va = getNumericVal(a, provSort.sortKey);
      const vb = getNumericVal(b, provSort.sortKey);
      if (va === null && vb === null) return a.kode.localeCompare(b.kode);
      if (va === null) return 1;
      if (vb === null) return -1;
      return provSort.sortDir === 'desc' ? vb - va : va - vb;
    });
  }, [
    isProvinsi,
    jejerRows,
    levelView,
    kelompokFilter,
    searchQuery,
    directionFilter,
    activeRegionColumns,
    provSort.sortKey,
    provSort.sortDir,
    metric,
    isYtdMetric,
  ]);

  // Kab/Kota: strictly scoped single-region rows
  const kabKotaRows = useMemo(() => {
    if (isProvinsi) return [];
    const targetFlag: HierarchyFlag =
      levelView === 'COMMODITY' ? 3 : levelView === 'KELOMPOK' ? 1 : 2;
    const q = searchQuery.trim().toLowerCase();

    const sourceList =
      targetFlag === 3
        ? scopedResult.commodities
        : targetFlag === 1
        ? scopedResult.kelompokList
        : scopedResult.subkelompokList;

    const filtered = sourceList.filter((row) => {
      if (kelompokFilter !== 'ALL' && row.kelompokCode !== kelompokFilter) return false;
      if (q) {
        const hitKode = row.kode.toLowerCase().includes(q);
        const hitNama = row.nama.toLowerCase().includes(q);
        if (!hitKode && !hitNama) return false;
      }
      if (directionFilter === 'MOVED' && Math.abs(row.inflasi) <= 0.0001) return false;
      if (directionFilter === 'POSITIVE' && row.andilInflasi <= 0.000001) return false;
      if (directionFilter === 'NEGATIVE' && row.andilInflasi >= -0.000001) return false;
      return true;
    });

    return [...filtered].sort((a, b) => {
      if (kabSort.sortKey === 'CODE') {
        return kabSort.sortDir === 'asc'
          ? a.kode.localeCompare(b.kode)
          : b.kode.localeCompare(a.kode);
      }
      if (kabSort.sortKey === 'NAMA') {
        return kabSort.sortDir === 'asc'
          ? a.nama.localeCompare(b.nama)
          : b.nama.localeCompare(a.nama);
      }
      const getVal = (r: typeof a): number | null => {
        if (kabSort.sortKey === 'ANDIL') return r.andilInflasi;
        if (kabSort.sortKey === 'ANDIL_BPS') return r.andilInflasi * 100;
        if (kabSort.sortKey === 'INFLASI' || kabSort.sortKey === 'ARAH') return r.inflasi;
        if (kabSort.sortKey === 'ANDIL_YTD') return r.andilYtd;
        if (kabSort.sortKey === 'INFLASI_YTD') return r.inflasiYtd;
        if (kabSort.sortKey === 'RH') return r.rhCurrent;
        return r.ihkCurrent;
      };
      const va = getVal(a);
      const vb = getVal(b);
      if (va === null && vb === null) return a.kode.localeCompare(b.kode);
      if (va === null) return 1;
      if (vb === null) return -1;
      if (va === vb) return a.kode.localeCompare(b.kode);
      return kabSort.sortDir === 'desc' ? vb - va : va - vb;
    });
  }, [
    isProvinsi,
    scopedResult,
    levelView,
    kelompokFilter,
    searchQuery,
    directionFilter,
    kabSort.sortKey,
    kabSort.sortDir,
  ]);

  const renderSortIcon = (active: boolean, dir: 'asc' | 'desc', dark = false) => {
    if (!active) {
      return <ArrowUpDown className={`h-3 w-3 shrink-0 ${dark ? 'opacity-45' : 'opacity-35'}`} />;
    }
    const cls = `h-3 w-3 shrink-0 ${dark ? 'text-sky-300' : 'text-slate-900'}`;
    return dir === 'asc' ? <ArrowUp className={cls} /> : <ArrowDown className={cls} />;
  };

  const ytdBaselineYear = results['6100'].ytdBaselineYear;

  const metricGroupTitle: Record<JejerMetricExport, string> = {
    andil: `Andil Inflasi MtM (%) — ${periodShort}`,
    andilBps: `Andil Inflasi MtM (bps) — ${periodShort}`,
    inflasi: `Inflasi MtM (%) — ${periodShort}`,
    andilYtd: `Prediksi Andil YtD (%) — s.d. ${periodShort} (vs Des ${ytdBaselineYear})`,
    inflasiYtd: `Prediksi Inflasi YtD (%) — s.d. ${periodShort} (vs Des ${ytdBaselineYear})`,
    rh: `Relatif Harga (RH) — ${periodShort}`,
    ihk: `Indeks Harga Konsumen (IHK) — ${periodShort}`,
  };

  const formatCellDisplay = (val: number | null): string => {
    if (val === null) return '—';
    if (metric === 'rh' || metric === 'ihk') return formatNumber(val, 2);
    const zeroTol = metric === 'andil' || metric === 'andilYtd' ? 0.00005 : 0.0001;
    if (Math.abs(val) < zeroTol) return '0';
    return formatNumber(val, 4);
  };

  const cellStyleClass = (val: number | null, isKalbarCol: boolean) => {
    const baseBg = isKalbarCol ? 'bg-slate-50 font-bold' : '';
    if (val === null) return `text-slate-400 ${baseBg}`;
    if (metric === 'rh') {
      if (val > 100.001) return `text-rose-700 font-semibold ${baseBg}`;
      if (val < 99.999) return `text-emerald-700 font-semibold ${baseBg}`;
      return `text-slate-600 ${baseBg}`;
    }
    if (metric === 'ihk') return `text-slate-900 font-medium ${baseBg}`;
    const tol = metric === 'andil' || metric === 'andilYtd' ? 0.00005 : 0.0001;
    if (val > tol) return `text-rose-700 ${isKalbarCol ? 'bg-slate-50 font-bold' : 'font-semibold'}`;
    if (val < -tol) return `text-emerald-700 ${isKalbarCol ? 'bg-slate-50 font-bold' : 'font-semibold'}`;
    return `text-slate-400 ${baseBg}`;
  };

  const cardOrder: RegionCode[] = ['6100', '6106', '6107', '6111', '6171', '6172'];
  const kabMovedCount = useMemo(
    () => scopedResult.commodities.filter((c) => Math.abs(c.inflasi) > 0.0005).length,
    [scopedResult]
  );

  return (
    <div className="space-y-4">
      {/* Compact KPI Strip */}
      {isProvinsi ? (
        <section className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
          {cardOrder.map((code) => {
            const reg = REGIONS.find((r) => r.code === code)!;
            const res = results[code];
            const isSelected = selectedRegion === code;
            const isProv = code === '6100';

            return (
              <div
                key={code}
                onClick={() => onSelectRegion(code)}
                onDoubleClick={() => onNavigateToLK(code)}
                role="button"
                tabIndex={0}
                title="Klik untuk pilih wilayah · Klik ganda untuk buka Lembar Kerja"
                onKeyDown={(e) => e.key === 'Enter' && onSelectRegion(code)}
                className={`rounded-lg border px-3.5 py-2.5 transition-colors cursor-pointer flex flex-col justify-between ${
                  isProv
                    ? 'bg-slate-900 text-white border-slate-900'
                    : isSelected
                    ? 'bg-white text-slate-900 border-slate-900 ring-1 ring-slate-900'
                    : 'bg-white text-slate-900 border-slate-200 hover:border-slate-400'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span
                    className={`text-[11px] font-mono font-bold ${
                      isProv ? 'text-slate-300' : 'text-slate-500'
                    }`}
                  >
                    {reg.code} · {reg.shortName}
                  </span>
                  {res.umum.inflasi >= 0 ? (
                    <ArrowUpRight
                      className={`h-3.5 w-3.5 shrink-0 ${isProv ? 'text-rose-400' : 'text-rose-600'}`}
                    />
                  ) : (
                    <ArrowDownRight
                      className={`h-3.5 w-3.5 shrink-0 ${isProv ? 'text-emerald-400' : 'text-emerald-600'}`}
                    />
                  )}
                </div>

                <p
                  className={`mt-1.5 text-xl font-extrabold font-mono tabular-nums tracking-tight ${
                    isProv
                      ? res.umum.inflasi >= 0
                        ? 'text-rose-300'
                        : 'text-emerald-300'
                      : res.umum.inflasi > 0.0005
                      ? 'text-rose-700'
                      : res.umum.inflasi < -0.0005
                      ? 'text-emerald-700'
                      : 'text-slate-900'
                  }`}
                >
                  {formatSignedPct(res.umum.inflasi, 2)}
                </p>

                <div
                  className="mt-1 flex items-center justify-between gap-1 text-[10.5px] font-mono tabular-nums"
                  title={(() => {
                    if (res.umum.inflasiYtd === null) {
                      const isEmptyMonth =
                        Math.abs(res.umum.ihkCurrent - 100) < 0.005 &&
                        Math.abs(res.umum.inflasi) < 0.0005;
                      return isEmptyMonth
                        ? 'Data periode berjalan belum diunggah di Lembar Kerja (masih kerangka NK0/IHK 100)'
                        : `Basis Final BRS / LK Des ${res.ytdBaselineYear} belum tersedia di database`;
                    }
                    const srcLabel =
                      res.ytdBaselineSource === 'BRS'
                        ? 'Final BRS'
                        : res.ytdBaselineSource === 'MIXED'
                        ? 'Final BRS + LK'
                        : 'LK';
                    return isProv
                      ? `Prediksi Inflasi YtD vs ${srcLabel} Des ${res.ytdBaselineYear} (${res.ytdRegionsReadyCount}/5 Kab/Kota)`
                      : `Prediksi Inflasi YtD terhadap ${srcLabel} Des ${res.ytdBaselineYear}`;
                  })()}
                >
                  <span className={isProv ? 'text-slate-400' : 'text-slate-500'}>
                    YtD &apos;{String(res.ytdBaselineYear).slice(-2)}
                  </span>
                  <span
                    className={`font-bold ${
                      res.umum.inflasiYtd === null
                        ? isProv
                          ? 'text-slate-500'
                          : 'text-slate-400'
                        : res.umum.inflasiYtd > 0.0005
                        ? isProv
                          ? 'text-rose-300'
                          : 'text-rose-700'
                        : res.umum.inflasiYtd < -0.0005
                        ? isProv
                          ? 'text-emerald-300'
                          : 'text-emerald-700'
                        : isProv
                        ? 'text-slate-200'
                        : 'text-slate-700'
                    }`}
                  >
                    {res.umum.inflasiYtd !== null ? formatSignedPct(res.umum.inflasiYtd, 2) : '—'}
                  </span>
                </div>

                <div
                  className={`mt-1.5 pt-1.5 border-t flex items-center justify-between text-[10.5px] font-mono tabular-nums ${
                    isProv ? 'border-slate-700 text-slate-300' : 'border-slate-100 text-slate-500'
                  }`}
                >
                  <span>IHK {formatIndex(res.umum.ihkCurrent, 2)}</span>
                  <span>{res.pakomCount} kom</span>
                </div>
              </div>
            );
          })}
        </section>
      ) : (
        <section className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5">
          <div className="rounded-lg border border-slate-900 bg-slate-900 text-white px-4 py-3">
            <span className="text-[11px] font-mono font-semibold text-slate-300">
              {regionMeta.code} · {regionMeta.name}
            </span>
            <p
              className={`mt-1 text-xl font-extrabold font-mono tabular-nums ${
                scopedResult.umum.inflasi >= 0 ? 'text-rose-300' : 'text-emerald-300'
              }`}
            >
              {formatSignedPct(scopedResult.umum.inflasi, 3)}
            </p>
            <p className="mt-0.5 text-[11px] text-slate-300">Inflasi MtM ({periodShort})</p>
          </div>

          <div
            className="rounded-lg border border-slate-200 bg-white px-4 py-3"
            title={
              scopedResult.hasYtdBaseline
                ? `Dihitung otomatis dari basis ${
                    scopedResult.ytdBaselineSource === 'BRS'
                      ? 'Final BRS'
                      : scopedResult.ytdBaselineSource === 'MIXED'
                      ? 'Final BRS & LK'
                      : 'LK'
                  } Des ${scopedResult.ytdBaselineYear}`
                : Math.abs(scopedResult.umum.ihkCurrent - 100) < 0.005 &&
                  Math.abs(scopedResult.umum.inflasi) < 0.0005
                ? 'Data bulan berjalan belum tersedia di Lembar Kerja'
                : `Unggah Final BRS Des ${scopedResult.ytdBaselineYear} (menu Rilis & Paparan) atau LK Des ${scopedResult.ytdBaselineYear} untuk mengaktifkan prediksi YtD`
            }
          >
            <span className="text-[11px] font-semibold text-slate-500">Prediksi Inflasi YtD</span>
            <p
              className={`mt-1 text-xl font-extrabold font-mono tabular-nums ${
                scopedResult.umum.inflasiYtd === null
                  ? 'text-slate-400'
                  : scopedResult.umum.inflasiYtd > 0.0005
                  ? 'text-rose-700'
                  : scopedResult.umum.inflasiYtd < -0.0005
                  ? 'text-emerald-700'
                  : 'text-slate-900'
              }`}
            >
              {scopedResult.umum.inflasiYtd !== null
                ? formatSignedPct(scopedResult.umum.inflasiYtd, 3)
                : '—'}
            </p>
            <p className="mt-0.5 text-[11px] font-mono text-slate-500 truncate">
              {scopedResult.hasYtdBaseline && scopedResult.umum.ihkDesPrev !== null
                ? `vs ${
                    scopedResult.ytdBaselineSource === 'BRS' ? 'BRS' : 'Des'
                  } '${String(scopedResult.ytdBaselineYear).slice(-2)} · IHK ${formatIndex(
                    scopedResult.umum.ihkDesPrev,
                    2
                  )}`
                : Math.abs(scopedResult.umum.ihkCurrent - 100) < 0.005 &&
                  Math.abs(scopedResult.umum.inflasi) < 0.0005
                ? 'Data periode aktif belum diisi'
                : `Basis Des ${scopedResult.ytdBaselineYear} belum ada`}
            </p>
          </div>

          <div className="rounded-lg border border-slate-200 bg-white px-4 py-3">
            <span className="text-[11px] font-semibold text-slate-500">IHK Berjalan</span>
            <p className="mt-1 text-xl font-extrabold font-mono tabular-nums text-slate-900">
              {formatIndex(scopedResult.umum.ihkCurrent, 2)}
            </p>
            <p className="mt-0.5 text-[11px] font-mono text-slate-500">
              Bulan lalu {formatIndex(scopedResult.umum.ihkPrev, 2)}
            </p>
          </div>

          <div className="rounded-lg border border-slate-200 bg-white px-4 py-3">
            <span className="text-[11px] font-semibold text-slate-500">Pakom Aktif</span>
            <p className="mt-1 text-xl font-extrabold font-mono tabular-nums text-slate-900">
              {scopedResult.pakomCount}
            </p>
            <p className="mt-0.5 text-[11px] text-slate-500">Komoditas terpantau</p>
          </div>

          <div className="rounded-lg border border-slate-200 bg-white px-4 py-3">
            <span className="text-[11px] font-semibold text-slate-500">Komoditas Bergejolak</span>
            <p className="mt-1 text-xl font-extrabold font-mono tabular-nums text-slate-900">
              {kabMovedCount}
            </p>
            <p className="mt-0.5 text-[11px] text-slate-500">Berubah harga bulan ini</p>
          </div>
        </section>
      )}

      {/* Main Comparison Table Card */}
      <section className="rounded-lg border border-slate-200 bg-white overflow-hidden">
        <CompactToolbar
          title={isProvinsi ? 'Tabel Jejer Lintas Wilayah' : `Ringkasan Komoditas — ${regionMeta.shortName}`}
          subtitle={formatPeriodLabel(period)}
          tooltip={
            isProvinsi
              ? 'Tanda (-) menandakan komoditas berada di luar Pakom wilayah tersebut. Klik header kolom untuk mengurutkan, atau pilih kolom wilayah melalui tombol Wilayah.'
              : `Data ringkasan IHK & andil komoditas untuk ${regionMeta.name}. Klik header kolom untuk mengurutkan.`
          }
          filters={
            <>
              {isProvinsi && (
                <div
                  className="inline-flex items-center rounded-md border border-slate-200 bg-slate-100 p-0.5 h-8"
                  role="group"
                  aria-label="Pilih metrik tabel jejer"
                >
                  {METRIC_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      title={opt.title}
                      onClick={() => setMetric(opt.id)}
                      className={`h-7 rounded px-2 text-[11px] font-bold transition-colors whitespace-nowrap ${
                        metric === opt.id
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              )}

              <select
                aria-label="Level hierarki"
                value={levelView}
                onChange={(e) => setLevelView(e.target.value as LevelView)}
                className="h-8 rounded-md border border-slate-300 bg-white px-2 text-xs font-semibold text-slate-800 focus:border-slate-900 focus:outline-none"
              >
                <option value="COMMODITY">Komoditas</option>
                <option value="KELOMPOK">11 Kelompok</option>
                <option value="SUBKELOMPOK">Subkelompok</option>
              </select>

              <select
                aria-label="Filter kelompok pengeluaran"
                value={kelompokFilter}
                onChange={(e) => setKelompokFilter(e.target.value)}
                className="h-8 rounded-md border border-slate-300 bg-white px-2 text-xs font-semibold text-slate-800 focus:border-slate-900 focus:outline-none max-w-[170px]"
              >
                <option value="ALL">Semua Kelompok</option>
                {kelompokOptions.map((k) => (
                  <option key={k.kode} value={k.kode}>
                    {k.kode} — {k.nama}
                  </option>
                ))}
              </select>

              <select
                aria-label="Filter arah pergerakan"
                value={directionFilter}
                onChange={(e) => setDirectionFilter(e.target.value as DirectionFilter)}
                className="h-8 rounded-md border border-slate-300 bg-white px-2 text-xs font-semibold text-slate-800 focus:border-slate-900 focus:outline-none"
              >
                <option value="ALL">Semua Baris</option>
                <option value="MOVED">Bergejolak (≠ 0)</option>
                <option value="POSITIVE">Inflasi (+)</option>
                <option value="NEGATIVE">Deflasi (-)</option>
              </select>

              {isProvinsi && (
                <div className="relative" ref={regionDropdownRef}>
                  <button
                    type="button"
                    onClick={() => setRegionFilterOpen((v) => !v)}
                    className={`h-8 inline-flex items-center gap-1.5 rounded-md border px-2.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                      visibleRegions.length < JEJER_COLUMN_ORDER.length
                        ? 'border-slate-900 bg-slate-900 text-white'
                        : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <Columns3 className="h-3.5 w-3.5" />
                    <span>
                      Wilayah ({visibleRegions.length}/{JEJER_COLUMN_ORDER.length})
                    </span>
                  </button>

                  {regionFilterOpen && (
                    <div className="absolute left-0 top-full mt-1.5 z-40 w-56 rounded-lg border border-slate-200 bg-white p-2 shadow-lg space-y-1">
                      <div className="flex items-center justify-between px-1.5 pb-1.5 border-b border-slate-100 text-[11px]">
                        <button
                          type="button"
                          onClick={() => setVisibleRegions(JEJER_COLUMN_ORDER)}
                          className="font-bold text-sky-700 hover:underline"
                        >
                          Semua (6)
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setVisibleRegions(JEJER_COLUMN_ORDER.filter((c) => c !== '6100'))
                          }
                          className="font-semibold text-slate-600 hover:text-slate-900"
                        >
                          5 Kab/Kota
                        </button>
                      </div>
                      {JEJER_COLUMN_ORDER.map((rCode) => {
                        const checked = visibleRegions.includes(rCode);
                        return (
                          <button
                            key={`vis-${rCode}`}
                            type="button"
                            onClick={() => toggleRegionColumn(rCode)}
                            className="w-full flex items-center justify-between gap-2 rounded px-2 py-1.5 text-xs hover:bg-slate-50 text-left"
                          >
                            <span className="font-medium text-slate-800">
                              <span className="font-mono text-slate-500 mr-1.5">{rCode}</span>
                              {SHORT_REGION_LABEL[rCode]}
                            </span>
                            <span
                              className={`h-4 w-4 rounded border inline-flex items-center justify-center ${
                                checked
                                  ? 'border-slate-900 bg-slate-900 text-white'
                                  : 'border-slate-300 bg-white text-transparent'
                              }`}
                            >
                              <Check className="h-3 w-3" />
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </>
          }
          search={{
            value: searchQuery,
            onChange: setSearchQuery,
            placeholder: 'Cari kode / komoditas...',
            widthClassName: 'w-40 sm:w-48',
          }}
          primaryAction={{
            label: `Buka LK ${targetRegion}`,
            icon: <ExternalLink className="h-3.5 w-3.5" />,
            onClick: () => onNavigateToLK(targetRegion),
          }}
          secondaryActions={[
            {
              id: 'export-jejer',
              label: 'Export Tabel Jejer (.xlsx)',
              description: metricGroupTitle[metric],
              icon: <Download className="h-3.5 w-3.5 text-emerald-700" />,
              onClick: () =>
                exportTabelJejerWorkbook(
                  jejerRows,
                  period,
                  metric,
                  isProvinsi ? undefined : allowedRegion
                ),
            },
            {
              id: 'reset-sort',
              label: 'Reset Urutan Default',
              icon: <RotateCcw className="h-3.5 w-3.5 text-slate-600" />,
              onClick: () => (isProvinsi ? provSort.resetSort() : kabSort.resetSort()),
              dividerBefore: true,
            },
          ]}
        />

        {isProvinsi && isYtdMetric && results['6100'].ytdRegionsReadyCount < 5 && (
          <div className="px-4 py-2 border-b border-amber-200 bg-amber-50 text-[11px] text-amber-900 flex flex-wrap items-center justify-between gap-2">
            <span>
              {results['6100'].ytdRegionsReadyCount === 0
                ? Math.abs(results['6100'].umum.ihkCurrent - 100) < 0.005 &&
                  Math.abs(results['6100'].umum.inflasi) < 0.0005
                  ? `Data Lembar Kerja periode ${formatPeriodLabel(period)} belum tersedia di database, sehingga prediksi YtD belum dapat dihitung.`
                  : `Basis Final BRS / LK Desember ${ytdBaselineYear} belum tersedia di database. Unggah di menu Rilis & Paparan agar prediksi YtD terhitung otomatis.`
                : `Prediksi YtD 6100 Kalimantan Barat dihitung dari ${results['6100'].ytdRegionsReadyCount}/5 Kab/Kota yang memiliki data bulan berjalan & basis Des ${ytdBaselineYear}.`}
            </span>
          </div>
        )}

        {/* Table Body */}
        <div className="overflow-auto max-h-[68vh]">
          {isProvinsi ? (
            <table className="w-full min-w-[780px] text-left border-collapse text-[11px]">
              <thead className="sticky top-0 z-20">
                <tr className="bg-slate-900 text-white text-[11px] font-bold">
                  <th
                    rowSpan={2}
                    onClick={() => provSort.toggleSort('CODE')}
                    className="sticky left-0 z-30 w-[84px] min-w-[84px] bg-slate-900 py-2 px-2 border-r border-slate-700 cursor-pointer hover:bg-slate-800 select-none align-middle"
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span>Kode</span>
                      {renderSortIcon(provSort.isSorted('CODE'), provSort.sortDir, true)}
                    </div>
                  </th>
                  <th
                    rowSpan={2}
                    onClick={() => provSort.toggleSort('NAMA')}
                    className="sticky left-[84px] z-30 w-[230px] min-w-[230px] max-w-[260px] bg-slate-900 py-2 px-2.5 border-r border-slate-700 cursor-pointer hover:bg-slate-800 select-none align-middle"
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="truncate">Komoditas / Kelompok</span>
                      {renderSortIcon(provSort.isSorted('NAMA'), provSort.sortDir, true)}
                    </div>
                  </th>
                  <th
                    colSpan={activeRegionColumns.length}
                    className="py-1.5 px-2 text-center border-b border-slate-700 bg-slate-800 text-slate-100 tracking-tight font-bold"
                  >
                    {metricGroupTitle[metric]}
                  </th>
                  <th
                    rowSpan={2}
                    onClick={() => provSort.toggleSort('ARAH')}
                    className="w-[88px] py-2 px-2 text-center border-l border-slate-700 cursor-pointer hover:bg-slate-800 select-none align-middle"
                  >
                    <div className="inline-flex items-center justify-center gap-0.5 leading-tight">
                      <span>Arah</span>
                      {renderSortIcon(provSort.isSorted('ARAH'), provSort.sortDir, true)}
                    </div>
                  </th>
                </tr>

                <tr className="bg-slate-100 text-slate-900 border-b border-slate-300 text-[11px] font-bold">
                  {activeRegionColumns.map((rCode) => {
                    const reg = REGIONS.find((r) => r.code === rCode)!;
                    const isSorted = provSort.isSorted(rCode);
                    const isKalbar = rCode === '6100';
                    return (
                      <th
                        key={rCode}
                        onClick={() => provSort.toggleSort(rCode)}
                        title={reg.name}
                        className={`py-1.5 px-2 text-right border-r border-slate-200 cursor-pointer select-none transition-colors whitespace-nowrap ${
                          isKalbar
                            ? 'bg-slate-200 text-slate-900 hover:bg-slate-300'
                            : 'hover:bg-slate-200/70'
                        }`}
                      >
                        <div className="flex items-center justify-end gap-1">
                          <span>{SHORT_REGION_LABEL[rCode]}</span>
                          {renderSortIcon(isSorted, provSort.sortDir)}
                        </div>
                      </th>
                    );
                  })}
                </tr>

                {umumRow && (
                  <tr className="bg-slate-900 text-white font-mono text-[11px] border-b border-slate-700">
                    <td className="sticky left-0 z-30 bg-slate-900 py-2 px-2 border-r border-slate-700 font-bold">
                      0
                    </td>
                    <td className="sticky left-[84px] z-30 bg-slate-900 py-2 px-2.5 font-sans font-extrabold border-r border-slate-700 truncate">
                      TOTAL / UMUM
                    </td>
                    {activeRegionColumns.map((rCode) => {
                      const val = getNumericVal(umumRow, rCode);
                      return (
                        <td
                          key={rCode}
                          className={`py-2 px-2 text-right tabular-nums border-r border-slate-800 whitespace-nowrap ${
                            rCode === '6100' ? 'bg-slate-800 font-extrabold' : 'font-semibold'
                          }`}
                        >
                          {formatCellDisplay(val)}
                        </td>
                      );
                    })}
                    <td className="py-2 px-2 text-center font-sans font-semibold text-slate-200 whitespace-nowrap">
                      {isYtdMetric
                        ? `${umumRow.upCountYtd}↑ · ${umumRow.downCountYtd}↓`
                        : `${umumRow.upCount}↑ · ${umumRow.downCount}↓`}
                    </td>
                  </tr>
                )}
              </thead>

              <tbody className="divide-y divide-slate-100">
                {provinsiRows.length === 0 ? (
                  <tr>
                    <td
                      colSpan={activeRegionColumns.length + 3}
                      className="py-10 text-center text-slate-500 font-medium"
                    >
                      Tidak ada baris yang sesuai dengan filter saat ini.
                    </td>
                  </tr>
                ) : (
                  provinsiRows.map((row) => {
                    const rowUp = isYtdMetric ? row.upCountYtd : row.upCount;
                    const rowDown = isYtdMetric ? row.downCountYtd : row.downCount;
                    const rowActive = isYtdMetric
                      ? row.upCountYtd + row.downCountYtd + row.flatCountYtd
                      : row.activeRegionCount;

                    return (
                      <tr key={row.kode} className="group hover:bg-slate-50 transition-colors">
                        <td className="sticky left-0 z-10 bg-white group-hover:bg-slate-50 py-2 px-2 font-mono text-[11px] font-medium text-slate-600 border-r border-slate-100 whitespace-nowrap">
                          {row.kode}
                        </td>
                        <td
                          className="sticky left-[84px] z-10 bg-white group-hover:bg-slate-50 py-2 px-2.5 font-semibold text-slate-900 border-r border-slate-200 truncate max-w-[260px]"
                          title={row.nama}
                        >
                          {row.nama}
                        </td>
                        {activeRegionColumns.map((rCode) => {
                          const val = getNumericVal(row, rCode);
                          const isKalbar = rCode === '6100';
                          return (
                            <td
                              key={rCode}
                              className={`py-2 px-2 text-right font-mono tabular-nums border-r border-slate-100 whitespace-nowrap ${cellStyleClass(
                                val,
                                isKalbar
                              )}`}
                            >
                              {formatCellDisplay(val)}
                            </td>
                          );
                        })}
                        <td className="py-2 px-2 text-center font-mono text-[11px] whitespace-nowrap">
                          {rowActive === 0 ? (
                            <span className="text-slate-400 font-medium">—</span>
                          ) : rowUp === 0 && rowDown === 0 ? (
                            <span className="text-slate-400 font-medium">● Stabil</span>
                          ) : rowUp > 0 && rowDown === 0 ? (
                            <span className="text-rose-700 font-bold">
                              {rowUp}/{rowActive} ↑
                            </span>
                          ) : rowDown > 0 && rowUp === 0 ? (
                            <span className="text-emerald-700 font-bold">
                              {rowDown}/{rowActive} ↓
                            </span>
                          ) : (
                            <span className="text-amber-700 font-bold">
                              {rowUp}↑/{rowDown}↓
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          ) : (
            <table className="w-full min-w-[880px] text-left border-collapse text-[11px]">
              <thead className="sticky top-0 z-20">
                <tr className="bg-slate-900 text-white text-[11px] font-bold">
                  <th
                    onClick={() => kabSort.toggleSort('CODE')}
                    className="sticky left-0 z-30 w-[84px] bg-slate-900 py-2 px-2 border-r border-slate-700 cursor-pointer hover:bg-slate-800 select-none"
                  >
                    <div className="flex items-center gap-1">
                      <span>Kode</span>
                      {renderSortIcon(kabSort.isSorted('CODE'), kabSort.sortDir, true)}
                    </div>
                  </th>
                  <th
                    onClick={() => kabSort.toggleSort('NAMA')}
                    className="sticky left-[84px] z-30 w-[240px] bg-slate-900 py-2 px-2.5 border-r border-slate-700 cursor-pointer hover:bg-slate-800 select-none"
                  >
                    <div className="flex items-center gap-1">
                      <span>Komoditas / Kelompok</span>
                      {renderSortIcon(kabSort.isSorted('NAMA'), kabSort.sortDir, true)}
                    </div>
                  </th>
                  <th
                    onClick={() => kabSort.toggleSort('ANDIL')}
                    className="py-2 px-2 text-right border-r border-slate-700 cursor-pointer hover:bg-slate-800 select-none whitespace-nowrap"
                  >
                    <div className="flex items-center justify-end gap-1">
                      <span>Andil MtM</span>
                      {renderSortIcon(kabSort.isSorted('ANDIL'), kabSort.sortDir, true)}
                    </div>
                  </th>
                  <th
                    onClick={() => kabSort.toggleSort('ANDIL_BPS')}
                    className="py-2 px-2 text-right border-r border-slate-700 cursor-pointer hover:bg-slate-800 select-none whitespace-nowrap"
                  >
                    <div className="flex items-center justify-end gap-1">
                      <span>Andil (bps)</span>
                      {renderSortIcon(kabSort.isSorted('ANDIL_BPS'), kabSort.sortDir, true)}
                    </div>
                  </th>
                  <th
                    onClick={() => kabSort.toggleSort('INFLASI')}
                    className="py-2 px-2 text-right border-r border-slate-700 cursor-pointer hover:bg-slate-800 select-none whitespace-nowrap"
                  >
                    <div className="flex items-center justify-end gap-1">
                      <span>Inflasi MtM</span>
                      {renderSortIcon(kabSort.isSorted('INFLASI'), kabSort.sortDir, true)}
                    </div>
                  </th>
                  <th
                    onClick={() => kabSort.toggleSort('ANDIL_YTD')}
                    title={`Prediksi Andil YtD terhadap Des ${scopedResult.ytdBaselineYear}`}
                    className="py-2 px-2 text-right border-r border-slate-700 cursor-pointer hover:bg-slate-800 select-none whitespace-nowrap"
                  >
                    <div className="flex items-center justify-end gap-1">
                      <span>Andil YtD</span>
                      {renderSortIcon(kabSort.isSorted('ANDIL_YTD'), kabSort.sortDir, true)}
                    </div>
                  </th>
                  <th
                    onClick={() => kabSort.toggleSort('INFLASI_YTD')}
                    title={`Prediksi Inflasi YtD terhadap Des ${scopedResult.ytdBaselineYear}`}
                    className="py-2 px-2 text-right border-r border-slate-700 cursor-pointer hover:bg-slate-800 select-none whitespace-nowrap"
                  >
                    <div className="flex items-center justify-end gap-1">
                      <span>Inflasi YtD</span>
                      {renderSortIcon(kabSort.isSorted('INFLASI_YTD'), kabSort.sortDir, true)}
                    </div>
                  </th>
                  <th
                    onClick={() => kabSort.toggleSort('RH')}
                    className="py-2 px-2 text-right border-r border-slate-700 cursor-pointer hover:bg-slate-800 select-none whitespace-nowrap"
                  >
                    <div className="flex items-center justify-end gap-1">
                      <span>RH (N)</span>
                      {renderSortIcon(kabSort.isSorted('RH'), kabSort.sortDir, true)}
                    </div>
                  </th>
                  <th
                    onClick={() => kabSort.toggleSort('IHK')}
                    className="py-2 px-2 text-right border-r border-slate-700 cursor-pointer hover:bg-slate-800 select-none whitespace-nowrap"
                  >
                    <div className="flex items-center justify-end gap-1">
                      <span>IHK (N)</span>
                      {renderSortIcon(kabSort.isSorted('IHK'), kabSort.sortDir, true)}
                    </div>
                  </th>
                  <th
                    onClick={() => kabSort.toggleSort('ARAH')}
                    className="py-2 px-2 text-center cursor-pointer hover:bg-slate-800 select-none whitespace-nowrap"
                  >
                    <div className="flex items-center justify-center gap-1">
                      <span>Arah</span>
                      {renderSortIcon(kabSort.isSorted('ARAH'), kabSort.sortDir, true)}
                    </div>
                  </th>
                </tr>

                <tr className="bg-slate-800 text-white font-mono text-[11px] border-b border-slate-700">
                  <td className="sticky left-0 z-30 bg-slate-800 py-2 px-2 border-r border-slate-700 font-bold">
                    0
                  </td>
                  <td className="sticky left-[84px] z-30 bg-slate-800 py-2 px-2.5 font-sans font-extrabold border-r border-slate-700 truncate">
                    TOTAL / UMUM ({regionMeta.shortName})
                  </td>
                  <td className="py-2 px-2 text-right tabular-nums border-r border-slate-700 font-bold">
                    {formatNumber(scopedResult.umum.andilInflasi, 4)}
                  </td>
                  <td className="py-2 px-2 text-right tabular-nums border-r border-slate-700 font-bold">
                    {formatNumber(scopedResult.umum.andilInflasi * 100, 2)}
                  </td>
                  <td className="py-2 px-2 text-right tabular-nums border-r border-slate-700 font-bold">
                    {formatSignedPct(scopedResult.umum.inflasi, 3)}
                  </td>
                  <td className="py-2 px-2 text-right tabular-nums border-r border-slate-700 font-bold">
                    {scopedResult.umum.andilYtd !== null
                      ? formatNumber(scopedResult.umum.andilYtd, 4)
                      : '—'}
                  </td>
                  <td className="py-2 px-2 text-right tabular-nums border-r border-slate-700 font-bold">
                    {scopedResult.umum.inflasiYtd !== null
                      ? formatSignedPct(scopedResult.umum.inflasiYtd, 3)
                      : '—'}
                  </td>
                  <td className="py-2 px-2 text-right tabular-nums border-r border-slate-700">
                    {formatNumber(scopedResult.umum.rhCurrent, 3)}
                  </td>
                  <td className="py-2 px-2 text-right tabular-nums border-r border-slate-700">
                    {formatIndex(scopedResult.umum.ihkCurrent, 2)}
                  </td>
                  <td className="py-2 px-2 text-center font-sans font-bold">
                    {scopedResult.umum.inflasi > 0.0005
                      ? 'Inflasi ↑'
                      : scopedResult.umum.inflasi < -0.0005
                      ? 'Deflasi ↓'
                      : 'Stabil'}
                  </td>
                </tr>
              </thead>

              <tbody className="divide-y divide-slate-100">
                {kabKotaRows.length === 0 ? (
                  <tr>
                    <td colSpan={10} className="py-10 text-center text-slate-500 font-medium">
                      Tidak ada baris yang sesuai dengan filter saat ini.
                    </td>
                  </tr>
                ) : (
                  kabKotaRows.map((row) => (
                    <tr key={row.kode} className="group hover:bg-slate-50 transition-colors">
                      <td className="sticky left-0 z-10 bg-white group-hover:bg-slate-50 py-2 px-2 font-mono text-[11px] font-medium text-slate-600 border-r border-slate-100 whitespace-nowrap">
                        {row.kode}
                      </td>
                      <td
                        className="sticky left-[84px] z-10 bg-white group-hover:bg-slate-50 py-2 px-2.5 font-semibold text-slate-900 border-r border-slate-200 truncate max-w-[260px]"
                        title={row.nama}
                      >
                        {row.nama}
                      </td>
                      <td
                        className={`py-2 px-2 text-right font-mono tabular-nums border-r border-slate-100 font-semibold ${
                          row.andilInflasi > 0.00005
                            ? 'text-rose-700'
                            : row.andilInflasi < -0.00005
                            ? 'text-emerald-700'
                            : 'text-slate-400'
                        }`}
                      >
                        {Math.abs(row.andilInflasi) < 0.00005 ? '0' : formatNumber(row.andilInflasi, 4)}
                      </td>
                      <td
                        className={`py-2 px-2 text-right font-mono tabular-nums border-r border-slate-100 ${
                          row.andilInflasi > 0.00005
                            ? 'text-rose-700 font-semibold'
                            : row.andilInflasi < -0.00005
                            ? 'text-emerald-700 font-semibold'
                            : 'text-slate-400'
                        }`}
                      >
                        {Math.abs(row.andilInflasi * 100) < 0.005
                          ? '0'
                          : formatNumber(row.andilInflasi * 100, 2)}
                      </td>
                      <td
                        className={`py-2 px-2 text-right font-mono tabular-nums border-r border-slate-100 font-semibold ${
                          row.inflasi > 0.0005
                            ? 'text-rose-700'
                            : row.inflasi < -0.0005
                            ? 'text-emerald-700'
                            : 'text-slate-500'
                        }`}
                      >
                        {formatSignedPct(row.inflasi, 3)}
                      </td>
                      <td
                        className={`py-2 px-2 text-right font-mono tabular-nums border-r border-slate-100 font-semibold ${
                          row.andilYtd === null
                            ? 'text-slate-400'
                            : row.andilYtd > 0.00005
                            ? 'text-rose-700'
                            : row.andilYtd < -0.00005
                            ? 'text-emerald-700'
                            : 'text-slate-400'
                        }`}
                      >
                        {row.andilYtd === null
                          ? '—'
                          : Math.abs(row.andilYtd) < 0.00005
                          ? '0'
                          : formatNumber(row.andilYtd, 4)}
                      </td>
                      <td
                        className={`py-2 px-2 text-right font-mono tabular-nums border-r border-slate-100 font-semibold ${
                          row.inflasiYtd === null
                            ? 'text-slate-400'
                            : row.inflasiYtd > 0.0005
                            ? 'text-rose-700'
                            : row.inflasiYtd < -0.0005
                            ? 'text-emerald-700'
                            : 'text-slate-500'
                        }`}
                      >
                        {row.inflasiYtd === null ? '—' : formatSignedPct(row.inflasiYtd, 3)}
                      </td>
                      <td className="py-2 px-2 text-right font-mono tabular-nums border-r border-slate-100 text-slate-800">
                        {formatNumber(row.rhCurrent, 3)}
                      </td>
                      <td className="py-2 px-2 text-right font-mono tabular-nums border-r border-slate-100 font-semibold text-slate-900">
                        {formatIndex(row.ihkCurrent, 2)}
                      </td>
                      <td className="py-2 px-2 text-center font-mono text-[11px] font-bold">
                        {row.inflasi > 0.0005 ? (
                          <span className="text-rose-700">Naik ↑</span>
                        ) : row.inflasi < -0.0005 ? (
                          <span className="text-emerald-700">Turun ↓</span>
                        ) : (
                          <span className="text-slate-400 font-medium">● Stabil</span>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          )}
        </div>

        {/* Footer */}
        <div className="px-4 py-2 border-t border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-2 text-[11px] font-medium text-slate-500">
          <span>
            Menampilkan{' '}
            <strong className="font-bold text-slate-900">
              {isProvinsi ? provinsiRows.length : kabKotaRows.length}
            </strong>{' '}
            baris
          </span>
          <span>Klik header kolom untuk mengurutkan</span>
        </div>
      </section>
    </div>
  );
};
