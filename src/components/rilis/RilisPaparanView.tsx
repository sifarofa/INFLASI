import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  BarChart3,
  Database,
  FileSpreadsheet,
  Globe2,
  Loader2,
  Presentation,
} from 'lucide-react';
import type {
  GlobalRilisFilter,
  ParsedSheetPreview,
  RilisDatabaseState,
  RilisIndicator,
  RilisSubTab,
  RilisUploadLogItem,
  RilisUploadMode,
} from '../../types/rilisInflasi';
import { BULAN_OPTIONS } from '../../data/regions';
import { isSupabaseConfigured, type SupabaseConnectionStatus } from '../../lib/supabase';
import {
  formatShortBulanTahun,
  inferRilisUploadMode,
  inspectRilisFiles,
  isKalbarOrNasionalBenchmark,
  KALBAR_PROVINCE_CODE,
  mergeRilisRecords,
  parseSheetsWithMapping,
} from '../../utils/rilisInflasiParser';
import {
  clearRilisDatabaseInIndexedDB,
  clearRilisDatabaseInSupabase,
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
import { KelolaDataModal } from './KelolaDataModal';
import { ColumnMapperModal } from './ColumnMapperModal';
import { BrsTabView } from './BrsTabView';
import { LintasWilayahTabView } from './LintasWilayahTabView';
import { PaparanKalbarTabView } from './PaparanKalbarTabView';

interface RilisPaparanViewProps {
  connectionStatus: SupabaseConnectionStatus;
}

const SAMPLE_BPS_PUSAT_URL = '/assets/aistudio/Angka_Sementara_26_Oktober__2026_new_a98b1d8c.csv';
const SAMPLE_LK_GABUNGAN_URL = '/assets/aistudio/LK_Gabungan_6100_472a956f.csv';
const SAMPLE_LK_BULANAN_URL = '/assets/aistudio/LK_Bulanan_6100_f97d476f.csv';

const DEFAULT_KALBAR_REGIONS = [
  { kodeKota: KALBAR_PROVINCE_CODE, namaKota: 'PROV KALIMANTAN BARAT' },
  { kodeKota: '6106', namaKota: 'KAB KETAPANG' },
  { kodeKota: '6107', namaKota: 'KAB SINTANG' },
  { kodeKota: '6111', namaKota: 'KAB KAYONG UTARA' },
  { kodeKota: '6171', namaKota: 'KOTA PONTIANAK' },
  { kodeKota: '6172', namaKota: 'KOTA SINGKAWANG' },
];

export const RilisPaparanView: React.FC<RilisPaparanViewProps> = ({
  connectionStatus,
}) => {
  const [dbState, setDbState] = useState<RilisDatabaseState>(createEmptyRilisDatabaseState);
  const [isRestoring, setIsRestoring] = useState<boolean>(true);
  const [isSyncing, setIsSyncing] = useState<boolean>(false);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [kelolaOpen, setKelolaOpen] = useState<boolean>(false);

  const [subTab, setSubTab] = useState<RilisSubTab>('brs');
  const [filter, setFilter] = useState<GlobalRilisFilter>({
    tahun: 2026,
    bulan: 10,
    wilayah: KALBAR_PROVINCE_CODE,
    indicator: 'YOY',
  });

  // Fallback Column Mapper Modal State (only if an unmapped custom Excel is uploaded)
  const [mapperSession, setMapperSession] = useState<{
    mode: RilisUploadMode;
    previews: ParsedSheetPreview[];
  } | null>(null);
  const [isImporting, setIsImporting] = useState<boolean>(false);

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
        setSyncError(null);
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
        } catch (err) {
          if (active) {
            setSyncError(
              err instanceof Error ? err.message : 'Gagal menyinkronkan database Rilis.'
            );
          }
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
      setSyncError(null);
      try {
        await saveRilisDatabaseToSupabase(nextState);
      } catch (err) {
        setSyncError(
          err instanceof Error
            ? err.message
            : 'Gagal menyimpan snapshot ke Supabase (tersimpan di IndexedDB lokal).'
        );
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
    const oldest = availablePeriods[availablePeriods.length - 1];
    const minStr = formatShortBulanTahun(oldest.tahun, oldest.bulan);
    const maxStr = formatShortBulanTahun(newest.tahun, newest.bulan);
    return minStr === maxStr ? `Data: ${maxStr}` : `Data: ${minStr} – ${maxStr}`;
  }, [availablePeriods]);

  const commitImportedRecords = useCallback(
    async (
      incoming: ReturnType<typeof parseSheetsWithMapping>,
      mode: RilisUploadMode,
      fileNames: string[]
    ) => {
      if (incoming.length === 0) {
        throw new Error(
          'Tidak ditemukan baris data Provinsi Kalimantan Barat (6100) atau Kab/Kota Kalbar (61xx) pada file tersebut.'
        );
      }

      const { merged, insertedCount, overwrittenCount, periodsCovered } = mergeRilisRecords(
        dbState.records,
        incoming
      );

      const logItem: RilisUploadLogItem = {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        uploadedAt: new Date().toISOString(),
        mode,
        fileNames,
        totalRowsImported: incoming.length,
        insertedCount,
        overwrittenCount,
        periodsCovered,
      };

      const nextState: RilisDatabaseState = {
        ...dbState,
        updatedAt: new Date().toISOString(),
        records: merged,
        uploadLogs: [logItem, ...dbState.uploadLogs].slice(0, 30),
      };

      await persistState(nextState);

      const latestPeriod = periodsCovered[periodsCovered.length - 1];
      if (latestPeriod) {
        const [y, m] = latestPeriod.split('-').map(Number);
        if (y && m) {
          setFilter((prev) => ({ ...prev, tahun: y, bulan: m }));
        }
      }

      return {
        totalRows: incoming.length,
        insertedCount,
        overwrittenCount,
        mode,
        periodsCovered,
      };
    },
    [dbState, persistState]
  );

  const handleAutoImportPreviews = async (previews: ParsedSheetPreview[]) => {
    const incoming = parseSheetsWithMapping(previews);
    const mode = inferRilisUploadMode(previews, incoming);
    const uniqueFiles = Array.from(new Set(previews.map((p) => p.fileName)));
    return commitImportedRecords(incoming, mode, uniqueFiles);
  };

  const handleConfirmManualMapping = async () => {
    if (!mapperSession) return;
    setIsImporting(true);
    try {
      const incoming = parseSheetsWithMapping(mapperSession.previews);
      const uniqueFiles = Array.from(new Set(mapperSession.previews.map((p) => p.fileName)));
      await commitImportedRecords(incoming, mapperSession.mode, uniqueFiles);
      setMapperSession(null);
    } finally {
      setIsImporting(false);
    }
  };

  const handleLoadSampleDataset = async (kind: 'ALL_SAMPLES' | 'BPS_PUSAT_OKT2026') => {
    const items: Array<{ text: string; fileName: string }> = [];

    if (kind === 'BPS_PUSAT_OKT2026' || kind === 'ALL_SAMPLES') {
      const resPusat = await fetch(SAMPLE_BPS_PUSAT_URL);
      if (!resPusat.ok) throw new Error('Gagal mengunduh berkas sampel BPS Pusat Okt 2026.');
      items.push({
        text: await resPusat.text(),
        fileName: 'Angka_Sementara_BPS_Pusat_Okt_2026.csv',
      });
    }

    if (kind === 'ALL_SAMPLES') {
      const [resGab, resBul] = await Promise.all([
        fetch(SAMPLE_LK_GABUNGAN_URL),
        fetch(SAMPLE_LK_BULANAN_URL),
      ]);
      if (resGab.ok) {
        items.push({
          text: await resGab.text(),
          fileName: 'LK_Gabungan_6100.csv',
        });
      }
      if (resBul.ok) {
        items.push({
          text: await resBul.text(),
          fileName: 'LK_Bulanan_6100.csv',
        });
      }
    }

    const previews = await inspectRilisFiles(items);
    const incoming = parseSheetsWithMapping(previews);
    await commitImportedRecords(
      incoming,
      kind === 'BPS_PUSAT_OKT2026' ? 'BULANAN' : 'BASELINE',
      items.map((i) => i.fileName)
    );
  };

  const handleDeletePeriod = async (tahun: number, bulan: number) => {
    const remaining = dbState.records.filter(
      (r) => !(r.tahun === tahun && r.bulan === bulan)
    );
    const nextState: RilisDatabaseState = {
      ...dbState,
      updatedAt: new Date().toISOString(),
      records: remaining,
    };
    await persistState(nextState);
    const nextPeriods = getAvailablePeriods(remaining);
    if (nextPeriods[0]) {
      setFilter((prev) => ({
        ...prev,
        tahun: nextPeriods[0].tahun,
        bulan: nextPeriods[0].bulan,
      }));
    }
  };

  const handleRestoreBackupJson = async (restored: RilisDatabaseState) => {
    await persistState(restored);
    const periods = getAvailablePeriods(restored.records);
    if (periods[0]) {
      setFilter((prev) => ({
        ...prev,
        tahun: periods[0].tahun,
        bulan: periods[0].bulan,
      }));
    }
  };

  const handleClearDatabase = async () => {
    const empty = createEmptyRilisDatabaseState();
    setDbState(empty);
    await clearRilisDatabaseInIndexedDB();
    if (isSupabaseConfigured) {
      setIsSyncing(true);
      try {
        await clearRilisDatabaseInSupabase();
      } catch (err) {
        setSyncError(err instanceof Error ? err.message : 'Gagal membersihkan Supabase.');
      } finally {
        setIsSyncing(false);
      }
    }
  };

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
    <div className="-mx-3 sm:-mx-5 -mt-5 min-h-[calc(100vh-3.5rem)] bg-slate-50 flex flex-col">
      {/* Thin Top Navigation Bar (h-14) */}
      <div className="bg-white border-b border-slate-200 px-4 sm:px-6 h-14 flex items-center justify-between gap-4">
        <div className="flex items-center gap-6 min-w-0">
          <h1 className="text-sm sm:text-base font-extrabold tracking-tight text-slate-900 whitespace-nowrap shrink-0">
            Monitoring Inflasi IHK Kalbar (6100)
          </h1>

          {/* Primary Menu: BRS | Lintas Wilayah | Paparan Kalbar */}
          <nav className="hidden md:flex items-center gap-1" aria-label="Menu Rilis Inflasi">
            {(
              [
                { id: 'brs', label: 'BRS', icon: FileSpreadsheet },
                { id: 'lintas_wilayah', label: 'Lintas Wilayah', icon: Globe2 },
                { id: 'paparan', label: 'Paparan Kalbar', icon: Presentation },
              ] as const
            ).map((item) => {
              const Icon = item.icon;
              const active = subTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setSubTab(item.id)}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? 'bg-slate-900 text-white'
                      : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                  }`}
                >
                  <Icon className={`h-3.5 w-3.5 ${active ? 'text-sky-300' : 'text-slate-400'}`} />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>
        </div>

        {/* Right: Single Compact Kelola Data Button + Small Data Status Badge */}
        <div className="flex items-center gap-2.5 shrink-0">
          <span
            className={`hidden sm:inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-semibold font-mono tabular-nums whitespace-nowrap ${
              availablePeriods.length > 0
                ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                : 'border-slate-200 bg-slate-100 text-slate-500'
            }`}
          >
            {isSyncing && <Loader2 className="h-3 w-3 animate-spin text-sky-700" />}
            <span>{dataStatusBadge}</span>
          </span>

          <button
            type="button"
            onClick={() => setKelolaOpen(true)}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 py-1.5 text-xs font-bold text-slate-900 shadow-xs hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
          >
            <Database className="h-3.5 w-3.5 text-sky-700" />
            <span>Kelola Data</span>
          </button>
        </div>
      </div>

      {/* Mobile Primary Menu Strip */}
      <div className="md:hidden bg-white border-b border-slate-200 px-4 py-2 flex items-center gap-1.5 overflow-x-auto">
        {(
          [
            { id: 'brs', label: 'BRS' },
            { id: 'lintas_wilayah', label: 'Lintas Wilayah' },
            { id: 'paparan', label: 'Paparan Kalbar' },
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

      {/* 1-Row Global Filter Toolbar: [Tahun ▼] [Bulan ▼] [Wilayah ▼] + [MtM | YoY] */}
      <div className="bg-white border-b border-slate-200 px-4 sm:px-6 py-2.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center gap-1.5">
            <label htmlFor="rilis-tahun" className="text-xs font-semibold text-slate-500">
              Tahun
            </label>
            <select
              id="rilis-tahun"
              value={effectiveFilter.tahun}
              onChange={(e) =>
                setFilter((prev) => ({ ...prev, tahun: Number(e.target.value) }))
              }
              className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-mono font-bold text-slate-900 focus:border-slate-900 focus:bg-white focus:outline-none"
            >
              {availableYears.map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-1.5">
            <label htmlFor="rilis-bulan" className="text-xs font-semibold text-slate-500">
              Bulan
            </label>
            <select
              id="rilis-bulan"
              value={effectiveFilter.bulan}
              onChange={(e) =>
                setFilter((prev) => ({ ...prev, bulan: Number(e.target.value) }))
              }
              className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-bold text-slate-900 focus:border-slate-900 focus:bg-white focus:outline-none"
            >
              {BULAN_OPTIONS.map((b) => (
                <option key={b.value} value={b.value}>
                  {b.label}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-1.5">
            <label htmlFor="rilis-wilayah" className="text-xs font-semibold text-slate-500">
              Wilayah
            </label>
            <select
              id="rilis-wilayah"
              value={activeWilayah}
              onChange={(e) =>
                setFilter((prev) => ({ ...prev, wilayah: e.target.value }))
              }
              className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-bold text-slate-900 focus:border-slate-900 focus:bg-white focus:outline-none max-w-[230px]"
            >
              {wilayahOptions.map((w) => (
                <option key={w.kodeKota} value={w.kodeKota}>
                  {w.kodeKota === KALBAR_PROVINCE_CODE ? '6100' : w.kodeKota} — {w.namaKota}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Segmented Switch [MtM | YoY] */}
        <div
          className="inline-flex items-center rounded-lg bg-slate-100 p-1 shrink-0"
          role="group"
          aria-label="Indikator Inflasi"
        >
          {(['MOM', 'YOY'] as RilisIndicator[]).map((ind) => (
            <button
              key={ind}
              type="button"
              onClick={() => setFilter((prev) => ({ ...prev, indicator: ind }))}
              className={`rounded-md px-3.5 py-1 text-xs font-bold transition-colors whitespace-nowrap ${
                effectiveFilter.indicator === ind
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {ind === 'MOM' ? 'MtM' : 'YoY'}
            </button>
          ))}
        </div>
      </div>

      {/* Main Content Area */}
      <div className="flex-1 px-4 sm:px-6 py-5">
        {isRestoring ? (
          <div className="rounded-xl border border-slate-200 bg-white p-14 shadow-xs flex flex-col items-center justify-center gap-3 text-xs text-slate-600">
            <Loader2 className="h-6 w-6 animate-spin text-sky-700" />
            <span>Memulihkan database Rilis &amp; Paparan Inflasi...</span>
          </div>
        ) : dbState.records.length === 0 ? (
          <div className="rounded-xl border border-slate-200 bg-white p-12 shadow-xs text-center space-y-4">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-slate-100 text-slate-500">
              <BarChart3 className="h-6 w-6" />
            </div>
            <div className="space-y-1.5">
              <h2 className="text-base font-bold text-slate-900">
                Belum Ada Data Rilis Inflasi
              </h2>
              <p className="text-xs text-slate-500 max-w-md mx-auto leading-relaxed">
                Unggah file <strong>LK Gabungan</strong> atau <strong>Rilis Bulanan BPS</strong> melalui tombol{' '}
                <strong>Kelola Data</strong> di pojok kanan atas untuk mulai menampilkan BRS, Lintas Wilayah, dan Paparan Kalbar.
              </p>
            </div>
            <div>
              <button
                type="button"
                onClick={() => setKelolaOpen(true)}
                className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-xs font-bold text-white hover:bg-slate-800 transition-colors"
              >
                <Database className="h-3.5 w-3.5" />
                <span>Buka Kelola Data</span>
              </button>
            </div>
          </div>
        ) : !hasDataForActivePeriod && subTab !== 'paparan' ? (
          <div className="rounded-xl border border-amber-200 bg-white p-8 shadow-xs text-center space-y-3">
            <div className="text-sm font-bold text-slate-900">
              Periode {BULAN_OPTIONS.find((b) => b.value === effectiveFilter.bulan)?.label}{' '}
              {effectiveFilter.tahun} belum tersedia di database
            </div>
            <p className="text-xs text-slate-500">
              Pilih periode yang sudah tersedia di bawah ini atau unggah rilis bulan tersebut lewat Kelola Data.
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
                    className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-bold text-slate-800 hover:bg-slate-100"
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

      {/* Zero-Friction Kelola Data Modal */}
      <KelolaDataModal
        isOpen={kelolaOpen}
        dbState={dbState}
        connectionStatus={connectionStatus}
        isSyncing={isSyncing}
        syncError={syncError}
        onClose={() => setKelolaOpen(false)}
        onAutoImportPreviews={handleAutoImportPreviews}
        onOpenManualMapper={(mode, previews) => setMapperSession({ mode, previews })}
        onLoadSampleDataset={handleLoadSampleDataset}
        onDeletePeriod={handleDeletePeriod}
        onRestoreBackupJson={handleRestoreBackupJson}
        onClearDatabase={handleClearDatabase}
      />

      {/* Optional Fallback Column Mapper Modal */}
      {mapperSession && (
        <ColumnMapperModal
          mode={mapperSession.mode}
          previews={mapperSession.previews}
          isProcessing={isImporting}
          onUpdatePreviews={(next) =>
            setMapperSession((prev) => (prev ? { ...prev, previews: next } : null))
          }
          onConfirmImport={handleConfirmManualMapping}
          onCancel={() => setMapperSession(null)}
        />
      )}
    </div>
  );
};
