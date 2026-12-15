import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  CalendarRange,
  CheckCircle2,
  Download,
  Eye,
  EyeOff,
  FileSpreadsheet,
  Flag,
  Layers,
  Loader2,
  MessageSquare,
  RotateCcw,
  Upload,
} from 'lucide-react';
import type {
  AdminRole,
  KabKotaCode,
  PeriodSelection,
  RegionCode,
  RespondentFrequency,
  RespondentPriceObservation,
  RespondentRHDataset,
} from '../types/inflasi';
import { formatPeriodLabel, getRegionInfo } from '../data/regions';
import {
  parseFlexibleNumber,
  parseRespondentObservations,
  readSpreadsheetRows,
  summarizeRespondentRH,
} from '../utils/excelParser';
import {
  exportRespondentAnalysisWorkbook,
  exportRespondentTemplateWorkbook,
} from '../utils/excelExporter';
import { formatIndex, formatNumber, formatSignedPct } from '../utils/formatters';
import { formatShortMonthYear } from '../utils/qualityAverageCalculator';
import { QualityPriceAverageModal } from './QualityPriceAverageModal';
import { useTableSort } from '../hooks/useTableSort';
import { CompactToolbar, type ToolbarActionItem } from './ui/CompactToolbar';

interface RespondentRHViewProps {
  period: PeriodSelection;
  selectedRegion: KabKotaCode;
  datasets: Record<string, RespondentRHDataset>;
  userRole: AdminRole;
  allowedRegion: RegionCode;
  onSetDataset: (
    frequency: RespondentFrequency,
    dataset: RespondentRHDataset,
    options?: { syncPrevMonth?: boolean }
  ) => Promise<{
    syncedToSupabase: boolean;
    savedRows: number;
    error?: string;
    prevPeriodResult?: {
      period: PeriodSelection;
      savedRows: number;
      status: 'CREATED' | 'UPDATED_AUTO' | 'MERGED_EXISTING';
      syncedToSupabase: boolean;
      error?: string;
    };
  }>;
  onUpdateObservationAnnotation?: (
    regionCode: KabKotaCode,
    frequency: RespondentFrequency,
    observationId: string,
    patch: { catatan?: string; perluPerbaikan?: boolean }
  ) => void;
  onUpdateObservationPrice?: (
    regionCode: KabKotaCode,
    frequency: RespondentFrequency,
    observationId: string,
    priceIndex: number,
    nextValue: number | null
  ) => void;
  onResetObservationPrice?: (
    regionCode: KabKotaCode,
    frequency: RespondentFrequency,
    observationId: string
  ) => void;
  onApplyCalculatedRhToLK?: (
    regionCode: KabKotaCode,
    rhUpdates: Record<string, number>,
    sourceLabel: string
  ) => Promise<{ syncedToSupabase: boolean; savedRows: number; error?: string }>;
  availableRespondentPeriods?: PeriodSelection[];
  onSelectPeriod?: (nextPeriod: PeriodSelection) => void;
  onLoadDatasetsForRange?: (params: {
    regionCodes: KabKotaCode[];
    startPeriod: PeriodSelection;
    endPeriod: PeriodSelection;
    frequencies: RespondentFrequency[];
  }) => Promise<RespondentRHDataset[]>;
}

const ObservationNoteInput: React.FC<{
  value: string;
  highlighted?: boolean;
  autoFocus?: boolean;
  onCommit: (nextNote: string) => void;
}> = ({ value, highlighted, autoFocus, onCommit }) => {
  const [draft, setDraft] = useState(value);

  useEffect(() => {
    setDraft(value);
  }, [value]);

  const commit = () => {
    if (draft !== value) {
      onCommit(draft);
    }
  };

  return (
    <input
      type="text"
      autoFocus={autoFocus}
      value={draft}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          commit();
          e.currentTarget.blur();
        } else if (e.key === 'Escape') {
          setDraft(value);
          e.currentTarget.blur();
        }
      }}
      placeholder="Tulis catatan koreksi..."
      aria-label="Catatan perbaikan responden"
      className={`w-full rounded border px-2 py-1.5 text-xs font-medium text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-1 ${
        highlighted
          ? 'border-indigo-300 bg-white focus:border-indigo-600 focus:ring-indigo-500/30'
          : 'border-slate-300 bg-white focus:border-slate-800 focus:ring-slate-500/20'
      }`}
    />
  );
};

