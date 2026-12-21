import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BarChart3,
  FileSpreadsheet,
  Globe2,
  Loader2,
  Presentation,
  Sliders,
  UploadCloud,
} from 'lucide-react';
import type {
  GlobalRilisFilter,
  RilisDatabaseState,
  RilisIndicator,
  RilisSubTab,
} from '../../types/rilisInflasi';
import { BULAN_OPTIONS } from '../../data/regions';
import { isSupabaseConfigured, type SupabaseConnectionStatus } from '../../lib/supabase';
import {
  formatShortBulanTahun,
  isKalbarOrNasionalBenchmark,
  KALBAR_PROVINCE_CODE,
} from '../../utils/rilisInflasiParser';
import {
  clearRilisDatabaseInIndexedDB,
  createEmptyRilisDatabaseState,
  fetchRilisDatabaseFromSupabase,
  loadRilisDatabaseFromIndexedDB,
  saveRilisDatabaseToIndexedDB,
  saveRilisDatabaseToSupabase,
} from '../../utils/rilisInflasiStorage';
import {
  getAvailablePeriods,
  getKalbarRegionsInDatabase,
} from '../../utils/rilisInflasiAnalytics';
import { BrsTabView } from './BrsTabView';
import { LintasWilayahTabView } from './LintasWilayahTabView';
import { PaparanKalbarTabView } from './PaparanKalbarTabView';
import {
  applyAppearanceVarsToElement,
  RilisAppearanceProvider,
  useRilisAppearance,
} from './RilisAppearanceContext';
import { RilisAppearanceModal } from './RilisAppearanceModal';

interface RilisPaparanViewProps {
  connectionStatus: SupabaseConnectionStatus;
  onOpenPusatUpload?: () => void;
}

const DEFAULT_KALBAR_REGIONS = [
  { kodeKota: KALBAR_PROVINCE_CODE, namaKota: 'PROV KALIMANTAN BARAT' },
  { kodeKota: '6106', namaKota: 'KAB KETAPANG' },
  { kodeKota: '6107', namaKota: 'KAB SINTANG' },
  { kodeKota: '6111', namaKota: 'KAB KAYONG UTARA' },
  { kodeKota: '6171', namaKota: 'KOTA PONTIANAK' },
  { kodeKota: '6172', namaKota: 'KOTA SINGKAWANG' },
];

