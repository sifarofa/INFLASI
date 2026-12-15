import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CalendarRange,
  Check,
  ChevronDown,
  Download,
  FileSpreadsheet,
  Filter,
  Loader2,
  RefreshCw,
  Search,
  Store,
  X,
} from 'lucide-react';
import type {
  KabKotaCode,
  PeriodSelection,
  PriceAggregationMethod,
  RangeAggregationBasis,
  RespondentFrequency,
  RespondentRHDataset,
} from '../types/inflasi';
import { BULAN_OPTIONS, KAB_KOTA_CODES, getRegionInfo } from '../data/regions';
import { formatNumber, formatSignedPct } from '../utils/formatters';
import {
  buildCommodityQualityAverageRows,
  buildQualityDetailAuditRows,
  buildQualityPriceSummaryRows,
  enumeratePeriodsInRange,
  extractDistinctMarketTypes,
  formatShortMonthYear,
  toPeriodKey,
} from '../utils/qualityAverageCalculator';
import { exportQualityAverageWorkbook } from '../utils/excelExporter';

interface QualityPriceAverageModalProps {
  isOpen: boolean;
  onClose: () => void;
  activePeriod: PeriodSelection;
  targetRegion: KabKotaCode;
  isProvinsi: boolean;
  availableRespondentPeriods: PeriodSelection[];
  onLoadDatasetsForRange: (params: {
    regionCodes: KabKotaCode[];
    startPeriod: PeriodSelection;
    endPeriod: PeriodSelection;
    frequencies: RespondentFrequency[];
  }) => Promise<RespondentRHDataset[]>;
}

const ALL_FREQUENCIES: RespondentFrequency[] = ['MINGGUAN', 'DWIMINGGUAN', 'BULANAN'];