const ObservationNotePopoverCell: React.FC<{
  obs: RespondentPriceObservation;
  isFlagged: boolean;
  isPriceEdited: boolean;
  onToggleFlag: () => void;
  onCommitNote: (note: string) => void;
  onResetPrice?: () => void;
}> = ({ obs, isFlagged, isPriceEdited, onToggleFlag, onCommitNote, onResetPrice }) => {
  const [open, setOpen] = useState(false);
  const popRef = useRef<HTMLDivElement>(null);
  const hasNote = Boolean((obs.catatan ?? '').trim());

  useEffect(() => {
    if (!open) return;
    const handleOutside = (e: MouseEvent) => {
      if (popRef.current && !popRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleKey);
    };
  }, [open]);

  return (
    <div ref={popRef} className="relative flex items-center justify-center gap-1">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        title={hasNote ? `Catatan: ${obs.catatan}` : 'Tambah catatan / reset koreksi'}
        aria-label="Catatan responden"
        className={`relative inline-flex h-7 w-7 items-center justify-center rounded border text-xs transition-colors ${
          hasNote || open
            ? 'border-indigo-300 bg-indigo-50 text-indigo-700'
            : 'border-slate-200 bg-white text-slate-500 hover:bg-slate-50 hover:text-slate-800'
        }`}
      >
        <MessageSquare className="h-3.5 w-3.5" />
        {hasNote && (
          <span className="absolute -top-0.5 -right-0.5 h-2 w-2 rounded-full bg-indigo-600" />
        )}
      </button>

      <button
        type="button"
        onClick={onToggleFlag}
        title={isFlagged ? 'Ditandai Perlu Perbaikan (klik untuk batal)' : 'Tandai Perlu Perbaikan'}
        aria-label="Tandai perlu perbaikan"
        className={`inline-flex h-7 w-7 items-center justify-center rounded border text-xs transition-colors ${
          isFlagged
            ? 'border-indigo-500 bg-indigo-600 text-white'
            : 'border-slate-200 bg-white text-slate-500 hover:bg-slate-50 hover:text-slate-800'
        }`}
      >
        <Flag className="h-3 w-3" />
      </button>

      {open && (
        <div className="absolute right-0 top-full mt-1.5 z-40 w-72 rounded-lg border border-slate-200 bg-white p-3 shadow-xl space-y-2.5 text-left">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold text-slate-800 truncate">
              Catatan · {obs.namaResponden}
            </span>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="text-[11px] font-semibold text-slate-500 hover:text-slate-800"
            >
              Tutup
            </button>
          </div>
          <ObservationNoteInput
            value={obs.catatan ?? ''}
            highlighted={isFlagged || isPriceEdited}
            autoFocus
            onCommit={onCommitNote}
          />
          <div className="flex items-center justify-between gap-2 pt-1 border-t border-slate-100">
            <button
              type="button"
              onClick={onToggleFlag}
              className={`inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] font-semibold transition-colors ${
                isFlagged
                  ? 'bg-indigo-600 text-white'
                  : 'border border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              <Flag className="h-3 w-3" />
              <span>{isFlagged ? 'Perlu Perbaikan' : 'Tandai'}</span>
            </button>

            {isPriceEdited && onResetPrice && (
              <button
                type="button"
                onClick={() => {
                  onResetPrice();
                  setOpen(false);
                }}
                className="inline-flex items-center gap-1 rounded border border-indigo-200 bg-indigo-50 px-2 py-1 text-[11px] font-semibold text-indigo-800 hover:bg-indigo-100"
              >
                <RotateCcw className="h-3 w-3" />
                <span>Reset Harga</span>
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

const EditablePriceInput: React.FC<{
  value: number | null;
  edited?: boolean;
  align?: 'center' | 'right';
  ariaLabel: string;
  onCommit: (nextValue: number | null) => void;
}> = ({ value, edited, align = 'center', ariaLabel, onCommit }) => {
  const [focused, setFocused] = useState(false);
  const [draft, setDraft] = useState<string>(value ? String(value) : '');

  useEffect(() => {
    if (!focused) {
      setDraft(value ? String(value) : '');
    }
  }, [value, focused]);

  const commit = () => {
    setFocused(false);
    const cleaned = draft.trim().replace(/\s+/g, '');
    if (!cleaned) {
      if (value !== null) onCommit(null);
      return;
    }
    const normalized = parseFlexibleNumber(cleaned);
    if (normalized === null || !Number.isFinite(normalized) || normalized <= 0) {
      setDraft(value ? String(value) : '');
      return;
    }
    if (value === null || Math.abs(normalized - value) > 0.0001) {
      onCommit(normalized);
    }
  };

  const displayText = focused ? draft : value ? formatNumber(value, 0) : '—';

  return (
    <input
      type="text"
      inputMode="numeric"
      aria-label={ariaLabel}
      value={displayText}
      onFocus={(e) => {
        setFocused(true);
        setDraft(value ? String(value) : '');
        requestAnimationFrame(() => e.target.select());
      }}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          e.currentTarget.blur();
        } else if (e.key === 'Escape') {
          setDraft(value ? String(value) : '');
          setFocused(false);
          e.currentTarget.blur();
        }
      }}
      className={`w-full rounded px-0.5 py-0 font-mono tabular-nums bg-transparent focus:bg-white focus:outline-none focus:ring-1 focus:ring-indigo-500 ${
        align === 'right' ? 'text-right text-[11.5px]' : 'text-center text-[10px]'
      } ${
        edited
          ? 'font-extrabold text-indigo-900'
          : value
          ? 'font-bold text-slate-950'
          : 'font-medium text-slate-400 focus:text-slate-950'
      }`}
    />
  );
};

const FREQUENCY_META: Record<
  RespondentFrequency,
  {
    label: string;
    subtitle: string;
    periodCols: string[];
    sampleUrl: string;
    sampleFileName: string;
  }
> = {
  MINGGUAN: {
    label: 'Mingguan (HK-1.1 / HK-1.2)',
    subtitle: 'Analisis RH harga tingkat responden pencacahan mingguan (M1–M5).',
    periodCols: ['M1', 'M2', 'M3', 'M4', 'M5'],
    sampleUrl: '/assets/aistudio/Tabel_Harga_per_Responden__Mingguan__526e5501.csv',
    sampleFileName: 'Tabel_Harga_per_Responden__Mingguan.csv',
  },
  DWIMINGGUAN: {
    label: 'Dwimingguan (HK-1.2 / HK-2.1)',
    subtitle: 'Analisis RH harga tingkat responden pencacahan dwimingguan (M1 & M3).',
    periodCols: ['M1', 'M3'],
    sampleUrl: '/assets/aistudio/Tabel_Harga_per_Responden__Dwimingguan__13e09b96.csv',
    sampleFileName: 'Tabel_Harga_per_Responden__Dwimingguan.csv',
  },
  BULANAN: {
    label: 'Bulanan (HK-2.1 / HK-2.2 / HK-3)',
    subtitle: 'Analisis RH harga tingkat responden pencacahan bulanan.',
    periodCols: ['Bln'],
    sampleUrl: '/assets/aistudio/Tabel_Harga_per_Responden__Bulanan__a65d147f.csv',
    sampleFileName: 'Tabel_Harga_per_Responden__Bulanan.csv',
  },
};

type MovementFilter = 'ALL' | 'UP' | 'DOWN' | 'FLAT' | 'MISSING' | 'FLAGGED';
type TableViewMode = 'OBSERVATIONS' | 'COMMODITY_SUMMARY';
type DetailMode = 'RINGKAS' | 'LENGKAP';
type RespSortKey =
  | 'KOMODITAS'
  | 'KUALITAS'
  | 'PASAR'
  | 'RESPONDEN'
  | `PREV_${number}`
  | `CURR_${number}`
  | 'AVG_PREV'
  | 'AVG_CURR'
  | 'RH'
  | 'FLAGGED';

export const RespondentRHView: React.FC<RespondentRHViewProps> = ({
  period,
  selectedRegion,
  datasets,
  userRole,
  allowedRegion,
  onSetDataset,
  onUpdateObservationAnnotation,
  onUpdateObservationPrice,
  onResetObservationPrice,
  onApplyCalculatedRhToLK,
  availableRespondentPeriods = [],
  onSelectPeriod,
  onLoadDatasetsForRange,
}) => {
  const isProvinsi = userRole === 'PROVINSI';
  const targetRegion: KabKotaCode = isProvinsi
    ? selectedRegion
    : (allowedRegion as KabKotaCode);
  const targetMeta = getRegionInfo(targetRegion);

  const [frequency, setFrequency] = useState<RespondentFrequency>('MINGGUAN');
  const [tableView, setTableView] = useState<TableViewMode>('OBSERVATIONS');
  const [detailMode, setDetailMode] = useState<DetailMode>('RINGKAS');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [commodityFilter, setCommodityFilter] = useState<string>('ALL');
  const [marketTypeFilter, setMarketTypeFilter] = useState<string>('ALL');
  const [movementFilter, setMovementFilter] = useState<MovementFilter>('ALL');
  const {
    sortKey,
    sortDir,
    toggleSort: rawToggleSort,
    setSort: setRespSort,
  } = useTableSort<RespSortKey>({
    initialKey: 'RH',
    initialDir: 'desc',
    ascByDefaultKeys: ['KOMODITAS', 'KUALITAS', 'PASAR', 'RESPONDEN'],
  });
  const [hidePrevPrice, setHidePrevPrice] = useState<boolean>(false);
  const [pageSize, setPageSize] = useState<number>(50);
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [applySuccessMsg, setApplySuccessMsg] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [isSyncingToLK, setIsSyncingToLK] = useState<boolean>(false);
  const [autoFillEmptyRh100, setAutoFillEmptyRh100] = useState<boolean>(true);
  const [autoSyncPrevMonth, setAutoSyncPrevMonth] = useState<boolean>(true);
  const [isQualityExportOpen, setIsQualityExportOpen] = useState<boolean>(false);

  useEffect(() => {
    setCommodityFilter('ALL');
    setMarketTypeFilter('ALL');
    setMovementFilter('ALL');
    setCurrentPage(1);
    setErrorMsg(null);
    setApplySuccessMsg(null);
  }, [targetRegion]);

  const meta = FREQUENCY_META[frequency];
  const datasetKey = `${targetRegion}_${frequency}`;
  const currentDataset = datasets[datasetKey];

  const handleParseFile = async (fileOrText: File | string, fileName: string) => {
    if (!isProvinsi) return;
    setErrorMsg(null);
    setApplySuccessMsg(null);
    setIsLoading(true);
    try {
      const rawRows = await readSpreadsheetRows(fileOrText, fileName);
      const parsed = parseRespondentObservations(rawRows, frequency, targetRegion);
      const observations = autoFillEmptyRh100
        ? parsed.map((o) => (o.priceRelative === null ? { ...o, priceRelative: 100 } : o))
        : parsed;
      const commoditySummaries = summarizeRespondentRH(observations, frequency);

      const syncRes = await onSetDataset(
        frequency,
        {
          regionCode: targetRegion,
          period,
          frequency,
          fileName,
          loadedAt: new Date().toISOString(),
          observations,
          commoditySummaries,
        },
        { syncPrevMonth: autoSyncPrevMonth }
      );

      const prevRes = syncRes.prevPeriodResult;
      const prevSummary = prevRes
        ? ` Data harga bulan lalu otomatis ${
            prevRes.status === 'CREATED'
              ? 'dimasukkan'
              : prevRes.status === 'UPDATED_AUTO'
              ? 'diperbarui'
              : 'dilengkapi'
          } ke database ${formatPeriodLabel(prevRes.period)} (${prevRes.savedRows} observasi).`
        : '';

      if (syncRes.syncedToSupabase) {
        setApplySuccessMsg(
          `Data harga responden ${frequency} (${syncRes.savedRows} observasi) berhasil disimpan ke Supabase (${formatPeriodLabel(period)}).${prevSummary}`
        );
      } else if (syncRes.error) {
        setErrorMsg(`Tersimpan lokal, gagal sinkron ke Supabase: ${syncRes.error}`);
      } else {
        setApplySuccessMsg(
          `Data harga responden ${frequency} (${syncRes.savedRows} observasi) tersimpan lokal (${formatPeriodLabel(period)}).${prevSummary}`
        );
      }

      setCommodityFilter('ALL');
      setMarketTypeFilter('ALL');
      setMovementFilter('ALL');
      setCurrentPage(1);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal memproses file responden.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleReplaceMissingWith100 = async () => {
    if (!isProvinsi || !currentDataset) return;
    const updatedObs = currentDataset.observations.map((o) =>
      o.priceRelative === null ? { ...o, priceRelative: 100 } : o
    );
    const updatedSummaries = summarizeRespondentRH(updatedObs, frequency);
    await onSetDataset(frequency, {
      ...currentDataset,
      observations: updatedObs,
      commoditySummaries: updatedSummaries,
    });
    if (movementFilter === 'MISSING') setMovementFilter('ALL');
  };

  const handleLoadSample = async () => {
    if (!isProvinsi) return;
    setErrorMsg(null);
    setIsLoading(true);
    try {
      const res = await fetch(meta.sampleUrl);
      if (!res.ok) throw new Error('Template CSV responden tidak ditemukan.');
      const text = await res.text();
      await handleParseFile(text, meta.sampleFileName);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal memuat template responden.');
      setIsLoading(false);
    }
  };

  const handleApplyToLK = async () => {
    if (!isProvinsi || !currentDataset || !onApplyCalculatedRhToLK) return;
    const updates: Record<string, number> = {};
    for (const sum of currentDataset.commoditySummaries) {
      if (sum.calculatedRH !== null && sum.calculatedRH > 0) {
        updates[sum.kodeKomoditas] = sum.calculatedRH;
      }
    }
    const count = Object.keys(updates).length;
    if (count === 0) return;

    setIsSyncingToLK(true);
    setErrorMsg(null);
    setApplySuccessMsg(null);
    try {
      const res = await onApplyCalculatedRhToLK(
        targetRegion,
        updates,
        `Responden_${frequency}_${currentDataset.fileName ?? 'data'}`
      );
      const syncSuffix = res.syncedToSupabase
        ? ' Pembaruan kolom rh_n pada inflasi_lk_data Supabase berhasil.'
        : res.error
        ? ` (Catatan Supabase: ${res.error})`
        : '';
      setApplySuccessMsg(
        `Berhasil menerapkan RH hierarki BPS (${count} komoditas ${frequency}) ke Lembar Kerja ${targetRegion} (${targetMeta.shortName}).${syncSuffix}`
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal menyinkronkan RH ke LK.');
    } finally {
      setIsSyncingToLK(false);
    }
  };

  const stats = useMemo(() => {
    const obs = currentDataset?.observations ?? [];
    let up = 0;
    let down = 0;
    let flat = 0;
    let missing = 0;
    let flagged = 0;
    for (const o of obs) {
      if (o.perluPerbaikan || o.hargaDiperbaiki) flagged++;
      if (o.priceRelative === null) missing++;
      else if (o.priceRelative > 100.001) up++;
      else if (o.priceRelative < 99.999) down++;
      else flat++;
    }
    return { total: obs.length, up, down, flat, missing, flagged };
  }, [currentDataset]);

  const flaggedCountByCommodity = useMemo(() => {
    const map: Record<string, number> = {};
    for (const o of currentDataset?.observations ?? []) {
      if (o.perluPerbaikan || o.hargaDiperbaiki) {
        map[o.kodeKomoditas] = (map[o.kodeKomoditas] ?? 0) + 1;
      }
    }
    return map;
  }, [currentDataset]);

  const marketTypes = useMemo(() => {
    const obs = currentDataset?.observations ?? [];
    return Array.from(new Set(obs.map((o) => o.jenisPasar).filter(Boolean)));
  }, [currentDataset]);

  const filteredObservations = useMemo(() => {
    const obs = currentDataset?.observations ?? [];
    const q = searchQuery.trim().toLowerCase();

    const filtered = obs.filter((o) => {
      if (commodityFilter !== 'ALL' && o.kodeKomoditas !== commodityFilter) return false;
      if (marketTypeFilter !== 'ALL' && o.jenisPasar !== marketTypeFilter) return false;

      if (movementFilter === 'UP' && (o.priceRelative === null || o.priceRelative <= 100.001))
        return false;
      if (movementFilter === 'DOWN' && (o.priceRelative === null || o.priceRelative >= 99.999))
        return false;
      if (
        movementFilter === 'FLAT' &&
        (o.priceRelative === null || Math.abs(o.priceRelative - 100) > 0.001)
      )
        return false;
      if (movementFilter === 'MISSING' && o.priceRelative !== null) return false;
      if (movementFilter === 'FLAGGED' && !o.perluPerbaikan && !o.hargaDiperbaiki) return false;

      if (q) {
        const hay = `${o.kodeKomoditas} ${o.komoditas} ${o.kualitas} ${o.pasar} ${o.namaResponden} ${o.catatan ?? ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const cmpNullableNum = (va: number | null, vb: number | null): number => {
      if (va === null && vb === null) return 0;
      if (va === null) return 1;
      if (vb === null) return -1;
      return sortDir === 'desc' ? vb - va : va - vb;
    };

    return [...filtered].sort((a, b) => {
      if (sortKey === 'KOMODITAS') {
        const cmp = a.kodeKomoditas.localeCompare(b.kodeKomoditas);
        return sortDir === 'asc' ? cmp : -cmp;
      }
      if (sortKey === 'KUALITAS') {
        const cmp = a.kualitas.localeCompare(b.kualitas);
        return sortDir === 'asc' ? cmp : -cmp;
      }
      if (sortKey === 'PASAR') {
        const cmp = `${a.pasar} ${a.jenisPasar}`.localeCompare(`${b.pasar} ${b.jenisPasar}`);
        return sortDir === 'asc' ? cmp : -cmp;
      }
      if (sortKey === 'RESPONDEN') {
        const cmp = a.namaResponden.localeCompare(b.namaResponden);
        return sortDir === 'asc' ? cmp : -cmp;
      }
      if (sortKey === 'FLAGGED') {
        const fa = a.perluPerbaikan || a.hargaDiperbaiki ? 1 : 0;
        const fb = b.perluPerbaikan || b.hargaDiperbaiki ? 1 : 0;
        if (fa !== fb) return sortDir === 'desc' ? fb - fa : fa - fb;
        const ca = (a.catatan ?? '').trim() ? 1 : 0;
        const cb = (b.catatan ?? '').trim() ? 1 : 0;
        if (ca !== cb) return sortDir === 'desc' ? cb - ca : ca - cb;
        return cmpNullableNum(a.priceRelative, b.priceRelative);
      }
      if (sortKey.startsWith('PREV_')) {
        const idx = Number(sortKey.slice(5));
        return cmpNullableNum(a.prevPrices[idx] ?? null, b.prevPrices[idx] ?? null);
      }
      if (sortKey.startsWith('CURR_')) {
        const idx = Number(sortKey.slice(5));
        return cmpNullableNum(a.currPrices[idx] ?? null, b.currPrices[idx] ?? null);
      }
      if (sortKey === 'AVG_PREV') {
        return cmpNullableNum(a.prevAvgPrice, b.prevAvgPrice);
      }
      if (sortKey === 'AVG_CURR') {
        return cmpNullableNum(a.currAvgPrice, b.currAvgPrice);
      }
      return cmpNullableNum(a.priceRelative, b.priceRelative);
    });
  }, [
    currentDataset,
    commodityFilter,
    marketTypeFilter,
    movementFilter,
    searchQuery,
    sortKey,
    sortDir,
  ]);

  const filteredSummaries = useMemo(() => {
    const list = currentDataset?.commoditySummaries ?? [];
    const q = searchQuery.trim().toLowerCase();
    return list
      .filter((s) => {
        if (commodityFilter !== 'ALL' && s.kodeKomoditas !== commodityFilter) return false;
        if (movementFilter === 'UP' && (s.calculatedRH === null || s.calculatedRH <= 100.001))
          return false;
        if (movementFilter === 'DOWN' && (s.calculatedRH === null || s.calculatedRH >= 99.999))
          return false;
        if (
          movementFilter === 'FLAT' &&
          (s.calculatedRH === null || Math.abs(s.calculatedRH - 100) > 0.001)
        )
          return false;
        if (movementFilter === 'MISSING' && s.calculatedRH !== null) return false;
        if (movementFilter === 'FLAGGED' && !(flaggedCountByCommodity[s.kodeKomoditas] > 0))
          return false;
        if (q) {
          const hay = `${s.kodeKomoditas} ${s.komoditas}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => {
        if (sortKey === 'KOMODITAS') {
          const cmp = a.kodeKomoditas.localeCompare(b.kodeKomoditas);
          return sortDir === 'asc' ? cmp : -cmp;
        }
        if (sortKey === 'FLAGGED') {
          const fa = flaggedCountByCommodity[a.kodeKomoditas] ?? 0;
          const fb = flaggedCountByCommodity[b.kodeKomoditas] ?? 0;
          if (fa !== fb) return sortDir === 'desc' ? fb - fa : fa - fb;
        }
        const va = a.calculatedRH ?? -1;
        const vb = b.calculatedRH ?? -1;
        if (va === vb) return a.kodeKomoditas.localeCompare(b.kodeKomoditas);
        return sortDir === 'desc' ? vb - va : va - vb;
      });
  }, [
    currentDataset,
    commodityFilter,
    movementFilter,
    searchQuery,
    sortKey,
    sortDir,
    flaggedCountByCommodity,
  ]);

  const totalPages = Math.max(1, Math.ceil(filteredObservations.length / pageSize));
  const safePage = Math.min(currentPage, totalPages);
  const pagedRows: RespondentPriceObservation[] = filteredObservations.slice(
    (safePage - 1) * pageSize,
    safePage * pageSize
  );

  const toggleSort = (key: RespSortKey) => {
    rawToggleSort(key);
    setCurrentPage(1);
  };

  const renderSortIcon = (key: RespSortKey) => {
    if (sortKey !== key) {
      return <ArrowUpDown className="h-3 w-3 opacity-45 shrink-0" />;
    }
    return sortDir === 'asc' ? (
      <ArrowUp className="h-3 w-3 text-slate-950 shrink-0" />
    ) : (
      <ArrowDown className="h-3 w-3 text-slate-950 shrink-0" />
    );
  };

  const rhColor = (rh: number | null) => {
    if (rh === null) return 'text-amber-700 font-bold';
    if (rh > 100.001) return 'text-rose-700 font-bold';
    if (rh < 99.999) return 'text-emerald-700 font-bold';
    return 'text-slate-900 font-semibold';
  };

  const topSecondaryActions: ToolbarActionItem[] = [];
  if (onLoadDatasetsForRange) {
    topSecondaryActions.push({
      id: 'export-quality-avg',
      label: 'Export Rata² Harga per Kualitas (.xlsx)',
      description: 'Hitung rata-rata geometrik/mean lintas bulan & multi-komoditas',
      icon: <CalendarRange className="h-3.5 w-3.5 text-emerald-700" />,
      onClick: () => setIsQualityExportOpen(true),
    });
  }
  if (currentDataset) {
    topSecondaryActions.push({
      id: 'export-responden',
      label: 'Export Responden (.xlsx)',
      description: `Unduh ${filteredObservations.length} observasi ${frequency}`,
      icon: <Download className="h-3.5 w-3.5 text-slate-700" />,
      onClick: () =>
        exportRespondentAnalysisWorkbook(
          filteredObservations,
          period,
          frequency,
          currentDataset.regionCode
        ),
    });
  }
  if (isProvinsi) {
    topSecondaryActions.push({
      id: 'download-template',
      label: `Download Template (${frequency})`,
      icon: <Download className="h-3.5 w-3.5 text-slate-600" />,
      onClick: () => exportRespondentTemplateWorkbook(frequency),
      dividerBefore: topSecondaryActions.length > 0,
    });
    if (targetRegion === '6107') {
      topSecondaryActions.push({
        id: 'load-sample',
        label: `Muat Contoh ${frequency} (6107)`,
        icon: <FileSpreadsheet className="h-3.5 w-3.5 text-sky-700" />,
        onClick: () => void handleLoadSample(),
        disabled: isLoading,
      });
    }
    if (currentDataset && stats.missing > 0) {
      topSecondaryActions.push({
        id: 'replace-missing-100',
        label: `Replace RH Kosong → 100 (${stats.missing})`,
        description: 'Isi seluruh baris dengan RH kosong menjadi 100',
        icon: <RotateCcw className="h-3.5 w-3.5 text-amber-600" />,
        onClick: () => void handleReplaceMissingWith100(),
        dividerBefore: true,
      });
    }
  }

  return (
    <div className="space-y-3">
      {/* Header Toolbar & Frequency Switch */}
      <section className="rounded-lg border border-slate-200 bg-white">
        <CompactToolbar
          title="Evaluasi RH Responden"
          subtitle={`${targetRegion} ${targetMeta.shortName} · ${formatPeriodLabel(period)}`}
          tooltip={
            isProvinsi
              ? `Evaluasi Relatif Harga (RH) per responden menggunakan Geometric Mean (Geomean) & agregasi hierarki berbobot BPS untuk ${targetRegion}. Setiap unggahan tersimpan khusus pada periode aktif.`
              : `Tampilan harga tingkat responden (Geomean) & RH hasil unggahan Admin Provinsi untuk ${targetRegion} ${targetMeta.name}.`
          }
          filters={
            <div className="inline-flex rounded-md border border-slate-200 bg-slate-100 p-0.5">
              {(['MINGGUAN', 'DWIMINGGUAN', 'BULANAN'] as RespondentFrequency[]).map((freq) => {
                const isActive = frequency === freq;
                const loaded = datasets[`${targetRegion}_${freq}`];
                const shortLabel =
                  freq === 'MINGGUAN'
                    ? 'Mingguan'
                    : freq === 'DWIMINGGUAN'
                    ? 'Dwimingguan'
                    : 'Bulanan';
                return (
                  <button
                    key={freq}
                    type="button"
                    onClick={() => {
                      setFrequency(freq);
                      setCommodityFilter('ALL');
                      setMarketTypeFilter('ALL');
                      setMovementFilter('ALL');
                      setRespSort('RH', 'desc');
                      setCurrentPage(1);
                      setErrorMsg(null);
                      setApplySuccessMsg(null);
                    }}
                    className={`rounded px-2.5 py-1 text-xs font-semibold transition-colors whitespace-nowrap ${
                      isActive
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {shortLabel}
                    {loaded ? (
                      <span className="ml-1 font-mono text-[10px] text-emerald-700">
                        ({loaded.observations.length})
                      </span>
                    ) : null}
                  </button>
                );
              })}
            </div>
          }
          rightSlot={
            isProvinsi ? (
              <label className="h-8 inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-2.5 text-xs font-semibold text-slate-800 hover:bg-slate-50 cursor-pointer whitespace-nowrap">
                {isLoading ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-sky-700" />
                ) : (
                  <Upload className="h-3.5 w-3.5 text-slate-600" />
                )}
                <span>Upload ({targetRegion})</span>
                <input
                  type="file"
                  accept=".csv,.xlsx,.xls"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) void handleParseFile(file, file.name);
                    e.target.value = '';
                  }}
                />
              </label>
            ) : undefined
          }
          primaryAction={
            isProvinsi && currentDataset && onApplyCalculatedRhToLK
              ? {
                  label: isSyncingToLK ? 'Menyinkronkan...' : `Terapkan ke LK ${targetRegion}`,
                  icon: isSyncingToLK ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <CheckCircle2 className="h-3.5 w-3.5" />
                  ),
                  onClick: () => void handleApplyToLK(),
                  disabled: isSyncingToLK,
                  tone: 'primary',
                }
              : undefined
          }
          secondaryActions={topSecondaryActions}
        />

        {/* Compact Options & Available DB Periods Strip */}
        {(isProvinsi || availableRespondentPeriods.length > 0) && (
          <div className="px-4 py-2 bg-slate-50/70 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2 text-[11px]">
            {isProvinsi && (
              <div className="flex flex-wrap items-center gap-4 text-slate-700">
                <label className="inline-flex items-center gap-1.5 font-medium cursor-pointer">
                  <input
                    type="checkbox"
                    checked={autoSyncPrevMonth}
                    onChange={(e) => setAutoSyncPrevMonth(e.target.checked)}
                    className="rounded border-slate-300"
                  />
                  <span>Auto-simpan harga N-1 ke periode sebelumnya</span>
                </label>
                <label className="inline-flex items-center gap-1.5 font-medium cursor-pointer">
                  <input
                    type="checkbox"
                    checked={autoFillEmptyRh100}
                    onChange={(e) => setAutoFillEmptyRh100(e.target.checked)}
                    className="rounded border-slate-300"
                  />
                  <span>Auto RH kosong = 100</span>
                </label>
              </div>
            )}

            {availableRespondentPeriods.length > 0 && (
              <div className="flex flex-wrap items-center gap-1">
                <span className="font-semibold text-slate-500 mr-1">
                  DB ({availableRespondentPeriods.length} bln):
                </span>
                {availableRespondentPeriods.slice(0, 12).map((p) => {
                  const isCurrent = p.year === period.year && p.month === period.month;
                  return (
                    <button
                      key={`rh-period-${p.year}-${p.month}`}
                      type="button"
                      onClick={() => onSelectPeriod?.(p)}
                      disabled={!onSelectPeriod}
                      className={`rounded px-1.5 py-0.5 font-mono text-[10.5px] font-semibold transition-colors ${
                        isCurrent
                          ? 'bg-slate-900 text-white'
                          : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
                      }`}
                    >
                      {formatShortMonthYear(p)}
                    </button>
                  );
                })}
                {availableRespondentPeriods.length > 12 && (
                  <span className="text-slate-500">
                    +{availableRespondentPeriods.length - 12}
                  </span>
                )}
              </div>
            )}
          </div>
        )}

        {errorMsg && (
          <div className="mx-4 my-2 rounded-md border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
            {errorMsg}
          </div>
        )}

        {applySuccessMsg && (
          <div className="mx-4 my-2 rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-900 flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 text-emerald-700 shrink-0" />
            <span>{applySuccessMsg}</span>
          </div>
        )}
      </section>

      {!currentDataset ? (
        <section className="rounded-lg border border-dashed border-slate-300 bg-white p-10 text-center">
          <Layers className="h-7 w-7 text-slate-400 mx-auto mb-2" />
          <h3 className="text-sm font-bold text-slate-800">
            Belum Ada Data Responden {frequency} ({targetRegion} {targetMeta.shortName})
          </h3>
          <p className="mt-1 text-xs text-slate-500 max-w-md mx-auto">
            {isProvinsi
              ? `Unggah file Tabel Harga per Responden (.csv/.xlsx) melalui tombol Upload di atas.`
              : `Data harga per responden ${frequency} belum diunggah oleh Admin Provinsi.`}
          </p>
        </section>
      ) : (
        <>
          {/* Compact KPI Strip */}
          <section className="grid grid-cols-3 lg:grid-cols-6 gap-2.5">
            <div className="rounded-lg border border-slate-200 bg-white px-3 py-2.5">
              <span className="text-[11px] font-semibold text-slate-500 block">Total Observasi</span>
              <span className="mt-0.5 text-lg font-mono font-extrabold text-slate-900 block tabular-nums">
                {stats.total}
              </span>
            </div>
            <button
              type="button"
              onClick={() => setMovementFilter(movementFilter === 'UP' ? 'ALL' : 'UP')}
              className={`text-left rounded-lg border px-3 py-2.5 transition-colors ${
                movementFilter === 'UP'
                  ? 'border-slate-900 bg-slate-50'
                  : 'border-slate-200 bg-white hover:border-slate-300'
              }`}
            >
              <span className="text-[11px] font-semibold text-slate-600 inline-flex items-center gap-1">
                <span className="text-rose-600">●</span> Naik (&gt;100)
              </span>
              <span className="mt-0.5 text-lg font-mono font-extrabold text-rose-700 block tabular-nums">
                {stats.up}
              </span>
            </button>
            <button
              type="button"
              onClick={() => setMovementFilter(movementFilter === 'DOWN' ? 'ALL' : 'DOWN')}
              className={`text-left rounded-lg border px-3 py-2.5 transition-colors ${
                movementFilter === 'DOWN'
                  ? 'border-slate-900 bg-slate-50'
                  : 'border-slate-200 bg-white hover:border-slate-300'
              }`}
            >
              <span className="text-[11px] font-semibold text-slate-600 inline-flex items-center gap-1">
                <span className="text-emerald-600">●</span> Turun (&lt;100)
              </span>
              <span className="mt-0.5 text-lg font-mono font-extrabold text-emerald-700 block tabular-nums">
                {stats.down}
              </span>
            </button>
            <button
              type="button"
              onClick={() => setMovementFilter(movementFilter === 'FLAT' ? 'ALL' : 'FLAT')}
              className={`text-left rounded-lg border px-3 py-2.5 transition-colors ${
                movementFilter === 'FLAT'
                  ? 'border-slate-900 bg-slate-50'
                  : 'border-slate-200 bg-white hover:border-slate-300'
              }`}
            >
              <span className="text-[11px] font-semibold text-slate-600 inline-flex items-center gap-1">
                <span className="text-slate-400">●</span> Tetap (100)
              </span>
              <span className="mt-0.5 text-lg font-mono font-extrabold text-slate-900 block tabular-nums">
                {stats.flat}
              </span>
            </button>
            <button
              type="button"
              onClick={() => setMovementFilter(movementFilter === 'MISSING' ? 'ALL' : 'MISSING')}
              className={`text-left rounded-lg border px-3 py-2.5 transition-colors ${
                movementFilter === 'MISSING'
                  ? 'border-slate-900 bg-slate-50'
                  : 'border-slate-200 bg-white hover:border-slate-300'
              }`}
            >
              <span className="text-[11px] font-semibold text-slate-600 inline-flex items-center gap-1">
                <span className="text-amber-500">●</span> Kosong
              </span>
              <span className="mt-0.5 text-lg font-mono font-extrabold text-amber-700 block tabular-nums">
                {stats.missing}
              </span>
            </button>
            <button
              type="button"
              onClick={() => setMovementFilter(movementFilter === 'FLAGGED' ? 'ALL' : 'FLAGGED')}
              className={`text-left rounded-lg border px-3 py-2.5 transition-colors ${
                movementFilter === 'FLAGGED'
                  ? 'border-slate-900 bg-slate-50'
                  : 'border-slate-200 bg-white hover:border-slate-300'
              }`}
            >
              <span className="text-[11px] font-semibold text-slate-600 inline-flex items-center gap-1">
                <span className="text-indigo-600">●</span> Perbaikan
              </span>
              <span className="mt-0.5 text-lg font-mono font-extrabold text-indigo-700 block tabular-nums">
                {stats.flagged}
              </span>
            </button>
          </section>

          {/* Main Analytical Table Card */}
          <section className="rounded-lg border border-slate-200 bg-white overflow-hidden">
            {/* Single-Row Table Filter Toolbar */}
            <CompactToolbar
              filters={
                <>
                  <div className="inline-flex rounded-md border border-slate-200 bg-slate-100 p-0.5">
                    <button
                      type="button"
                      onClick={() => setTableView('OBSERVATIONS')}
                      className={`rounded px-2.5 py-1 text-xs font-semibold transition-colors whitespace-nowrap ${
                        tableView === 'OBSERVATIONS'
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      Responden ({filteredObservations.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setTableView('COMMODITY_SUMMARY')}
                      className={`rounded px-2.5 py-1 text-xs font-semibold transition-colors whitespace-nowrap ${
                        tableView === 'COMMODITY_SUMMARY'
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      Ringkasan ({filteredSummaries.length})
                    </button>
                  </div>

                  <select
                    id="resp-comm"
                    aria-label="Filter Komoditas"
                    value={commodityFilter}
                    onChange={(e) => {
                      setCommodityFilter(e.target.value);
                      setCurrentPage(1);
                    }}
                    className="h-8 rounded-md border border-slate-300 bg-white px-2 text-xs font-semibold text-slate-900 focus:border-slate-900 focus:outline-none max-w-[180px]"
                  >
                    <option value="ALL">
                      Semua Komoditas ({currentDataset.commoditySummaries.length})
                    </option>
                    {currentDataset.commoditySummaries.map((c) => (
                      <option key={c.kodeKomoditas} value={c.kodeKomoditas}>
                        {c.kodeKomoditas} — {c.komoditas} ({c.observationCount})
                      </option>
                    ))}
                  </select>

                  {tableView === 'OBSERVATIONS' && (
                    <select
                      id="resp-mkt"
                      aria-label="Filter Jenis Pasar"
                      value={marketTypeFilter}
                      onChange={(e) => {
                        setMarketTypeFilter(e.target.value);
                        setCurrentPage(1);
                      }}
                      className="h-8 rounded-md border border-slate-300 bg-white px-2 text-xs font-semibold text-slate-900 focus:border-slate-900 focus:outline-none max-w-[140px]"
                    >
                      <option value="ALL">Semua Pasar</option>
                      {marketTypes.map((m) => (
                        <option key={m} value={m}>
                          {m}
                        </option>
                      ))}
                    </select>
                  )}

                  <select
                    id="resp-mov"
                    aria-label="Filter Status RH"
                    value={movementFilter}
                    onChange={(e) => {
                      setMovementFilter(e.target.value as MovementFilter);
                      setCurrentPage(1);
                    }}
                    className="h-8 rounded-md border border-slate-300 bg-white px-2 text-xs font-semibold text-slate-900 focus:border-slate-900 focus:outline-none"
                  >
                    <option value="ALL">Semua RH</option>
                    <option value="UP">Naik (&gt;100)</option>
                    <option value="DOWN">Turun (&lt;100)</option>
                    <option value="FLAT">Tetap (100)</option>
                    <option value="MISSING">Kosong</option>
                    <option value="FLAGGED">Perbaikan ({stats.flagged})</option>
                  </select>
                </>
              }
              search={{
                value: searchQuery,
                onChange: (val) => {
                  setSearchQuery(val);
                  setCurrentPage(1);
                },
                placeholder: 'Cari toko, pasar, komoditas...',
                widthClassName: 'w-44 sm:w-48',
              }}
              rightSlot={
                tableView === 'OBSERVATIONS' ? (
                  <div className="flex items-center gap-1.5">
                    {detailMode === 'LENGKAP' && (
                      <button
                        type="button"
                        onClick={() => setHidePrevPrice((v) => !v)}
                        title={hidePrevPrice ? 'Tampilkan kolom Harga N-1' : 'Sembunyikan Harga N-1'}
                        className={`h-8 inline-flex items-center gap-1 rounded-md border px-2 text-xs font-semibold transition-colors whitespace-nowrap ${
                          hidePrevPrice
                            ? 'border-sky-500 bg-sky-50 text-sky-900'
                            : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        {hidePrevPrice ? (
                          <Eye className="h-3.5 w-3.5" />
                        ) : (
                          <EyeOff className="h-3.5 w-3.5" />
                        )}
                        <span className="hidden xl:inline">N-1</span>
                      </button>
                    )}

                    <div className="inline-flex rounded-md border border-slate-200 bg-slate-100 p-0.5">
                      <button
                        type="button"
                        onClick={() => setDetailMode('RINGKAS')}
                        className={`rounded px-2.5 py-1 text-xs font-semibold transition-colors whitespace-nowrap ${
                          detailMode === 'RINGKAS'
                            ? 'bg-white text-slate-900 shadow-xs'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        Ringkas
                      </button>
                      <button
                        type="button"
                        onClick={() => setDetailMode('LENGKAP')}
                        className={`rounded px-2.5 py-1 text-xs font-semibold transition-colors whitespace-nowrap ${
                          detailMode === 'LENGKAP'
                            ? 'bg-white text-slate-900 shadow-xs'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        Lengkap ({frequency === 'BULANAN' ? 'Bln' : 'M1–M5'})
                      </button>
                    </div>
                  </div>
                ) : undefined
              }
            />

            {tableView === 'COMMODITY_SUMMARY' ? (
              <div className="overflow-y-auto overflow-x-hidden max-h-[68vh]">
                <table className="w-full table-fixed text-left border-collapse text-[11px]">
                  <colgroup>
                    <col className="w-[46%]" />
                    <col className="w-[11%]" />
                    <col className="w-[15%]" />
                    <col className="w-[16%]" />
                    <col className="w-[12%]" />
                  </colgroup>
                  <thead className="sticky top-0 z-20 bg-slate-100 border-b border-slate-300 text-[11px] font-bold text-slate-900 select-none">
                    <tr>
                      <th
                        onClick={() => toggleSort('KOMODITAS')}
                        className="py-2 px-2.5 border-r border-slate-200 cursor-pointer hover:bg-slate-200/70"
                      >
                        <span className="inline-flex items-center gap-1">
                          Kode &amp; Komoditas {renderSortIcon('KOMODITAS')}
                        </span>
                      </th>
                      <th className="py-2 px-2 text-center border-r border-slate-200">
                        Kualitas
                      </th>
                      <th className="py-2 px-2 text-center border-r border-slate-200">
                        Responden Aktif
                      </th>
                      <th
                        onClick={() => toggleSort('RH')}
                        className="py-2 px-2.5 text-right border-r border-slate-200 cursor-pointer hover:bg-slate-200/70"
                      >
                        <span className="inline-flex items-center justify-end gap-1">
                          RH Komoditas {renderSortIcon('RH')}
                        </span>
                      </th>
                      <th className="py-2 px-2.5 text-right">Perubahan (%)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredSummaries.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="py-10 text-center text-slate-600 font-medium">
                          Tidak ada ringkasan komoditas yang cocok dengan filter.
                        </td>
                      </tr>
                    ) : (
                      filteredSummaries.map((sum) => {
                        const pct = sum.calculatedRH !== null ? sum.calculatedRH - 100 : null;
                        const flagCount = flaggedCountByCommodity[sum.kodeKomoditas] ?? 0;
                        return (
                          <tr
                            key={sum.kodeKomoditas}
                            onClick={() => {
                              setCommodityFilter(sum.kodeKomoditas);
                              setTableView('OBSERVATIONS');
                              setCurrentPage(1);
                            }}
                            className={`cursor-pointer transition-colors ${
                              flagCount > 0
                                ? 'bg-indigo-50/40 hover:bg-indigo-50/80'
                                : 'hover:bg-slate-50'
                            }`}
                          >
                            <td
                              className="py-2 px-2.5 border-r border-slate-100 truncate"
                              title={`${sum.kodeKomoditas} — ${sum.komoditas}`}
                            >
                              {flagCount > 0 && (
                                <span className="text-indigo-600 mr-1.5" title={`${flagCount} perbaikan`}>
                                  ●
                                </span>
                              )}
                              <span className="font-mono text-[11px] font-bold text-slate-600 mr-2">
                                {sum.kodeKomoditas}
                              </span>
                              <span className="font-bold text-slate-900">{sum.komoditas}</span>
                              {flagCount > 0 && (
                                <span className="ml-2 text-[10px] font-semibold text-indigo-700">
                                  ({flagCount} perbaikan)
                                </span>
                              )}
                            </td>
                            <td className="py-2 px-2 text-center font-mono font-semibold border-r border-slate-100 text-slate-800">
                              {sum.qualityCount}
                            </td>
                            <td className="py-2 px-2 text-center font-mono font-semibold border-r border-slate-100 text-slate-800">
                              {sum.activeObservationCount} / {sum.observationCount}
                            </td>
                            <td
                              className={`py-2 px-2.5 text-right font-mono tabular-nums border-r border-slate-100 ${rhColor(
                                sum.calculatedRH
                              )}`}
                            >
                              {sum.calculatedRH !== null
                                ? formatNumber(sum.calculatedRH, 6)
                                : 'Kosong'}
                            </td>
                            <td
                              className={`py-2 px-2.5 text-right font-mono tabular-nums ${rhColor(
                                sum.calculatedRH
                              )}`}
                            >
                              {pct !== null ? formatSignedPct(pct, 3) : '—'}
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            ) : (
              <>
                <div className="overflow-y-auto overflow-x-hidden max-h-[68vh]">
                  <table className="w-full table-fixed text-left border-collapse text-[11px]">
                    <colgroup>
                      {detailMode === 'RINGKAS' ? (
                        <>
                          <col className="w-[34%]" />
                          <col className="w-[26%]" />
                          <col className="w-[11%]" />
                          <col className="w-[11%]" />
                          <col className="w-[9%]" />
                          <col className="w-[9%]" />
                        </>
                      ) : hidePrevPrice ? (
                        frequency === 'MINGGUAN' ? (
                          <>
                            <col className="w-[21%]" />
                            <col className="w-[16%]" />
                            <col className="w-[31%]" />
                            <col className="w-[8.5%]" />
                            <col className="w-[8.5%]" />
                            <col className="w-[7.5%]" />
                            <col className="w-[7.5%]" />
                          </>
                        ) : frequency === 'DWIMINGGUAN' ? (
                          <>
                            <col className="w-[25%]" />
                            <col className="w-[19%]" />
                            <col className="w-[24%]" />
                            <col className="w-[8.5%]" />
                            <col className="w-[8.5%]" />
                            <col className="w-[7.5%]" />
                            <col className="w-[7.5%]" />
                          </>
                        ) : (
                          <>
                            <col className="w-[27%]" />
                            <col className="w-[22%]" />
                            <col className="w-[14%]" />
                            <col className="w-[10%]" />
                            <col className="w-[10%]" />
                            <col className="w-[9%]" />
                            <col className="w-[8%]" />
                          </>
                        )
                      ) : frequency === 'MINGGUAN' ? (
                        <>
                          <col className="w-[16%]" />
                          <col className="w-[13%]" />
                          <col className="w-[23%]" />
                          <col className="w-[23%]" />
                          <col className="w-[6.5%]" />
                          <col className="w-[6.5%]" />
                          <col className="w-[6%]" />
                          <col className="w-[6%]" />
                        </>
                      ) : frequency === 'DWIMINGGUAN' ? (
                        <>
                          <col className="w-[20%]" />
                          <col className="w-[16%]" />
                          <col className="w-[17%]" />
                          <col className="w-[17%]" />
                          <col className="w-[8%]" />
                          <col className="w-[8%]" />
                          <col className="w-[7%]" />
                          <col className="w-[7%]" />
                        </>
                      ) : (
                        <>
                          <col className="w-[23%]" />
                          <col className="w-[19%]" />
                          <col className="w-[12%]" />
                          <col className="w-[12%]" />
                          <col className="w-[9%]" />
                          <col className="w-[9%]" />
                          <col className="w-[8%]" />
                          <col className="w-[8%]" />
                        </>
                      )}
                    </colgroup>
                    <thead className="sticky top-0 z-20 bg-slate-100 border-b border-slate-300 text-[11px] font-bold text-slate-900 select-none">
                      <tr className="leading-tight">
                        <th className="py-2 px-2 border-r border-slate-200 align-middle">
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                            <button
                              type="button"
                              onClick={() => toggleSort('KOMODITAS')}
                              className="inline-flex items-center gap-0.5 text-slate-950 hover:text-black"
                            >
                              <span>Komoditas</span>
                              {renderSortIcon('KOMODITAS')}
                            </button>
                            <button
                              type="button"
                              onClick={() => toggleSort('KUALITAS')}
                              className="inline-flex items-center gap-0.5 text-[10.5px] font-bold text-slate-700 hover:text-slate-950"
                            >
                              <span>/ Kualitas</span>
                              {renderSortIcon('KUALITAS')}
                            </button>
                          </div>
                        </th>
                        <th className="py-2 px-2 border-r border-slate-200 align-middle">
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                            <button
                              type="button"
                              onClick={() => toggleSort('RESPONDEN')}
                              className="inline-flex items-center gap-0.5 text-slate-950 hover:text-black"
                            >
                              <span>Responden</span>
                              {renderSortIcon('RESPONDEN')}
                            </button>
                            <button
                              type="button"
                              onClick={() => toggleSort('PASAR')}
                              className="inline-flex items-center gap-0.5 text-[10.5px] font-bold text-slate-700 hover:text-slate-950"
                            >
                              <span>/ Pasar</span>
                              {renderSortIcon('PASAR')}
                            </button>
                          </div>
                        </th>
                        {detailMode === 'LENGKAP' && !hidePrevPrice && (
                          <th className="py-1.5 px-2 border-r border-slate-200 border-b-2 border-b-sky-500 bg-slate-100 text-slate-900 align-middle">
                            <div className="flex flex-wrap items-center justify-between gap-1">
                              <div className="inline-flex items-center gap-1">
                                <span>Harga N-1</span>
                                <button
                                  type="button"
                                  onClick={() => setHidePrevPrice(true)}
                                  title="Sembunyikan kolom Harga N-1"
                                  aria-label="Sembunyikan kolom Harga N-1"
                                  className="rounded p-0.5 text-slate-500 hover:bg-slate-200 hover:text-slate-900"
                                >
                                  <EyeOff className="h-3 w-3" />
                                </button>
                              </div>
                              <div className="inline-flex flex-wrap items-center gap-1">
                                {meta.periodCols.map((col, idx) => {
                                  const k: RespSortKey = `PREV_${idx}`;
                                  const isActive = sortKey === k;
                                  return (
                                    <button
                                      key={`prev-sort-${col}`}
                                      type="button"
                                      onClick={() => toggleSort(k)}
                                      title={`Urutkan berdasarkan Harga N-1 ${col}`}
                                      className={`inline-flex items-center gap-0.5 rounded px-1 py-0.5 text-[9.5px] font-mono font-bold transition-colors ${
                                        isActive
                                          ? 'bg-slate-900 text-white'
                                          : 'bg-white text-slate-800 hover:bg-slate-200'
                                      }`}
                                    >
                                      <span>{col}</span>
                                      {isActive && renderSortIcon(k)}
                                    </button>
                                  );
                                })}
                              </div>
                            </div>
                          </th>
                        )}
                        {detailMode === 'LENGKAP' && (
                          <th className="py-1.5 px-2 border-r border-slate-200 border-b-2 border-b-amber-500 bg-slate-100 text-slate-900 align-middle">
                            <div className="flex flex-wrap items-center justify-between gap-1">
                              <span>Harga N</span>
                              <div className="inline-flex flex-wrap items-center gap-1">
                                {meta.periodCols.map((col, idx) => {
                                  const k: RespSortKey = `CURR_${idx}`;
                                  const isActive = sortKey === k;
                                  return (
                                    <button
                                      key={`curr-sort-${col}`}
                                      type="button"
                                      onClick={() => toggleSort(k)}
                                      title={`Urutkan berdasarkan Harga N ${col}`}
                                      className={`inline-flex items-center gap-0.5 rounded px-1 py-0.5 text-[9.5px] font-mono font-bold transition-colors ${
                                        isActive
                                          ? 'bg-slate-900 text-white'
                                          : 'bg-white text-slate-800 hover:bg-slate-200'
                                      }`}
                                    >
                                      <span>{col}</span>
                                      {isActive && renderSortIcon(k)}
                                    </button>
                                  );
                                })}
                              </div>
                            </div>
                          </th>
                        )}
                        <th
                          onClick={() => toggleSort('AVG_PREV')}
                          title="Rata-rata geometrik (Geomean) harga N-1"
                          className="py-2 px-1.5 text-right border-r border-slate-200 cursor-pointer hover:bg-slate-200/70 align-middle"
                        >
                          <span className="inline-flex items-center justify-end gap-0.5">
                            <span>
                              Rata² N-1
                              <span className="block text-[9px] font-semibold text-slate-500">
                                (Geomean)
                              </span>
                            </span>
                            {renderSortIcon('AVG_PREV')}
                          </span>
                        </th>
                        <th
                          onClick={() => toggleSort('AVG_CURR')}
                          title="Rata-rata geometrik (Geomean) harga N"
                          className="py-2 px-1.5 text-right border-r border-slate-200 cursor-pointer hover:bg-slate-200/70 align-middle"
                        >
                          <span className="inline-flex items-center justify-end gap-0.5">
                            <span>
                              Rata² N
                              <span className="block text-[9px] font-semibold text-slate-500">
                                (Geomean)
                              </span>
                            </span>
                            {renderSortIcon('AVG_CURR')}
                          </span>
                        </th>
                        <th
                          onClick={() => toggleSort('RH')}
                          className="py-2 px-1.5 text-right border-r border-slate-200 cursor-pointer hover:bg-slate-200/70 align-middle"
                        >
                          <span className="inline-flex items-center justify-end gap-0.5">
                            RH {renderSortIcon('RH')}
                          </span>
                        </th>
                        <th
                          onClick={() => toggleSort('FLAGGED')}
                          className="py-2 px-1.5 text-center cursor-pointer hover:bg-slate-200/70 align-middle"
                        >
                          <span className="inline-flex items-center justify-center gap-1">
                            Catatan {renderSortIcon('FLAGGED')}
                          </span>
                        </th>
                      </tr>
                    </thead>

                    <tbody className="divide-y divide-slate-100">
                      {pagedRows.length === 0 ? (
                        <tr>
                          <td
                            colSpan={detailMode === 'RINGKAS' ? 6 : hidePrevPrice ? 7 : 8}
                            className="py-10 text-center text-slate-600 font-medium"
                          >
                            Tidak ada observasi responden yang cocok dengan filter.
                          </td>
                        </tr>
                      ) : (
                        pagedRows.map((obs) => {
                          const isFlagged = Boolean(obs.perluPerbaikan);
                          const isPriceEdited = Boolean(obs.hargaDiperbaiki);
                          const isHighlighted = isFlagged || isPriceEdited;
                          return (
                            <tr
                              key={obs.id}
                              className={
                                isHighlighted
                                  ? 'bg-indigo-50/45 hover:bg-indigo-50/75 transition-colors align-top'
                                  : 'hover:bg-slate-50/90 transition-colors align-top'
                              }
                            >
                              <td className="py-2 px-2 border-r border-slate-100">
                                <div
                                  className="font-bold text-slate-950 truncate"
                                  title={`${obs.kodeKomoditas} — ${obs.komoditas}`}
                                >
                                  {isHighlighted && (
                                    <span
                                      className="text-indigo-600 mr-1"
                                      title={isPriceEdited ? 'Harga Diperbaiki' : 'Perlu Perbaikan'}
                                    >
                                      ●
                                    </span>
                                  )}
                                  <span className="font-mono text-[10.5px] font-bold text-slate-600 mr-1">
                                    {obs.kodeKomoditas}
                                  </span>
                                  {obs.komoditas}
                                </div>
                                <div
                                  className="text-[11px] font-medium text-slate-800 truncate mt-0.5"
                                  title={obs.kualitas}
                                >
                                  {obs.kualitas}
                                </div>
                                <div className="font-mono text-[10px] font-medium text-slate-500 truncate mt-0.5">
                                  {obs.kodeKualitas} · Bobot {formatNumber(obs.bobotKualitas, 2)}
                                  {isPriceEdited && (
                                    <span className="ml-1.5 text-indigo-700 font-semibold">
                                      · Diedit
                                    </span>
                                  )}
                                </div>
                              </td>
                              <td className="py-2 px-2 border-r border-slate-100">
                                <div
                                  className="font-bold text-slate-950 truncate"
                                  title={obs.namaResponden}
                                >
                                  {obs.namaResponden}
                                </div>
                                <div
                                  className="text-[11px] font-medium text-slate-800 truncate mt-0.5"
                                  title={`${obs.pasar} (${obs.jenisPasar})`}
                                >
                                  {obs.pasar}
                                </div>
                                <div className="text-[10px] font-medium text-slate-500 truncate mt-0.5">
                                  {obs.jenisPasar}
                                </div>
                              </td>

                              {detailMode === 'LENGKAP' && !hidePrevPrice && (
                                <td className="py-1.5 px-1.5 border-r border-slate-100">
                                  {meta.periodCols.length === 1 ? (
                                    <div className="rounded border border-slate-200 bg-slate-50/70 px-2 py-1 text-right font-mono text-[11.5px] font-semibold tabular-nums text-slate-900">
                                      {obs.prevPrices[0] ? formatNumber(obs.prevPrices[0], 0) : '—'}
                                    </div>
                                  ) : meta.periodCols.length === 5 ? (
                                    <div className="grid grid-cols-5 gap-1 font-mono tabular-nums">
                                      {meta.periodCols.map((col, idx) => {
                                        const val = obs.prevPrices[idx] ?? null;
                                        return (
                                          <div
                                            key={`${obs.id}-prev-${col}`}
                                            title={`${col}: ${val ? formatNumber(val, 0) : 'Kosong'}`}
                                            className="rounded border border-slate-200 bg-slate-50/70 px-0.5 py-0.5 text-center leading-tight"
                                          >
                                            <div className="text-[8.5px] font-bold text-slate-600">
                                              {col}
                                            </div>
                                            <div
                                              className={`text-[10px] truncate ${
                                                val
                                                  ? 'font-semibold text-slate-900'
                                                  : 'text-slate-400'
                                              }`}
                                            >
                                              {val ? formatNumber(val, 0) : '—'}
                                            </div>
                                          </div>
                                        );
                                      })}
                                    </div>
                                  ) : (
                                    <div className="grid grid-cols-2 gap-1 font-mono text-[10.5px] tabular-nums">
                                      {meta.periodCols.map((col, idx) => {
                                        const val = obs.prevPrices[idx] ?? null;
                                        return (
                                          <div
                                            key={`${obs.id}-prev-${col}`}
                                            className="flex items-center justify-between gap-1 rounded border border-slate-200 bg-slate-50/70 px-1.5 py-0.5"
                                          >
                                            <span className="text-[9.5px] font-bold text-slate-600">
                                              {col}
                                            </span>
                                            <span
                                              className={
                                                val
                                                  ? 'font-semibold text-slate-900'
                                                  : 'text-slate-400'
                                              }
                                            >
                                              {val ? formatNumber(val, 0) : '—'}
                                            </span>
                                          </div>
                                        );
                                      })}
                                    </div>
                                  )}
                                </td>
                              )}

                              {detailMode === 'LENGKAP' && (
                                <td className="py-1.5 px-1.5 border-r border-slate-100">
                                  {meta.periodCols.length === 1 ? (
                                    <div
                                      className={`rounded border px-1.5 py-0.5 ${
                                        obs.originalCurrPrices &&
                                        obs.originalCurrPrices[0] !== obs.currPrices[0]
                                          ? 'border-indigo-400 bg-indigo-50/70'
                                          : 'border-slate-200 bg-white'
                                      }`}
                                    >
                                      <EditablePriceInput
                                        value={obs.currPrices[0] ?? null}
                                        edited={Boolean(
                                          obs.originalCurrPrices &&
                                            obs.originalCurrPrices[0] !== obs.currPrices[0]
                                        )}
                                        align="right"
                                        ariaLabel={`Harga N ${obs.komoditas} ${obs.namaResponden}`}
                                        onCommit={(nextVal) =>
                                          onUpdateObservationPrice?.(
                                            targetRegion,
                                            frequency,
                                            obs.id,
                                            0,
                                            nextVal
                                          )
                                        }
                                      />
                                    </div>
                                  ) : meta.periodCols.length === 5 ? (
                                    <div className="grid grid-cols-5 gap-1 font-mono tabular-nums">
                                      {meta.periodCols.map((col, idx) => {
                                        const val = obs.currPrices[idx] ?? null;
                                        const slotEdited = Boolean(
                                          obs.originalCurrPrices &&
                                            obs.originalCurrPrices[idx] !== obs.currPrices[idx]
                                        );
                                        return (
                                          <div
                                            key={`${obs.id}-curr-${col}`}
                                            title={`Klik untuk edit ${col}: ${val ? formatNumber(val, 0) : 'Kosong'}`}
                                            className={`rounded border px-0.5 py-0.5 text-center leading-tight ${
                                              slotEdited
                                                ? 'border-indigo-400 bg-indigo-50/70'
                                                : 'border-slate-200 bg-white hover:border-slate-400'
                                            }`}
                                          >
                                            <div
                                              className={`text-[8.5px] font-bold ${
                                                slotEdited ? 'text-indigo-800' : 'text-slate-600'
                                              }`}
                                            >
                                              {col}
                                            </div>
                                            <EditablePriceInput
                                              value={val}
                                              edited={slotEdited}
                                              align="center"
                                              ariaLabel={`Harga ${col} ${obs.komoditas} ${obs.namaResponden}`}
                                              onCommit={(nextVal) =>
                                                onUpdateObservationPrice?.(
                                                  targetRegion,
                                                  frequency,
                                                  obs.id,
                                                  idx,
                                                  nextVal
                                                )
                                              }
                                            />
                                          </div>
                                        );
                                      })}
                                    </div>
                                  ) : (
                                    <div className="grid grid-cols-2 gap-1 font-mono text-[10.5px] tabular-nums">
                                      {meta.periodCols.map((col, idx) => {
                                        const val = obs.currPrices[idx] ?? null;
                                        const slotEdited = Boolean(
                                          obs.originalCurrPrices &&
                                            obs.originalCurrPrices[idx] !== obs.currPrices[idx]
                                        );
                                        return (
                                          <div
                                            key={`${obs.id}-curr-${col}`}
                                            title={`Klik untuk edit ${col}: ${val ? formatNumber(val, 0) : 'Kosong'}`}
                                            className={`flex items-center justify-between gap-1 rounded border px-1.5 py-0.5 ${
                                              slotEdited
                                                ? 'border-indigo-400 bg-indigo-50/70'
                                                : 'border-slate-200 bg-white hover:border-slate-400'
                                            }`}
                                          >
                                            <span
                                              className={`text-[9.5px] font-bold shrink-0 ${
                                                slotEdited ? 'text-indigo-800' : 'text-slate-600'
                                              }`}
                                            >
                                              {col}
                                            </span>
                                            <EditablePriceInput
                                              value={val}
                                              edited={slotEdited}
                                              align="right"
                                              ariaLabel={`Harga ${col} ${obs.komoditas} ${obs.namaResponden}`}
                                              onCommit={(nextVal) =>
                                                onUpdateObservationPrice?.(
                                                  targetRegion,
                                                  frequency,
                                                  obs.id,
                                                  idx,
                                                  nextVal
                                                )
                                              }
                                            />
                                          </div>
                                        );
                                      })}
                                    </div>
                                  )}
                                </td>
                              )}

                              <td
                                title={
                                  obs.prevAvgPrice
                                    ? `Geomean N-1: ${formatNumber(obs.prevAvgPrice, 2)}`
                                    : undefined
                                }
                                className="py-2 px-1.5 text-right font-mono text-[11.5px] tabular-nums font-semibold text-slate-800 border-r border-slate-100 truncate"
                              >
                                {obs.prevAvgPrice ? formatNumber(obs.prevAvgPrice, 0) : '—'}
                              </td>
                              <td
                                title={
                                  obs.currAvgPrice
                                    ? `Geomean N: ${formatNumber(obs.currAvgPrice, 2)}`
                                    : undefined
                                }
                                className="py-2 px-1.5 text-right font-mono text-[11.5px] tabular-nums font-bold text-slate-950 border-r border-slate-100 truncate"
                              >
                                {obs.currAvgPrice ? formatNumber(obs.currAvgPrice, 0) : '—'}
                              </td>
                              <td
                                className={`py-2 px-1.5 text-right font-mono text-[11.5px] tabular-nums border-r border-slate-100 truncate ${rhColor(
                                  obs.priceRelative
                                )}`}
                              >
                                {obs.priceRelative ? formatIndex(obs.priceRelative, 3) : 'Kosong'}
                              </td>
                              <td className="py-1.5 px-1.5">
                                <ObservationNotePopoverCell
                                  obs={obs}
                                  isFlagged={isFlagged}
                                  isPriceEdited={isPriceEdited}
                                  onToggleFlag={() =>
                                    onUpdateObservationAnnotation?.(
                                      targetRegion,
                                      frequency,
                                      obs.id,
                                      { perluPerbaikan: !isFlagged }
                                    )
                                  }
                                  onCommitNote={(nextNote) =>
                                    onUpdateObservationAnnotation?.(
                                      targetRegion,
                                      frequency,
                                      obs.id,
                                      { catatan: nextNote }
                                    )
                                  }
                                  onResetPrice={
                                    onResetObservationPrice
                                      ? () =>
                                          onResetObservationPrice(
                                            targetRegion,
                                            frequency,
                                            obs.id
                                          )
                                      : undefined
                                  }
                                />
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>

                {/* Pagination Footer */}
                <div className="px-4 py-2.5 border-t border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-600">
                  <div>
                    Menampilkan{' '}
                    <strong className="text-slate-900">
                      {filteredObservations.length === 0 ? 0 : (safePage - 1) * pageSize + 1}–
                      {Math.min(safePage * pageSize, filteredObservations.length)}
                    </strong>{' '}
                    dari <strong className="text-slate-900">{filteredObservations.length}</strong> observasi responden
                  </div>

                  <div className="flex items-center gap-2">
                    <select
                      aria-label="Baris per halaman"
                      value={pageSize}
                      onChange={(e) => {
                        setPageSize(Number(e.target.value));
                        setCurrentPage(1);
                      }}
                      className="rounded border border-slate-300 bg-white px-2 py-1 text-xs"
                    >
                      <option value={50}>50 / hal</option>
                      <option value={100}>100 / hal</option>
                      <option value={250}>250 / hal</option>
                    </select>
                    <button
                      type="button"
                      disabled={safePage <= 1}
                      onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                      className="rounded border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium disabled:opacity-40 hover:bg-slate-100"
                    >
                      Prev
                    </button>
                    <span className="font-mono text-xs">
                      {safePage} / {totalPages}
                    </span>
                    <button
                      type="button"
                      disabled={safePage >= totalPages}
                      onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                      className="rounded border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium disabled:opacity-40 hover:bg-slate-100"
                    >
                      Next
                    </button>
                  </div>
                </div>
              </>
            )}
          </section>
        </>
      )}

      {onLoadDatasetsForRange && (
        <QualityPriceAverageModal
          isOpen={isQualityExportOpen}
          onClose={() => setIsQualityExportOpen(false)}
          activePeriod={period}
          targetRegion={targetRegion}
          isProvinsi={isProvinsi}
          availableRespondentPeriods={availableRespondentPeriods}
          onLoadDatasetsForRange={onLoadDatasetsForRange}
        />
      )}
    </div>
  );
};