const RilisPaparanViewInner: React.FC<RilisPaparanViewProps> = ({
  onOpenPusatUpload,
}) => {
  const scopeRef = useRef<HTMLDivElement | null>(null);
  const { config, uiFontCss, numFontCss, openCustomizer } = useRilisAppearance();
  const [dbState, setDbState] = useState<RilisDatabaseState>(createEmptyRilisDatabaseState);

  useEffect(() => {
    applyAppearanceVarsToElement(scopeRef.current, config, uiFontCss, numFontCss);
  }, [config, uiFontCss, numFontCss]);
  const [isRestoring, setIsRestoring] = useState<boolean>(true);
  const [isSyncing, setIsSyncing] = useState<boolean>(false);

  const [subTab, setSubTab] = useState<RilisSubTab>('brs');
  const [filter, setFilter] = useState<GlobalRilisFilter>({
    tahun: 2026,
    bulan: 10,
    wilayah: KALBAR_PROVINCE_CODE,
    indicator: 'YOY',
  });

  // Restore from IndexedDB + Supabase on mount
  useEffect(() => {
    let active = true;
    (async () => {
      const local = await loadRilisDatabaseFromIndexedDB();
      if (!active) return;

      let effectiveLocal: RilisDatabaseState | null = local;
      if (local && local.records.length > 0) {
        const sanitized = local.records.filter(isKalbarOrNasionalBenchmark);
        const sanitizedLocal: RilisDatabaseState =
          sanitized.length !== local.records.length
            ? {
                ...local,
                updatedAt: new Date().toISOString(),
                records: sanitized,
              }
            : local;
        if (sanitized.length !== local.records.length) {
          await saveRilisDatabaseToIndexedDB(sanitizedLocal);
        }
        effectiveLocal = sanitizedLocal;
        if (sanitizedLocal.records.length > 0) {
          setDbState(sanitizedLocal);
          const periods = getAvailablePeriods(sanitizedLocal.records);
          if (periods[0]) {
            setFilter((prev) => ({
              ...prev,
              tahun: periods[0].tahun,
              bulan: periods[0].bulan,
            }));
          }
        }
      }
      setIsRestoring(false);

      if (isSupabaseConfigured) {
        setIsSyncing(true);
        try {
          const remote = await fetchRilisDatabaseFromSupabase();
          if (!active) return;
          if (remote.status === 'FOUND') {
            const remoteSanitized = remote.state.records.filter(isKalbarOrNasionalBenchmark);
            const sanitizedRemote =
              remoteSanitized.length !== remote.state.records.length
                ? {
                    ...remote.state,
                    updatedAt: new Date().toISOString(),
                    records: remoteSanitized,
                  }
                : remote.state;

            if (remoteSanitized.length !== remote.state.records.length) {
              await saveRilisDatabaseToSupabase(sanitizedRemote);
            }

            const isRemoteNewer =
              !effectiveLocal ||
              sanitizedRemote.updatedAt > effectiveLocal.updatedAt ||
              sanitizedRemote.records.length !== effectiveLocal.records.length;
            if (isRemoteNewer) {
              setDbState(sanitizedRemote);
              await saveRilisDatabaseToIndexedDB(sanitizedRemote);
              const periods = getAvailablePeriods(sanitizedRemote.records);
              if (periods[0]) {
                setFilter((prev) => ({
                  ...prev,
                  tahun: periods[0].tahun,
                  bulan: periods[0].bulan,
                }));
              }
            }
          } else if (remote.status === 'CLEARED') {
            if (
              effectiveLocal &&
              new Date(effectiveLocal.updatedAt).getTime() <= new Date(remote.clearedAt).getTime()
            ) {
              const empty = createEmptyRilisDatabaseState();
              setDbState(empty);
              await clearRilisDatabaseInIndexedDB();
            }
          } else if (effectiveLocal && effectiveLocal.records.length > 0) {
            await saveRilisDatabaseToSupabase(effectiveLocal);
          }
        } catch {
          // Keep cached IndexedDB snapshot on transient sync errors
        } finally {
          if (active) setIsSyncing(false);
        }
      }
    })();

    return () => {
      active = false;
    };
  }, []);

  const persistState = useCallback(async (nextState: RilisDatabaseState) => {
    setDbState(nextState);
    await saveRilisDatabaseToIndexedDB(nextState);

    if (isSupabaseConfigured) {
      setIsSyncing(true);
      try {
        await saveRilisDatabaseToSupabase(nextState);
      } catch {
        // Data remains saved in IndexedDB locally
      } finally {
        setIsSyncing(false);
      }
    }
  }, []);

  const availablePeriods = useMemo(
    () => getAvailablePeriods(dbState.records),
    [dbState.records]
  );

  const kalbarRegions = useMemo(
    () => getKalbarRegionsInDatabase(dbState.records),
    [dbState.records]
  );

  const wilayahOptions = useMemo(
    () => (kalbarRegions.length > 0 ? kalbarRegions : DEFAULT_KALBAR_REGIONS),
    [kalbarRegions]
  );

  const activeWilayah = useMemo(() => {
    if (wilayahOptions.some((w) => w.kodeKota === filter.wilayah)) {
      return filter.wilayah;
    }
    return (
      wilayahOptions.find((w) => w.kodeKota === KALBAR_PROVINCE_CODE)?.kodeKota ??
      wilayahOptions[0]?.kodeKota ??
      KALBAR_PROVINCE_CODE
    );
  }, [wilayahOptions, filter.wilayah]);

  const effectiveFilter = useMemo<GlobalRilisFilter>(
    () => ({ ...filter, wilayah: activeWilayah }),
    [filter, activeWilayah]
  );

  const availableYears = useMemo(() => {
    const set = new Set<number>(availablePeriods.map((p) => p.tahun));
    if (set.size === 0) {
      set.add(2024);
      set.add(2025);
      set.add(2026);
    }
    return Array.from(set).sort((a, b) => b - a);
  }, [availablePeriods]);

  const dataStatusBadge = useMemo(() => {
    if (availablePeriods.length === 0) return 'Belum Ada Data';
    const newest = availablePeriods[0];
    return `Data s.d. ${formatShortBulanTahun(newest.tahun, newest.bulan)}`;
  }, [availablePeriods]);


  const handleSaveLockedSbhCodes = async (codes: string[]) => {
    const nextState: RilisDatabaseState = {
      ...dbState,
      updatedAt: new Date().toISOString(),
      lockedSbhCodes: codes,
    };
    await persistState(nextState);
  };

  const hasDataForActivePeriod = useMemo(
    () =>
      dbState.records.some(
        (r) => r.tahun === effectiveFilter.tahun && r.bulan === effectiveFilter.bulan
      ),
    [dbState.records, effectiveFilter.tahun, effectiveFilter.bulan]
  );

  return (
    <div
      ref={scopeRef}
      data-rilis-fit={config.columnFitMode}
      className="rilis-scope -mx-3 sm:-mx-5 -mt-4 min-h-[calc(100vh-3rem)] lg:min-h-screen bg-slate-50 flex flex-col"
    >
      {/* Thin Top Navigation Bar */}
      <div className="bg-white border-b border-slate-200 px-4 sm:px-6 h-12 flex items-center justify-between gap-4">
        <div className="flex items-center gap-5 min-w-0">
          <h1 className="text-sm font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0">
            Rilis &amp; Paparan Inflasi
          </h1>

          {/* Primary Menu: BRS | Analisis Lintas Wilayah | Paparan Angka Kalbar */}
          <nav className="hidden md:flex items-center gap-1" aria-label="Menu Rilis Inflasi">
            {(
              [
                { id: 'brs', label: 'BRS', icon: FileSpreadsheet },
                { id: 'lintas_wilayah', label: 'Analisis Lintas Wilayah', icon: Globe2 },
                { id: 'paparan', label: 'Paparan Angka Kalbar', icon: Presentation },
              ] as const
            ).map((item) => {
              const Icon = item.icon;
              const active = subTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setSubTab(item.id)}
                  className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? 'bg-slate-900 text-white font-bold'
                      : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                  }`}
                >
                  <Icon className={`h-3.5 w-3.5 ${active ? 'text-slate-300' : 'text-slate-400'}`} />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>
        </div>

        {/* Right: Single Compact Kelola Database Button + Latest Period Dot Status */}
        <div className="flex items-center gap-3 shrink-0">
          <span className="hidden sm:inline-flex items-center gap-1.5 text-[11px] font-semibold font-mono tabular-nums text-slate-600 whitespace-nowrap">
            {isSyncing ? (
              <Loader2 className="h-3 w-3 animate-spin text-sky-700" />
            ) : (
              <span className={availablePeriods.length > 0 ? 'text-emerald-600' : 'text-slate-400'}>
                {availablePeriods.length > 0 ? '●' : '○'}
              </span>
            )}
            <span>{dataStatusBadge}</span>
          </span>

          <button
            type="button"
            onClick={() => openCustomizer('font')}
            className="h-8 inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 text-xs font-bold text-slate-800 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
          >
            <Sliders className="h-3.5 w-3.5 text-slate-600" />
            <span>Tampilan &amp; Font</span>
          </button>
        </div>
      </div>

      {/* Mobile Primary Menu Strip */}
      <div className="md:hidden bg-white border-b border-slate-200 px-4 py-2 flex items-center gap-1.5 overflow-x-auto">
        {(
          [
            { id: 'brs', label: 'BRS' },
            { id: 'lintas_wilayah', label: 'Analisis Lintas Wilayah' },
            { id: 'paparan', label: 'Paparan Angka Kalbar' },
          ] as const
        ).map((item) => (
          <button
            key={`mob-${item.id}`}
            type="button"
            onClick={() => setSubTab(item.id)}
            className={`rounded-lg px-3 py-1.5 text-xs font-bold whitespace-nowrap shrink-0 ${
              subTab === item.id
                ? 'bg-slate-900 text-white'
                : 'bg-slate-100 text-slate-600 hover:text-slate-900'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {/* Thin 1-Row Global Filter Toolbar: [Tahun] [Bulan] [Wilayah] + [MtM | YoY] */}
      <div className="bg-white border-b border-slate-200 px-6 py-2.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-1.5">
            <label htmlFor="rilis-tahun" className="text-xs font-medium text-slate-500">
              Tahun
            </label>
            <select
              id="rilis-tahun"
              value={effectiveFilter.tahun}
              onChange={(e) =>
                setFilter((prev) => ({ ...prev, tahun: Number(e.target.value) }))
              }
              className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-mono font-semibold text-slate-900 focus:border-slate-900 focus:bg-white focus:outline-none"
            >
              {availableYears.map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-1.5">
            <label htmlFor="rilis-bulan" className="text-xs font-medium text-slate-500">
              Bulan
            </label>
            <select
              id="rilis-bulan"
              value={effectiveFilter.bulan}
              onChange={(e) =>
                setFilter((prev) => ({ ...prev, bulan: Number(e.target.value) }))
              }
              className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-semibold text-slate-900 focus:border-slate-900 focus:bg-white focus:outline-none"
            >
              {BULAN_OPTIONS.map((b) => (
                <option key={b.value} value={b.value}>
                  {b.label}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-1.5">
            <label htmlFor="rilis-wilayah" className="text-xs font-medium text-slate-500">
              Wilayah
            </label>
            <select
              id="rilis-wilayah"
              value={activeWilayah}
              onChange={(e) =>
                setFilter((prev) => ({ ...prev, wilayah: e.target.value }))
              }
              className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-semibold text-slate-900 focus:border-slate-900 focus:bg-white focus:outline-none max-w-[230px]"
            >
              {wilayahOptions.map((w) => (
                <option key={w.kodeKota} value={w.kodeKota}>
                  {w.kodeKota === KALBAR_PROVINCE_CODE ? '6100' : w.kodeKota} — {w.namaKota}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Dropdown Indikator [MtM | YoY] */}
        <div className="flex items-center gap-1.5 shrink-0">
          <label htmlFor="rilis-indikator" className="text-xs font-medium text-slate-500">
            Indikator
          </label>
          <select
            id="rilis-indikator"
            value={effectiveFilter.indicator}
            onChange={(e) =>
              setFilter((prev) => ({
                ...prev,
                indicator: e.target.value as RilisIndicator,
              }))
            }
            className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-bold text-slate-900 focus:border-slate-900 focus:bg-white focus:outline-none"
          >
            <option value="MOM">MtM (Bulanan)</option>
            <option value="YOY">YoY (Tahunan)</option>
          </select>
        </div>
      </div>

      {/* Main Content Area with Generous Whitespace (p-6) */}
      <div className="flex-1 p-6">
        {isRestoring ? (
          <div className="rounded-xl border border-slate-200 bg-white p-14 flex flex-col items-center justify-center gap-3 text-xs text-slate-600">
            <Loader2 className="h-6 w-6 animate-spin text-sky-700" />
            <span>Memulihkan database Rilis &amp; Paparan Inflasi...</span>
          </div>
        ) : dbState.records.length === 0 ? (
          <div className="rounded-xl border border-slate-200 bg-white p-12 text-center space-y-4">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-slate-100 text-slate-500">
              <BarChart3 className="h-6 w-6" />
            </div>
            <div className="space-y-1.5">
              <h2 className="text-base font-bold text-slate-900">
                Belum Ada Data Rilis Inflasi
              </h2>
              <p className="text-xs text-slate-500 max-w-md mx-auto leading-relaxed">
                Unggah file <strong>LK Gabungan</strong> atau <strong>Rilis Bulanan BPS</strong> melalui menu{' '}
                <strong>Pusat Upload → LK BRS / Rilis &amp; Paparan</strong> untuk mulai bekerja.
              </p>
            </div>
            {onOpenPusatUpload && (
              <div>
                <button
                  type="button"
                  onClick={onOpenPusatUpload}
                  className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-xs font-bold text-white hover:bg-slate-800 transition-colors"
                >
                  <UploadCloud className="h-3.5 w-3.5" />
                  <span>Buka Pusat Upload</span>
                </button>
              </div>
            )}
          </div>
        ) : !hasDataForActivePeriod && subTab !== 'paparan' ? (
          <div className="rounded-xl border border-slate-200 bg-white p-10 text-center space-y-3">
            <div className="text-sm font-bold text-slate-900">
              Periode {BULAN_OPTIONS.find((b) => b.value === effectiveFilter.bulan)?.label}{' '}
              {effectiveFilter.tahun} belum tersedia di database
            </div>
            <p className="text-xs text-slate-500">
              Pilih periode yang sudah tersedia di bawah ini atau unggah rilis bulan tersebut lewat menu Pusat Upload.
            </p>
            {availablePeriods.length > 0 && (
              <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                {availablePeriods.slice(0, 6).map((p) => (
                  <button
                    key={`jump-${p.tahun}-${p.bulan}`}
                    type="button"
                    onClick={() =>
                      setFilter((prev) => ({ ...prev, tahun: p.tahun, bulan: p.bulan }))
                    }
                    className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    Buka {p.label}
                  </button>
                ))}
              </div>
            )}
          </div>
        ) : (
          <>
            {subTab === 'brs' && (
              <BrsTabView records={dbState.records} filter={effectiveFilter} />
            )}
            {subTab === 'lintas_wilayah' && (
              <LintasWilayahTabView
                records={dbState.records}
                filter={effectiveFilter}
                lockedSbhCodes={dbState.lockedSbhCodes}
                onSaveLockedSbhCodes={handleSaveLockedSbhCodes}
              />
            )}
            {subTab === 'paparan' && (
              <PaparanKalbarTabView records={dbState.records} filter={effectiveFilter} />
            )}
          </>
        )}
      </div>

      <RilisAppearanceModal />
    </div>
  );
};

export const RilisPaparanView: React.FC<RilisPaparanViewProps> = (props) => (
  <RilisAppearanceProvider>
    <RilisPaparanViewInner {...props} />
  </RilisAppearanceProvider>
);