export const QualityPriceAverageModal: React.FC<QualityPriceAverageModalProps> = ({
  isOpen,
  onClose,
  activePeriod,
  targetRegion,
  isProvinsi,
  availableRespondentPeriods,
  onLoadDatasetsForRange,
}) => {
  const [startPeriod, setStartPeriod] = useState<PeriodSelection>({
    year: activePeriod.year,
    month: 1,
  });
  const [endPeriod, setEndPeriod] = useState<PeriodSelection>({
    year: activePeriod.year,
    month: 12,
  });
  const [regionScope, setRegionScope] = useState<'ACTIVE' | 'ALL'>('ACTIVE');
  const [selectedFrequencies, setSelectedFrequencies] = useState<RespondentFrequency[]>(ALL_FREQUENCIES);
  const [method, setMethod] = useState<PriceAggregationMethod>('GEOMETRIC');
  const [basis, setBasis] = useState<RangeAggregationBasis>('MONTHLY_AVERAGE');

  const [isLoading, setIsLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loadedDatasets, setLoadedDatasets] = useState<RespondentRHDataset[]>([]);

  // Filter: Jenis Pasar, Multi-Komoditas, dan Multi-Kualitas
  const [marketTypeFilter, setMarketTypeFilter] = useState<string>('ALL');
  const [selectedCommodityCodes, setSelectedCommodityCodes] = useState<Set<string>>(new Set());
  const [commodityDropdownOpen, setCommodityDropdownOpen] = useState<boolean>(false);
  const [commoditySearch, setCommoditySearch] = useState<string>('');
  const [selectedQualityKeys, setSelectedQualityKeys] = useState<Set<string>>(new Set());
  const [qualityDropdownOpen, setQualityDropdownOpen] = useState<boolean>(false);
  const [qualitySearch, setQualitySearch] = useState<string>('');
  const [previewTab, setPreviewTab] = useState<'QUALITY' | 'COMMODITY'>('QUALITY');

  const seenCommodityCodesRef = useRef<Set<string>>(new Set());
  const seenQualityKeysRef = useRef<Set<string>>(new Set());
  const requestCounterRef = useRef(0);
  const commodityDropdownRef = useRef<HTMLDivElement>(null);
  const qualityDropdownRef = useRef<HTMLDivElement>(null);

  // Close Komoditas / Kualitas dropdowns on outside click or Escape
  useEffect(() => {
    if (!qualityDropdownOpen && !commodityDropdownOpen) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (
        qualityDropdownOpen &&
        qualityDropdownRef.current &&
        !qualityDropdownRef.current.contains(e.target as Node)
      ) {
        setQualityDropdownOpen(false);
      }
      if (
        commodityDropdownOpen &&
        commodityDropdownRef.current &&
        !commodityDropdownRef.current.contains(e.target as Node)
      ) {
        setCommodityDropdownOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setQualityDropdownOpen(false);
        setCommodityDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [qualityDropdownOpen, commodityDropdownOpen]);

  // Reset scope when non-provinsi
  useEffect(() => {
    if (!isProvinsi && regionScope === 'ALL') {
      setRegionScope('ACTIVE');
    }
  }, [isProvinsi, regionScope]);

  // Reset seen keys when modal opens fresh or scope changes
  useEffect(() => {
    if (isOpen) {
      seenCommodityCodesRef.current = new Set();
      seenQualityKeysRef.current = new Set();
    } else {
      setCommodityDropdownOpen(false);
      setQualityDropdownOpen(false);
    }
  }, [isOpen, regionScope, targetRegion]);

  const effectiveRegionCodes = useMemo<KabKotaCode[]>(() => {
    if (isProvinsi && regionScope === 'ALL') {
      return KAB_KOTA_CODES;
    }
    return [targetRegion];
  }, [isProvinsi, regionScope, targetRegion]);

  const effectiveRegionLabel = useMemo(() => {
    if (isProvinsi && regionScope === 'ALL') {
      return 'Semua 5 Kab/Kota Kalbar';
    }
    const info = getRegionInfo(targetRegion);
    return `${targetRegion} ${info.shortName}`;
  }, [isProvinsi, regionScope, targetRegion]);

  const yearOptions = useMemo(() => {
    const years = new Set<number>();
    const currentYear = new Date().getFullYear();
    for (let y = 2022; y <= Math.max(currentYear, activePeriod.year, 2026) + 1; y++) {
      years.add(y);
    }
    for (const p of availableRespondentPeriods) {
      years.add(p.year);
    }
    years.add(startPeriod.year);
    years.add(endPeriod.year);
    return Array.from(years).sort((a, b) => a - b);
  }, [activePeriod.year, availableRespondentPeriods, startPeriod.year, endPeriod.year]);

  const normalizedRange = useMemo(() => {
    const s1 = startPeriod.year * 12 + (startPeriod.month - 1);
    const s2 = endPeriod.year * 12 + (endPeriod.month - 1);
    return s1 <= s2
      ? { start: startPeriod, end: endPeriod }
      : { start: endPeriod, end: startPeriod };
  }, [startPeriod, endPeriod]);

  const periodsInRange = useMemo(
    () => enumeratePeriodsInRange(normalizedRange.start, normalizedRange.end),
    [normalizedRange]
  );

  const loadRangeData = useCallback(async () => {
    if (!isOpen) return;
    if (selectedFrequencies.length === 0) {
      setLoadedDatasets([]);
      return;
    }

    const reqId = ++requestCounterRef.current;
    setIsLoading(true);
    setLoadError(null);
    try {
      const list = await onLoadDatasetsForRange({
        regionCodes: effectiveRegionCodes,
        startPeriod: normalizedRange.start,
        endPeriod: normalizedRange.end,
        frequencies: selectedFrequencies,
      });
      if (reqId !== requestCounterRef.current) return;
      setLoadedDatasets(list);
    } catch (err) {
      if (reqId !== requestCounterRef.current) return;
      setLoadError(err instanceof Error ? err.message : 'Gagal memuat data RH Responden dari DB.');
    } finally {
      if (reqId === requestCounterRef.current) {
        setIsLoading(false);
      }
    }
  }, [isOpen, selectedFrequencies, onLoadDatasetsForRange, effectiveRegionCodes, normalizedRange]);

  useEffect(() => {
    if (isOpen) {
      void loadRangeData();
    }
  }, [isOpen, loadRangeData]);

  // Extract distinct Jenis Pasar from loaded datasets
  const marketTypeOptions = useMemo(() => extractDistinctMarketTypes(loadedDatasets), [loadedDatasets]);

  // Reset marketTypeFilter if no longer present in newly loaded datasets
  useEffect(() => {
    if (
      marketTypeFilter !== 'ALL' &&
      marketTypeOptions.length > 0 &&
      !marketTypeOptions.some((m) => m.toLowerCase() === marketTypeFilter.toLowerCase())
    ) {
      setMarketTypeFilter('ALL');
    }
  }, [marketTypeFilter, marketTypeOptions]);

  // Period availability breakdown inside the requested range
  const periodCoverage = useMemo(() => {
    const loadedKeys = new Set(loadedDatasets.map((ds) => toPeriodKey(ds.period)));
    const found: PeriodSelection[] = [];
    const missing: PeriodSelection[] = [];
    for (const p of periodsInRange) {
      if (loadedKeys.has(toPeriodKey(p))) {
        found.push(p);
      } else {
        missing.push(p);
      }
    }
    return { found, missing };
  }, [loadedDatasets, periodsInRange]);

  const qualityRows = useMemo(
    () =>
      buildQualityPriceSummaryRows({
        datasets: loadedDatasets,
        periods: periodsInRange,
        method,
        basis,
        marketTypeFilter,
      }),
    [loadedDatasets, periodsInRange, method, basis, marketTypeFilter]
  );

  // Auto-select newly discovered quality rows while preserving manual unchecks for already-seen rows
  useEffect(() => {
    if (qualityRows.length === 0) return;
    const isInitialLoad = seenQualityKeysRef.current.size === 0;
    const newlyAdded: string[] = [];

    for (const row of qualityRows) {
      if (!seenQualityKeysRef.current.has(row.qualityKey)) {
        seenQualityKeysRef.current.add(row.qualityKey);
        newlyAdded.push(row.qualityKey);
      }
    }

    if (newlyAdded.length > 0) {
      setSelectedQualityKeys((prev) => {
        const next = isInitialLoad ? new Set<string>() : new Set(prev);
        for (const k of newlyAdded) {
          next.add(k);
        }
        return next;
      });
    }
  }, [qualityRows]);

  const commodityOptions = useMemo(() => {
    const map = new Map<string, { kode: string; nama: string; qualityCount: number }>();
    for (const r of qualityRows) {
      const existing = map.get(r.kodeKomoditas);
      if (!existing) {
        map.set(r.kodeKomoditas, { kode: r.kodeKomoditas, nama: r.komoditas, qualityCount: 1 });
      } else {
        existing.qualityCount++;
      }
    }
    return Array.from(map.values()).sort((a, b) => a.kode.localeCompare(b.kode));
  }, [qualityRows]);

  // Auto-select newly discovered commodities while preserving manual unchecks
  useEffect(() => {
    if (commodityOptions.length === 0) return;
    const isInitialLoad = seenCommodityCodesRef.current.size === 0;
    const newlyAdded: string[] = [];

    for (const opt of commodityOptions) {
      if (!seenCommodityCodesRef.current.has(opt.kode)) {
        seenCommodityCodesRef.current.add(opt.kode);
        newlyAdded.push(opt.kode);
      }
    }

    if (newlyAdded.length > 0) {
      setSelectedCommodityCodes((prev) => {
        const next = isInitialLoad ? new Set<string>() : new Set(prev);
        for (const k of newlyAdded) {
          next.add(k);
        }
        return next;
      });
    }
  }, [commodityOptions]);

  const activeSelectedCommodities = useMemo(
    () => commodityOptions.filter((c) => selectedCommodityCodes.has(c.kode)),
    [commodityOptions, selectedCommodityCodes]
  );

  const dropdownCommodityOptions = useMemo(() => {
    const q = commoditySearch.trim().toLowerCase();
    if (!q) return commodityOptions;
    return commodityOptions.filter((c) => {
      const hay = `${c.kode} ${c.nama}`.toLowerCase();
      return hay.includes(q);
    });
  }, [commodityOptions, commoditySearch]);

  const commodityDropdownLabel = useMemo(() => {
    if (commodityOptions.length === 0) {
      return 'Tidak ada komoditas';
    }
    if (activeSelectedCommodities.length === 0) {
      return 'Pilih Komoditas (0 terpilih)';
    }
    if (activeSelectedCommodities.length === commodityOptions.length) {
      return `Semua Komoditas (${commodityOptions.length})`;
    }
    if (activeSelectedCommodities.length === 1) {
      return activeSelectedCommodities[0].nama;
    }
    if (activeSelectedCommodities.length === 2) {
      return `${activeSelectedCommodities[0].nama}, ${activeSelectedCommodities[1].nama}`;
    }
    return `${activeSelectedCommodities.length} dari ${commodityOptions.length} Komoditas`;
  }, [commodityOptions.length, activeSelectedCommodities]);

  // Qualities scoped by selected Komoditas (and already scoped by Jenis Pasar via qualityRows)
  const scopedQualityRows = useMemo(
    () => qualityRows.filter((row) => selectedCommodityCodes.has(row.kodeKomoditas)),
    [qualityRows, selectedCommodityCodes]
  );

  // Qualities shown inside the dropdown menu (further filtered by dropdown search)
  const dropdownQualityOptions = useMemo(() => {
    const q = qualitySearch.trim().toLowerCase();
    if (!q) return scopedQualityRows;
    return scopedQualityRows.filter((row) => {
      const hay = `${row.kodeKomoditas} ${row.komoditas} ${row.kodeKualitas} ${row.kualitas} ${row.regionName} ${row.frequency}`.toLowerCase();
      return hay.includes(q);
    });
  }, [scopedQualityRows, qualitySearch]);

  // Active selected qualities within current multi-Komoditas + Jenis Pasar scope (WYSIWYG for preview & Excel)
  const selectedQualityRows = useMemo(
    () => scopedQualityRows.filter((r) => selectedQualityKeys.has(r.qualityKey)),
    [scopedQualityRows, selectedQualityKeys]
  );

  const selectedScopedKeySet = useMemo(
    () => new Set(selectedQualityRows.map((r) => r.qualityKey)),
    [selectedQualityRows]
  );

  const commodityRows = useMemo(
    () =>
      buildCommodityQualityAverageRows({
        selectedQualityRows,
        datasets: loadedDatasets,
        periods: periodsInRange,
        method,
        basis,
        marketTypeFilter,
      }),
    [selectedQualityRows, loadedDatasets, periodsInRange, method, basis, marketTypeFilter]
  );

  const qualityDropdownLabel = useMemo(() => {
    if (scopedQualityRows.length === 0) {
      return 'Tidak ada kualitas';
    }
    if (selectedQualityRows.length === 0) {
      return 'Pilih Kualitas (0 terpilih)';
    }
    if (selectedQualityRows.length === scopedQualityRows.length) {
      return `Semua Kualitas (${scopedQualityRows.length})`;
    }
    if (selectedQualityRows.length === 1) {
      const only = selectedQualityRows[0];
      return `${only.kualitas} (${only.komoditas})`;
    }
    return `${selectedQualityRows.length} dari ${scopedQualityRows.length} Kualitas`;
  }, [scopedQualityRows.length, selectedQualityRows]);

  const toggleFrequency = (freq: RespondentFrequency) => {
    setSelectedFrequencies((prev) =>
      prev.includes(freq) ? prev.filter((f) => f !== freq) : [...prev, freq]
    );
  };

  const toggleCommodity = (kode: string) => {
    setSelectedCommodityCodes((prev) => {
      const next = new Set(prev);
      if (next.has(kode)) {
        next.delete(kode);
      } else {
        next.add(kode);
      }
      return next;
    });
  };

  const selectOnlyCommodity = (kode: string) => {
    setSelectedCommodityCodes(new Set([kode]));
    setCommodityDropdownOpen(false);
  };

  const selectAllDropdownCommodities = () => {
    setSelectedCommodityCodes((prev) => {
      const next = new Set(prev);
      for (const opt of dropdownCommodityOptions) {
        next.add(opt.kode);
      }
      return next;
    });
  };

  const clearDropdownCommodities = () => {
    setSelectedCommodityCodes((prev) => {
      const next = new Set(prev);
      for (const opt of dropdownCommodityOptions) {
        next.delete(opt.kode);
      }
      return next;
    });
  };

  const selectAllCommodities = () => {
    setSelectedCommodityCodes(new Set(commodityOptions.map((c) => c.kode)));
  };

  const toggleQuality = (qualityKey: string) => {
    setSelectedQualityKeys((prev) => {
      const next = new Set(prev);
      if (next.has(qualityKey)) {
        next.delete(qualityKey);
      } else {
        next.add(qualityKey);
      }
      return next;
    });
  };

  const selectOnlyQuality = (qualityKey: string) => {
    setSelectedQualityKeys((prev) => {
      const next = new Set(prev);
      for (const row of scopedQualityRows) {
        next.delete(row.qualityKey);
      }
      next.add(qualityKey);
      return next;
    });
    setQualityDropdownOpen(false);
  };

  const selectAllDropdownQualities = () => {
    setSelectedQualityKeys((prev) => {
      const next = new Set(prev);
      for (const row of dropdownQualityOptions) {
        next.add(row.qualityKey);
      }
      return next;
    });
  };

  const clearDropdownQualities = () => {
    setSelectedQualityKeys((prev) => {
      const next = new Set(prev);
      for (const row of dropdownQualityOptions) {
        next.delete(row.qualityKey);
      }
      return next;
    });
  };

  const handleApplyPresetFullYear = (year: number) => {
    setStartPeriod({ year, month: 1 });
    setEndPeriod({ year, month: 12 });
  };

  const handleApplyPresetActiveMonth = () => {
    setStartPeriod({ year: activePeriod.year, month: activePeriod.month });
    setEndPeriod({ year: activePeriod.year, month: activePeriod.month });
  };

  const handleApplyPresetAllAvailable = () => {
    if (availableRespondentPeriods.length === 0) return;
    const sorted = [...availableRespondentPeriods].sort(
      (a, b) => a.year * 12 + a.month - (b.year * 12 + b.month)
    );
    setStartPeriod(sorted[0]);
    setEndPeriod(sorted[sorted.length - 1]);
  };

  const handleExportExcel = () => {
    if (selectedQualityRows.length === 0) return;
    const detailRows = buildQualityDetailAuditRows({
      selectedQualityKeys: selectedScopedKeySet,
      datasets: loadedDatasets,
      periods: periodsInRange,
      method,
      marketTypeFilter,
    });

    exportQualityAverageWorkbook({
      regionLabel: effectiveRegionLabel,
      marketTypeLabel: marketTypeFilter,
      startPeriod: normalizedRange.start,
      endPeriod: normalizedRange.end,
      periods: periodsInRange,
      method,
      basis,
      qualityRows: selectedQualityRows,
      commodityRows,
      detailRows,
    });
  };

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-3 sm:p-5 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="quality-avg-modal-title"
    >
      <div className="flex max-h-[92vh] w-full max-w-6xl flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xl">
        {/* Modal Header */}
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 bg-slate-900 px-5 py-4 text-white">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <FileSpreadsheet className="h-5 w-5 text-emerald-400 shrink-0" />
              <h2 id="quality-avg-modal-title" className="text-base font-extrabold tracking-tight truncate">
                Rekap &amp; Export Rata-Rata Harga Berdasarkan Kualitas Komoditas
              </h2>
            </div>
            <p className="mt-0.5 text-xs text-slate-300">
              Pilih rentang periode, jenis pasar, serta beberapa komoditas dan kualitas sekaligus lewat menu dropdown untuk menghitung rata-rata harga ke Excel (.xlsx).
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup modal export kualitas"
            className="rounded-lg p-1.5 text-slate-300 hover:bg-slate-800 hover:text-white transition-colors"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
          {/* 2x2 Filter Controls Card */}
          <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3.5 space-y-3">
            {/* Presets row */}
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-200/80">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="inline-flex items-center gap-1 text-[11px] font-bold text-slate-600 mr-1">
                  <CalendarRange className="h-3.5 w-3.5" />
                  Preset:
                </span>
                <button
                  type="button"
                  onClick={() => handleApplyPresetFullYear(2026)}
                  className="rounded border border-slate-300 bg-white px-2 py-0.5 text-[11px] font-semibold text-slate-800 hover:bg-slate-100"
                >
                  Jan–Des 2026
                </button>
                {activePeriod.year !== 2026 && (
                  <button
                    type="button"
                    onClick={() => handleApplyPresetFullYear(activePeriod.year)}
                    className="rounded border border-slate-300 bg-white px-2 py-0.5 text-[11px] font-semibold text-slate-800 hover:bg-slate-100"
                  >
                    Jan–Des {activePeriod.year}
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleApplyPresetActiveMonth}
                  className="rounded border border-slate-300 bg-white px-2 py-0.5 text-[11px] font-semibold text-slate-800 hover:bg-slate-100"
                >
                  Bulan Aktif ({formatShortMonthYear(activePeriod)})
                </button>
                {availableRespondentPeriods.length > 0 && (
                  <button
                    type="button"
                    onClick={handleApplyPresetAllAvailable}
                    className="rounded border border-sky-300 bg-sky-50 px-2 py-0.5 text-[11px] font-semibold text-sky-900 hover:bg-sky-100"
                  >
                    Semua di DB ({availableRespondentPeriods.length} bln)
                  </button>
                )}
              </div>

              <div className="flex items-center gap-2">
                <span className="hidden sm:inline text-[11px] font-mono text-slate-600">
                  <span className="text-emerald-600">●</span> {periodCoverage.found.length}/
                  {periodsInRange.length} bln ({loadedDatasets.length} dataset)
                </span>
                <button
                  type="button"
                  onClick={() => void loadRangeData()}
                  disabled={isLoading}
                  className="h-7 inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2.5 text-[11px] font-semibold text-slate-800 hover:bg-slate-100 disabled:opacity-50"
                >
                  {isLoading ? (
                    <Loader2 className="h-3 w-3 animate-spin text-sky-600" />
                  ) : (
                    <RefreshCw className="h-3 w-3 text-slate-700" />
                  )}
                  <span>Muat Ulang</span>
                </button>
              </div>
            </div>

            {/* Clean 2x2 Filter Grid */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {/* Cell (1,1): Rentang Periode */}
              <div className="rounded-md border border-slate-200 bg-white p-2.5 space-y-1.5">
                <span className="block text-[11px] font-bold text-slate-700">
                  1. Rentang Periode ({formatShortMonthYear(normalizedRange.start)} –{' '}
                  {formatShortMonthYear(normalizedRange.end)})
                </span>
                <div className="grid grid-cols-2 gap-2">
                  <div className="grid grid-cols-2 gap-1">
                    <select
                      aria-label="Dari Bulan"
                      value={startPeriod.month}
                      onChange={(e) =>
                        setStartPeriod((prev) => ({ ...prev, month: Number(e.target.value) }))
                      }
                      className="h-8 rounded border border-slate-300 bg-white px-1.5 text-xs font-semibold text-slate-900"
                    >
                      {BULAN_OPTIONS.map((b) => (
                        <option key={b.value} value={b.value}>
                          {b.label}
                        </option>
                      ))}
                    </select>
                    <select
                      aria-label="Dari Tahun"
                      value={startPeriod.year}
                      onChange={(e) =>
                        setStartPeriod((prev) => ({ ...prev, year: Number(e.target.value) }))
                      }
                      className="h-8 rounded border border-slate-300 bg-white px-1.5 text-xs font-semibold text-slate-900"
                    >
                      {yearOptions.map((y) => (
                        <option key={y} value={y}>
                          {y}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="grid grid-cols-2 gap-1">
                    <select
                      aria-label="Sampai Bulan"
                      value={endPeriod.month}
                      onChange={(e) =>
                        setEndPeriod((prev) => ({ ...prev, month: Number(e.target.value) }))
                      }
                      className="h-8 rounded border border-slate-300 bg-white px-1.5 text-xs font-semibold text-slate-900"
                    >
                      {BULAN_OPTIONS.map((b) => (
                        <option key={b.value} value={b.value}>
                          {b.label}
                        </option>
                      ))}
                    </select>
                    <select
                      aria-label="Sampai Tahun"
                      value={endPeriod.year}
                      onChange={(e) =>
                        setEndPeriod((prev) => ({ ...prev, year: Number(e.target.value) }))
                      }
                      className="h-8 rounded border border-slate-300 bg-white px-1.5 text-xs font-semibold text-slate-900"
                    >
                      {yearOptions.map((y) => (
                        <option key={y} value={y}>
                          {y}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>

              {/* Cell (1,2): Wilayah, Metode & Basis */}
              <div className="rounded-md border border-slate-200 bg-white p-2.5 space-y-1.5">
                <span className="block text-[11px] font-bold text-slate-700">
                  2. Cakupan Wilayah, Metode &amp; Basis
                </span>
                <div className="grid grid-cols-3 gap-1.5">
                  {isProvinsi ? (
                    <select
                      aria-label="Cakupan Wilayah Export"
                      value={regionScope}
                      onChange={(e) => setRegionScope(e.target.value as 'ACTIVE' | 'ALL')}
                      className="h-8 rounded border border-slate-300 bg-white px-2 text-xs font-semibold text-slate-900"
                    >
                      <option value="ACTIVE">
                        {targetRegion} {getRegionInfo(targetRegion).shortName}
                      </option>
                      <option value="ALL">5 Kab/Kota</option>
                    </select>
                  ) : (
                    <div className="h-8 flex items-center rounded border border-slate-200 bg-slate-100 px-2 text-xs font-bold text-slate-800 truncate">
                      {effectiveRegionLabel}
                    </div>
                  )}
                  <select
                    aria-label="Metode Rata-Rata"
                    value={method}
                    onChange={(e) => setMethod(e.target.value as PriceAggregationMethod)}
                    className="h-8 rounded border border-slate-300 bg-white px-2 text-xs font-semibold text-slate-900"
                  >
                    <option value="GEOMETRIC">Geomean (BPS)</option>
                    <option value="ARITHMETIC">Mean Aritmatika</option>
                  </select>
                  <select
                    aria-label="Basis Penghitungan Rentang"
                    value={basis}
                    onChange={(e) => setBasis(e.target.value as RangeAggregationBasis)}
                    className="h-8 rounded border border-slate-300 bg-white px-2 text-xs font-semibold text-slate-900"
                  >
                    <option value="MONTHLY_AVERAGE">Rata²/Bln</option>
                    <option value="OBSERVATION_AVERAGE">Semua Obs</option>
                  </select>
                </div>
              </div>

              {/* Cell (2,1): Frekuensi & Jenis Pasar */}
              <div className="rounded-md border border-slate-200 bg-white p-2.5 space-y-1.5">
                <span className="block text-[11px] font-bold text-slate-700">
                  3. Frekuensi &amp; Jenis Pasar
                </span>
                <div className="flex flex-wrap items-center gap-2">
                  <div className="flex items-center gap-2.5 rounded border border-slate-300 bg-white px-2.5 h-8">
                    {ALL_FREQUENCIES.map((freq) => {
                      const active = selectedFrequencies.includes(freq);
                      return (
                        <label
                          key={freq}
                          className="inline-flex items-center gap-1 text-[11px] font-bold text-slate-800 cursor-pointer"
                        >
                          <input
                            type="checkbox"
                            checked={active}
                            onChange={() => toggleFrequency(freq)}
                            className="h-3.5 w-3.5 rounded border-slate-300 text-slate-900"
                          />
                          <span>
                            {freq === 'MINGGUAN' ? 'Ming' : freq === 'DWIMINGGUAN' ? 'Dwiming' : 'Bul'}
                          </span>
                        </label>
                      );
                    })}
                  </div>

                  <div className="flex-1 min-w-[140px] inline-flex items-center gap-1.5 rounded border border-slate-300 bg-white px-2.5 h-8">
                    <Store className="h-3.5 w-3.5 text-slate-500 shrink-0" />
                    <select
                      aria-label="Filter Jenis Pasar"
                      value={marketTypeFilter}
                      onChange={(e) => setMarketTypeFilter(e.target.value)}
                      className="w-full bg-transparent text-xs font-semibold text-slate-900 focus:outline-none"
                    >
                      <option value="ALL">Semua Jenis Pasar</option>
                      {marketTypeOptions.map((m) => (
                        <option key={m} value={m}>
                          {m}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>

              {/* Cell (2,2): Multi-Komoditas & Multi-Kualitas Dropdowns */}
              <div className="rounded-md border border-slate-200 bg-white p-2.5 space-y-1.5">
                <span className="block text-[11px] font-bold text-slate-700">
                  4. Pilihan Komoditas &amp; Kualitas ({selectedQualityRows.length}/
                  {scopedQualityRows.length} kualitas)
                </span>
                <div className="flex flex-wrap items-center gap-1.5">

              {/* Filter Multi-Komoditas Dropdown */}
              <div className="relative" ref={commodityDropdownRef}>
                <button
                  type="button"
                  onClick={() => {
                    setCommodityDropdownOpen((o) => !o);
                    setQualityDropdownOpen(false);
                  }}
                  aria-haspopup="listbox"
                  aria-expanded={commodityDropdownOpen}
                  className={`h-9 inline-flex items-center justify-between gap-2 rounded-md border px-3 text-xs font-bold transition-colors min-w-56 max-w-80 ${
                    commodityDropdownOpen
                      ? 'border-slate-900 bg-slate-900 text-white'
                      : 'border-slate-300 bg-white text-slate-900 hover:bg-slate-50'
                  }`}
                >
                  <span className="inline-flex items-center gap-1.5 truncate">
                    <Filter className={`h-3.5 w-3.5 shrink-0 ${commodityDropdownOpen ? 'text-slate-300' : 'text-slate-500'}`} />
                    <span className={commodityDropdownOpen ? 'text-slate-300' : 'text-slate-500'}>
                      Komoditas:
                    </span>
                    <span className="truncate">{commodityDropdownLabel}</span>
                  </span>
                  <ChevronDown
                    className={`h-3.5 w-3.5 shrink-0 transition-transform ${
                      commodityDropdownOpen ? 'rotate-180' : ''
                    }`}
                  />
                </button>

                {commodityDropdownOpen && (
                  <div className="absolute left-0 top-full z-30 mt-1.5 w-[min(92vw,420px)] rounded-lg border border-slate-200 bg-white shadow-xl">
                    {/* Search + Quick Actions */}
                    <div className="border-b border-slate-200 p-2.5 space-y-2 bg-slate-50 rounded-t-lg">
                      <div className="relative">
                        <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                        <input
                          type="text"
                          value={commoditySearch}
                          onChange={(e) => setCommoditySearch(e.target.value)}
                          placeholder="Cari komoditas (misal: beras, cabai rawit)..."
                          autoFocus
                          className="h-8 w-full rounded-md border border-slate-300 bg-white pl-8 pr-7 text-xs text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none"
                        />
                        {commoditySearch && (
                          <button
                            type="button"
                            onClick={() => setCommoditySearch('')}
                            aria-label="Hapus pencarian komoditas"
                            className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>

                      <div className="flex items-center justify-between gap-2 text-[11px]">
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={selectAllDropdownCommodities}
                            className="rounded border border-emerald-300 bg-emerald-50 px-2 py-0.5 font-bold text-emerald-800 hover:bg-emerald-100"
                          >
                            Pilih Semua ({dropdownCommodityOptions.length})
                          </button>
                          <button
                            type="button"
                            onClick={clearDropdownCommodities}
                            className="rounded border border-slate-300 bg-white px-2 py-0.5 font-bold text-slate-700 hover:bg-slate-100"
                          >
                            Kosongkan
                          </button>
                        </div>
                        <button
                          type="button"
                          onClick={() => setCommodityDropdownOpen(false)}
                          className="rounded bg-slate-900 px-2.5 py-0.5 font-bold text-white hover:bg-slate-800"
                        >
                          Selesai
                        </button>
                      </div>
                    </div>

                    {/* Scrollable Commodity Checklist Menu */}
                    <div className="max-h-72 overflow-y-auto divide-y divide-slate-100" role="listbox">
                      {dropdownCommodityOptions.length === 0 ? (
                        <div className="py-6 px-4 text-center text-xs text-slate-500">
                          Tidak ada komoditas yang cocok dengan pencarian.
                        </div>
                      ) : (
                        dropdownCommodityOptions.map((c) => {
                          const isChecked = selectedCommodityCodes.has(c.kode);
                          return (
                            <div
                              key={`dd-comm-${c.kode}`}
                              onClick={() => toggleCommodity(c.kode)}
                              className={`group flex items-center justify-between gap-2 px-3 py-2 cursor-pointer transition-colors ${
                                isChecked ? 'bg-sky-50/70 hover:bg-sky-50' : 'bg-white hover:bg-slate-50'
                              }`}
                            >
                              <div className="flex items-start gap-2.5 min-w-0">
                                <span
                                  className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded border ${
                                    isChecked
                                      ? 'border-slate-900 bg-slate-900 text-white'
                                      : 'border-slate-300 bg-white text-transparent'
                                  }`}
                                >
                                  <Check className="h-3 w-3" />
                                </span>
                                <div className="min-w-0">
                                  <div className="text-xs font-bold text-slate-900 truncate">
                                    {c.nama}
                                  </div>
                                  <div className="text-[10.5px] font-mono text-slate-500">
                                    {c.kode} · {c.qualityCount} kualitas
                                  </div>
                                </div>
                              </div>

                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  selectOnlyCommodity(c.kode);
                                }}
                                className="shrink-0 rounded border border-slate-200 bg-white px-2 py-0.5 text-[10px] font-bold text-slate-700 opacity-85 group-hover:opacity-100 hover:border-slate-900 hover:text-slate-900"
                              >
                                Pilih ini
                              </button>
                            </div>
                          );
                        })
                      )}
                    </div>
                  </div>
                )}
              </div>

              {/* Menu Dropdown Pilihan Kualitas */}
              <div className="relative" ref={qualityDropdownRef}>
                <button
                  type="button"
                  onClick={() => {
                    setQualityDropdownOpen((o) => !o);
                    setCommodityDropdownOpen(false);
                  }}
                  aria-haspopup="listbox"
                  aria-expanded={qualityDropdownOpen}
                  className={`h-9 inline-flex items-center justify-between gap-2 rounded-md border px-3 text-xs font-bold transition-colors min-w-56 max-w-80 ${
                    qualityDropdownOpen
                      ? 'border-slate-900 bg-slate-900 text-white'
                      : 'border-slate-300 bg-white text-slate-900 hover:bg-slate-50'
                  }`}
                >
                  <span className="truncate">
                    <span className={qualityDropdownOpen ? 'text-slate-300 mr-1' : 'text-slate-500 mr-1'}>
                      Kualitas:
                    </span>
                    {qualityDropdownLabel}
                  </span>
                  <ChevronDown
                    className={`h-3.5 w-3.5 shrink-0 transition-transform ${
                      qualityDropdownOpen ? 'rotate-180' : ''
                    }`}
                  />
                </button>

                {qualityDropdownOpen && (
                  <div className="absolute left-0 top-full z-30 mt-1.5 w-[min(92vw,440px)] rounded-lg border border-slate-200 bg-white shadow-xl">
                    {/* Search + Quick Actions */}
                    <div className="border-b border-slate-200 p-2.5 space-y-2 bg-slate-50 rounded-t-lg">
                      <div className="relative">
                        <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                        <input
                          type="text"
                          value={qualitySearch}
                          onChange={(e) => setQualitySearch(e.target.value)}
                          placeholder="Cari nama atau kode kualitas..."
                          autoFocus
                          className="h-8 w-full rounded-md border border-slate-300 bg-white pl-8 pr-7 text-xs text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none"
                        />
                        {qualitySearch && (
                          <button
                            type="button"
                            onClick={() => setQualitySearch('')}
                            aria-label="Hapus pencarian kualitas"
                            className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>

                      <div className="flex items-center justify-between gap-2 text-[11px]">
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={selectAllDropdownQualities}
                            className="rounded border border-emerald-300 bg-emerald-50 px-2 py-0.5 font-bold text-emerald-800 hover:bg-emerald-100"
                          >
                            Pilih Semua ({dropdownQualityOptions.length})
                          </button>
                          <button
                            type="button"
                            onClick={clearDropdownQualities}
                            className="rounded border border-slate-300 bg-white px-2 py-0.5 font-bold text-slate-700 hover:bg-slate-100"
                          >
                            Kosongkan
                          </button>
                        </div>
                        <button
                          type="button"
                          onClick={() => setQualityDropdownOpen(false)}
                          className="rounded bg-slate-900 px-2.5 py-0.5 font-bold text-white hover:bg-slate-800"
                        >
                          Selesai
                        </button>
                      </div>
                    </div>

                    {/* Scrollable Quality Checklist Menu */}
                    <div className="max-h-72 overflow-y-auto divide-y divide-slate-100" role="listbox">
                      {dropdownQualityOptions.length === 0 ? (
                        <div className="py-6 px-4 text-center text-xs text-slate-500">
                          Tidak ada kualitas yang cocok dengan filter saat ini.
                        </div>
                      ) : (
                        dropdownQualityOptions.map((row) => {
                          const isChecked = selectedQualityKeys.has(row.qualityKey);
                          return (
                            <div
                              key={`dd-${row.qualityKey}`}
                              onClick={() => toggleQuality(row.qualityKey)}
                              className={`group flex items-center justify-between gap-2 px-3 py-2 cursor-pointer transition-colors ${
                                isChecked ? 'bg-sky-50/70 hover:bg-sky-50' : 'bg-white hover:bg-slate-50'
                              }`}
                            >
                              <div className="flex items-start gap-2.5 min-w-0">
                                <span
                                  className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded border ${
                                    isChecked
                                      ? 'border-slate-900 bg-slate-900 text-white'
                                      : 'border-slate-300 bg-white text-transparent'
                                  }`}
                                >
                                  <Check className="h-3 w-3" />
                                </span>
                                <div className="min-w-0">
                                  <div className="text-xs font-bold text-slate-900 truncate">
                                    {row.kualitas}
                                  </div>
                                  <div className="text-[10.5px] text-slate-500 truncate">
                                    {row.komoditas}
                                    {regionScope === 'ALL' ? ` · ${row.regionName}` : ''} · {row.frequency} ·{' '}
                                    {row.activeMonthCount}/{periodsInRange.length} bln
                                  </div>
                                </div>
                              </div>

                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  selectOnlyQuality(row.qualityKey);
                                }}
                                className="shrink-0 rounded border border-slate-200 bg-white px-2 py-0.5 text-[10px] font-bold text-slate-700 opacity-85 group-hover:opacity-100 hover:border-slate-900 hover:text-slate-900"
                              >
                                Pilih ini
                              </button>
                            </div>
                          );
                        })
                      )}
                    </div>
                  </div>
                )}
              </div>
            </div>
            </div>
            </div>

            {periodCoverage.missing.length > 0 && (
              <div className="flex items-center gap-1.5 text-[11px] text-amber-800 pt-1">
                <span className="h-1.5 w-1.5 rounded-full bg-amber-500 shrink-0" />
                <span>
                  Periode belum tersimpan:{' '}
                  <strong className="font-semibold">
                    {periodCoverage.missing.slice(0, 6).map(formatShortMonthYear).join(', ')}
                    {periodCoverage.missing.length > 6
                      ? ` (+${periodCoverage.missing.length - 6} bln lagi)`
                      : ''}
                  </strong>
                </span>
              </div>
            )}

            {loadError && (
              <div className="rounded border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-medium text-rose-700">
                {loadError}
              </div>
            )}
          </div>

          {/* Preview Tabs */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="inline-flex rounded-md border border-slate-200 bg-slate-100 p-0.5">
              <button
                type="button"
                onClick={() => setPreviewTab('QUALITY')}
                className={`rounded px-3 py-1 text-xs font-semibold transition-colors ${
                  previewTab === 'QUALITY'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Kualitas Terpilih ({selectedQualityRows.length})
              </button>
              <button
                type="button"
                onClick={() => setPreviewTab('COMMODITY')}
                className={`rounded px-3 py-1 text-xs font-semibold transition-colors ${
                  previewTab === 'COMMODITY'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Ringkasan Komoditas ({commodityRows.length})
              </button>
            </div>
            <span className="text-[11px] text-slate-500 font-mono tabular-nums">
              {method === 'GEOMETRIC' ? 'Geomean BPS' : 'Mean Aritmatika'} ·{' '}
              {basis === 'MONTHLY_AVERAGE' ? 'Rata² per Bulan' : 'Semua Observasi'}
            </span>
          </div>

          {/* Removable selected commodity chips when subset is active */}
          {activeSelectedCommodities.length > 0 &&
            activeSelectedCommodities.length < commodityOptions.length && (
              <div className="flex flex-wrap items-center gap-1.5 rounded-md border border-slate-200 bg-slate-50/70 px-3 py-2">
                <span className="text-[11px] font-bold text-slate-600 mr-1">
                  Komoditas terpilih ({activeSelectedCommodities.length}):
                </span>
                {activeSelectedCommodities.map((c) => (
                  <button
                    key={`chip-comm-${c.kode}`}
                    type="button"
                    onClick={() => toggleCommodity(c.kode)}
                    title={`Hapus ${c.nama} dari pilihan`}
                    className="inline-flex items-center gap-1 rounded bg-slate-900 px-2 py-0.5 text-[11px] font-semibold text-white hover:bg-slate-700"
                  >
                    <span>{c.nama}</span>
                    <X className="h-3 w-3 opacity-80" />
                  </button>
                ))}
                <button
                  type="button"
                  onClick={selectAllCommodities}
                  className="ml-1 text-[11px] font-bold text-sky-700 hover:text-sky-900 underline"
                >
                  Pilih Semua ({commodityOptions.length})
                </button>
              </div>
            )}

          {/* Data Table Preview */}
          <div className="rounded-lg border border-slate-200 overflow-hidden bg-white">
            <div className="max-h-[40vh] overflow-auto">
              {isLoading && loadedDatasets.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-12 text-slate-500 gap-2">
                  <Loader2 className="h-6 w-6 animate-spin text-sky-600" />
                  <span className="text-xs font-semibold">Mengambil data RH Responden pada rentang periode...</span>
                </div>
              ) : previewTab === 'QUALITY' ? (
                selectedQualityRows.length === 0 ? (
                  <div className="py-12 text-center text-xs text-slate-500 px-4">
                    {qualityRows.length === 0
                      ? 'Belum ada data RH Responden yang cocok dengan rentang periode, wilayah, frekuensi, dan jenis pasar ini.'
                      : activeSelectedCommodities.length === 0
                      ? 'Belum ada komoditas yang dipilih. Buka menu dropdown "Komoditas" di atas untuk memilih satu atau beberapa komoditas (misal: Beras, Cabai Rawit).'
                      : 'Belum ada kualitas yang dipilih. Buka menu dropdown "Kualitas" di atas untuk memilih kualitas yang ingin dihitung.'}
                  </div>
                ) : (
                  <table className="w-full border-collapse text-left text-xs">
                    <thead className="sticky top-0 z-10 bg-slate-100 text-[11px] font-bold text-slate-700 border-b border-slate-200">
                      <tr>
                        {regionScope === 'ALL' && <th className="py-2 px-2.5">Wilayah</th>}
                        <th className="py-2 px-2.5">Freq</th>
                        <th className="py-2 px-2.5">Komoditas</th>
                        <th className="py-2 px-2.5">Kualitas Terpilih</th>
                        <th className="py-2 px-2.5 text-center">Bln Aktif</th>
                        <th className="py-2 px-2.5 text-right">Rata-Rata Harga</th>
                        <th className="py-2 px-2.5 text-right">Min – Maks</th>
                        <th className="py-2 px-2.5 text-center w-14">Aksi</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {selectedQualityRows.map((row) => (
                        <tr key={row.qualityKey} className="hover:bg-slate-50">
                          {regionScope === 'ALL' && (
                            <td className="py-2 px-2.5 font-semibold text-slate-800 whitespace-nowrap">
                              {row.regionCode} {row.regionName}
                            </td>
                          )}
                          <td className="py-2 px-2.5 font-mono text-[10.5px] font-bold text-slate-700 whitespace-nowrap">
                            {row.frequency}
                          </td>
                          <td className="py-2 px-2.5">
                            <span className="font-mono text-[10.5px] text-slate-500 mr-1.5">
                              {row.kodeKomoditas}
                            </span>
                            <span className="font-bold text-slate-900">{row.komoditas}</span>
                          </td>
                          <td className="py-2 px-2.5">
                            <span className="font-medium text-slate-900">{row.kualitas}</span>
                            {row.kodeKualitas && row.kodeKualitas !== '-' && (
                              <span className="ml-1.5 font-mono text-[10px] text-slate-400">
                                ({row.kodeKualitas})
                              </span>
                            )}
                          </td>
                          <td className="py-2 px-2.5 text-center font-mono text-[11px] font-semibold text-slate-700 whitespace-nowrap">
                            {row.activeMonthCount}/{periodsInRange.length} bln
                          </td>
                          <td className="py-2 px-2.5 text-right font-mono font-extrabold text-slate-950 tabular-nums whitespace-nowrap">
                            {row.rangeAvgPrice !== null ? formatNumber(row.rangeAvgPrice, 2) : '—'}
                          </td>
                          <td className="py-2 px-2.5 text-right font-mono text-[11px] text-slate-600 tabular-nums whitespace-nowrap">
                            {row.minPrice !== null && row.maxPrice !== null
                              ? `${formatNumber(row.minPrice, 0)} – ${formatNumber(row.maxPrice, 0)}`
                              : '—'}
                          </td>
                          <td className="py-2 px-2.5 text-center">
                            <button
                              type="button"
                              onClick={() => toggleQuality(row.qualityKey)}
                              title="Keluarkan kualitas ini dari perhitungan"
                              className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-700 transition-colors"
                            >
                              <X className="h-3.5 w-3.5" />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )
              ) : commodityRows.length === 0 ? (
                <div className="py-12 text-center text-xs text-slate-500 px-4">
                  Pilih minimal 1 kualitas melalui menu dropdown &ldquo;Kualitas&rdquo; untuk melihat ringkasan rata-rata harga komoditas.
                </div>
              ) : (
                <table className="w-full border-collapse text-left text-xs">
                  <thead className="sticky top-0 z-10 bg-slate-100 text-[11px] font-bold text-slate-700 border-b border-slate-200">
                    <tr>
                      {regionScope === 'ALL' && <th className="py-2 px-2.5">Wilayah</th>}
                      <th className="py-2 px-2.5">Freq</th>
                      <th className="py-2 px-2.5">Komoditas</th>
                      <th className="py-2 px-2.5">Kualitas Terpilih</th>
                      <th className="py-2 px-2.5 text-center">Bln Aktif</th>
                      <th className="py-2 px-2.5 text-right">Rata-Rata Harga</th>
                      <th className="py-2 px-2.5 text-right">Min – Maks</th>
                      <th className="py-2 px-2.5 text-right">Perubahan</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {commodityRows.map((row) => (
                      <tr key={row.commodityKey} className="hover:bg-slate-50">
                        {regionScope === 'ALL' && (
                          <td className="py-2 px-2.5 font-semibold text-slate-800 whitespace-nowrap">
                            {row.regionCode} {row.regionName}
                          </td>
                        )}
                        <td className="py-2 px-2.5 font-mono text-[10.5px] font-bold text-slate-700 whitespace-nowrap">
                          {row.frequency}
                        </td>
                        <td className="py-2 px-2.5">
                          <span className="font-mono text-[10.5px] text-slate-500 mr-1.5">
                            {row.kodeKomoditas}
                          </span>
                          <span className="font-bold text-slate-900">{row.komoditas}</span>
                        </td>
                        <td
                          className="py-2 px-2.5 max-w-xs truncate text-slate-700"
                          title={row.selectedQualityNames.join(', ')}
                        >
                          <span className="font-bold text-sky-800 mr-1">
                            ({row.selectedQualityCount})
                          </span>
                          {row.selectedQualityNames.join(', ')}
                        </td>
                        <td className="py-2 px-2.5 text-center font-mono text-[11px] font-semibold text-slate-700 whitespace-nowrap">
                          {row.activeMonthCount}/{periodsInRange.length} bln
                        </td>
                        <td className="py-2 px-2.5 text-right font-mono font-extrabold text-slate-950 tabular-nums whitespace-nowrap">
                          {row.rangeAvgPrice !== null ? formatNumber(row.rangeAvgPrice, 2) : '—'}
                        </td>
                        <td className="py-2 px-2.5 text-right font-mono text-[11px] text-slate-600 tabular-nums whitespace-nowrap">
                          {row.minPrice !== null && row.maxPrice !== null
                            ? `${formatNumber(row.minPrice, 0)} – ${formatNumber(row.maxPrice, 0)}`
                            : '—'}
                        </td>
                        <td
                          className={`py-2 px-2.5 text-right font-mono text-[11px] font-bold tabular-nums whitespace-nowrap ${
                            row.pctChange === null
                              ? 'text-slate-400'
                              : row.pctChange > 0.001
                              ? 'text-rose-700'
                              : row.pctChange < -0.001
                              ? 'text-emerald-700'
                              : 'text-slate-700'
                          }`}
                        >
                          {row.pctChange !== null ? formatSignedPct(row.pctChange) : '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        </div>

        {/* Footer Actions */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 bg-slate-50 px-5 py-3.5">
          <div className="text-xs text-slate-600">
            Workbook Excel berisi 3 sheet: <strong className="text-slate-900">Rata2_per_Kualitas</strong>,{' '}
            <strong className="text-slate-900">Rata2_per_Komoditas</strong>, dan{' '}
            <strong className="text-slate-900">Rincian_Responden</strong> (dilengkapi rumus Excel otomatis).
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="h-9 rounded-md border border-slate-300 bg-white px-4 text-xs font-bold text-slate-700 hover:bg-slate-100"
            >
              Tutup
            </button>
            <button
              type="button"
              disabled={selectedQualityRows.length === 0 || isLoading}
              onClick={handleExportExcel}
              className="h-9 inline-flex items-center gap-2 rounded-md bg-emerald-700 px-4 text-xs font-bold text-white hover:bg-emerald-800 disabled:opacity-45 disabled:cursor-not-allowed transition-colors"
            >
              <Download className="h-4 w-4" />
              <span>
                Download Excel (.xlsx) ({commodityRows.length} Komoditas · {selectedQualityRows.length} Kualitas)
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
