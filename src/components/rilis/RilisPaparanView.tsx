import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  BarChart3,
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
  computeCoverageMatrix,
  inspectRilisFiles,
  isKalbarRilisRegion,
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
import { getAvailablePeriods } from '../../utils/rilisInflasiAnalytics';
import { DatabaseManagerPanel } from './DatabaseManagerPanel';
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

export const RilisPaparanView: React.FC<RilisPaparanViewProps> = ({
  connectionStatus,
}) => {
  const [dbState, setDbState] = useState<RilisDatabaseState>(createEmptyRilisDatabaseState);
  const [isRestoring, setIsRestoring] = useState<boolean>(true);
  const [isSyncing, setIsSyncing] = useState<boolean>(false);
  const [syncError, setSyncError] = useState<string | null>(null);

  const [subTab, setSubTab] = useState<RilisSubTab>('brs');
  const [filter, setFilter] = useState<GlobalRilisFilter>({
    tahun: 2026,
    bulan: 10,
    indicator: 'YOY',
  });

  // Column Mapper Modal State
  const [mapperSession, setMapperSession] = useState<{
    mode: RilisUploadMode;
    previews: ParsedSheetPreview[];
  } | null>(null);
  const [isImporting, setIsImporting] = useState<boolean>(false);
  const [importNotice, setImportNotice] = useState<string | null>(null);

  // Restore from IndexedDB + Supabase on mount
  useEffect(() => {
    let active = true;
    (async () => {
      const local = await loadRilisDatabaseFromIndexedDB();
      if (!active) return;

      let effectiveLocal: RilisDatabaseState | null = local;
      if (local && local.records.length > 0) {
        const kalbarOnly = local.records.filter(isKalbarRilisRegion);
        const sanitizedLocal: RilisDatabaseState =
          kalbarOnly.length !== local.records.length
            ? {
                ...local,
                updatedAt: new Date().toISOString(),
                records: kalbarOnly,
              }
            : local;
        if (kalbarOnly.length !== local.records.length) {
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
            const remoteKalbar = remote.state.records.filter(isKalbarRilisRegion);
            const sanitizedRemote =
              remoteKalbar.length !== remote.state.records.length
                ? {
                    ...remote.state,
                    updatedAt: new Date().toISOString(),
                    records: remoteKalbar,
                  }
                : remote.state;

            if (remoteKalbar.length !== remote.state.records.length) {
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

  const coverage = useMemo(
    () => computeCoverageMatrix(dbState.records),
    [dbState.records]
  );

  const availablePeriods = useMemo(
    () => getAvailablePeriods(dbState.records),
    [dbState.records]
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

  const handleConfirmImport = async () => {
    if (!mapperSession) return;
    setIsImporting(true);
    setImportNotice(null);
    try {
      const incoming = parseSheetsWithMapping(mapperSession.previews);
      if (incoming.length === 0) {
        throw new Error(
          'Tidak ditemukan baris data Provinsi Kalimantan Barat (61 / 61xx) setelah pemetaan kolom diterapkan.'
        );
      }
      const { merged, insertedCount, overwrittenCount, periodsCovered } = mergeRilisRecords(
        dbState.records,
        incoming
      );

      const uniqueFiles = Array.from(
        new Set(mapperSession.previews.map((p) => p.fileName))
      );
      const logItem: RilisUploadLogItem = {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        uploadedAt: new Date().toISOString(),
        mode: mapperSession.mode,
        fileNames: uniqueFiles,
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

      setImportNotice(
        `Berhasil mengimpor ${incoming.length.toLocaleString('id-ID')} baris (${insertedCount.toLocaleString(
          'id-ID'
        )} baru, ${overwrittenCount.toLocaleString('id-ID')} diperbarui/ditimpa).`
      );
      setMapperSession(null);
    } finally {
      setIsImporting(false);
    }
  };

  const handleLoadSampleDataset = async (kind: 'ALL_SAMPLES' | 'BPS_PUSAT_OKT2026') => {
    setImportNotice(null);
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
    const { merged, insertedCount, overwrittenCount, periodsCovered } = mergeRilisRecords(
      dbState.records,
      incoming
    );

    const logItem: RilisUploadLogItem = {
      id: `${Date.now()}-sample`,
      uploadedAt: new Date().toISOString(),
      mode: kind === 'BPS_PUSAT_OKT2026' ? 'BULANAN' : 'BASELINE',
      fileNames: items.map((i) => i.fileName),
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
    const latest = getAvailablePeriods(merged)[0];
    if (latest) {
      setFilter((prev) => ({ ...prev, tahun: latest.tahun, bulan: latest.bulan }));
    }
    setImportNotice(
      `Sampel berhasil dimuat: ${incoming.length.toLocaleString('id-ID')} baris diproses (${insertedCount.toLocaleString(
        'id-ID'
      )} baru, ${overwrittenCount.toLocaleString('id-ID')} diperbarui).`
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
    setImportNotice(null);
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
        (r) => r.tahun === filter.tahun && r.bulan === filter.bulan
      ),
    [dbState.records, filter.tahun, filter.bulan]
  );

  return (
    <div className="space-y-5">
      {/* Page Title */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-extrabold tracking-tight text-slate-900">
            Rilis & Paparan Inflasi
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Pusat data LK Gabungan & Rilis Bulanan BPS untuk Berita Resmi Statistik (BRS), Analisis Lintas Wilayah, dan Paparan Angka Kalbar.
          </p>
        </div>
      </div>

      {/* 1. Panel Kelola Database Inflasi */}
      <DatabaseManagerPanel
        dbState={dbState}
        coverage={coverage}
        connectionStatus={connectionStatus}
        isSyncing={isSyncing}
        syncError={syncError}
        onStartMapping={(mode, previews) => setMapperSession({ mode, previews })}
        onLoadSampleDataset={handleLoadSampleDataset}
        onDeletePeriod={handleDeletePeriod}
        onClearDatabase={handleClearDatabase}
      />

      {importNotice && (
        <div className="rounded-md border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-medium text-emerald-900 flex items-center justify-between gap-2">
          <span>{importNotice}</span>
          <button
            type="button"
            onClick={() => setImportNotice(null)}
            className="text-emerald-700 hover:text-emerald-900 font-bold"
          >
            ×
          </button>
        </div>
      )}

      {/* Global Filter Bar (Tahun, Bulan, Switch MtM / YoY) + Sub-Menu Tabs */}
      <div className="rounded-lg border border-slate-200 bg-white p-3.5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          {/* Sub-Menu Tabs */}
          <div className="inline-flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 p-1">
            <button
              type="button"
              onClick={() => setSubTab('brs')}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-bold transition-colors whitespace-nowrap ${
                subTab === 'brs'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <FileSpreadsheet className="h-3.5 w-3.5 text-sky-700" />
              <span>BRS (Berita Resmi Statistik)</span>
            </button>
            <button
              type="button"
              onClick={() => setSubTab('lintas_wilayah')}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-bold transition-colors whitespace-nowrap ${
                subTab === 'lintas_wilayah'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Globe2 className="h-3.5 w-3.5 text-sky-700" />
              <span>Analisis Lintas Wilayah</span>
            </button>
            <button
              type="button"
              onClick={() => setSubTab('paparan')}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-bold transition-colors whitespace-nowrap ${
                subTab === 'paparan'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Presentation className="h-3.5 w-3.5 text-sky-700" />
              <span>Paparan Angka Kalbar</span>
            </button>
          </div>

          {/* Global Filter Controls: Tahun, Bulan, Switch MtM / YoY */}
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="flex items-center gap-1.5">
              <label htmlFor="rilis-tahun" className="text-xs font-semibold text-slate-600">
                Tahun:
              </label>
              <select
                id="rilis-tahun"
                value={filter.tahun}
                onChange={(e) =>
                  setFilter((prev) => ({ ...prev, tahun: Number(e.target.value) }))
                }
                className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-mono font-bold text-slate-900 focus:border-slate-900 focus:outline-none"
              >
                {availableYears.map((y) => (
                  <option key={y} value={y}>
                    {y}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex items-center gap-1.5">
              <label htmlFor="rilis-bulan" className="text-xs font-semibold text-slate-600">
                Bulan:
              </label>
              <select
                id="rilis-bulan"
                value={filter.bulan}
                onChange={(e) =>
                  setFilter((prev) => ({ ...prev, bulan: Number(e.target.value) }))
                }
                className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-bold text-slate-900 focus:border-slate-900 focus:outline-none"
              >
                {BULAN_OPTIONS.map((b) => (
                  <option key={b.value} value={b.value}>
                    {b.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="inline-flex items-center rounded-lg bg-slate-100 p-1" role="group" aria-label="Indikator Global">
              {(['MOM', 'YOY'] as RilisIndicator[]).map((ind) => (
                <button
                  key={ind}
                  type="button"
                  onClick={() => setFilter((prev) => ({ ...prev, indicator: ind }))}
                  className={`rounded-md px-3 py-1 text-xs font-bold transition-colors whitespace-nowrap ${
                    filter.indicator === ind
                      ? 'bg-sky-700 text-white shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {ind === 'MOM' ? 'MtM (Bulan ke Bulan)' : 'YoY (Tahun ke Tahun)'}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Quick Period Chips from DB */}
        {availablePeriods.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-slate-100 text-xs">
            <span className="text-slate-500 font-medium mr-1">Periode di Database:</span>
            {availablePeriods.slice(0, 14).map((p) => {
              const active = p.tahun === filter.tahun && p.bulan === filter.bulan;
              return (
                <button
                  key={`qf-${p.tahun}-${p.bulan}`}
                  type="button"
                  onClick={() =>
                    setFilter((prev) => ({ ...prev, tahun: p.tahun, bulan: p.bulan }))
                  }
                  className={`rounded px-2 py-0.5 text-[11px] font-semibold transition-colors ${
                    active
                      ? 'bg-sky-700 text-white'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  {p.label}
                </button>
              );
            })}
            {availablePeriods.length > 14 && (
              <span className="text-[11px] text-slate-400">
                +{availablePeriods.length - 14} periode lainnya (pilih via Tahun & Bulan)
              </span>
            )}
          </div>
        )}
      </div>

      {/* Main Content Area */}
      {isRestoring ? (
        <div className="rounded-lg border border-slate-200 bg-white p-12 flex flex-col items-center justify-center gap-3 text-xs text-slate-600">
          <Loader2 className="h-6 w-6 animate-spin text-sky-700" />
          <span>Memulihkan database Rilis & Paparan Inflasi...</span>
        </div>
      ) : dbState.records.length === 0 ? (
        <div className="rounded-lg border border-slate-200 bg-white p-10 text-center space-y-3">
          <BarChart3 className="h-8 w-8 text-slate-400 mx-auto" />
          <div className="text-sm font-bold text-slate-900">
            Database Rilis & Paparan Inflasi Masih Kosong
          </div>
          <p className="text-xs text-slate-600 max-w-lg mx-auto leading-relaxed">
            Gunakan panel <strong>Kelola Database Inflasi</strong> di atas untuk mengunggah file{' '}
            <strong>LK Gabungan (Jan 2024 – Okt 2026)</strong>, file{' '}
            <strong>Rilis Bulanan BPS Pusat</strong> (otomatis disaring khusus Prov. Kalbar & Kab/Kota di Kalbar), atau klik tombol{' '}
            <strong>Muat Rilis BPS Pusat Okt 2026 (Filter Kalbar)</strong> untuk mencoba langsung seluruh tabel BRS, Lintas Wilayah, dan Paparan Kalbar.
          </p>
        </div>
      ) : !hasDataForActivePeriod && subTab !== 'paparan' ? (
        <div className="rounded-lg border border-amber-200 bg-amber-50 p-6 text-center space-y-3">
          <div className="text-xs font-bold text-amber-950">
            Periode {BULAN_OPTIONS.find((b) => b.value === filter.bulan)?.label} {filter.tahun} belum tersedia di database.
          </div>
          {availablePeriods.length > 0 && (
            <div className="flex flex-wrap items-center justify-center gap-2">
              {availablePeriods.slice(0, 6).map((p) => (
                <button
                  key={`jump-${p.tahun}-${p.bulan}`}
                  type="button"
                  onClick={() =>
                    setFilter((prev) => ({ ...prev, tahun: p.tahun, bulan: p.bulan }))
                  }
                  className="rounded-md bg-amber-900 px-3 py-1.5 text-xs font-bold text-white hover:bg-amber-950"
                >
                  Buka {p.label}
                </button>
              ))}
            </div>
          )}
        </div>
      ) : (
        <>
          {subTab === 'brs' && <BrsTabView records={dbState.records} filter={filter} />}
          {subTab === 'lintas_wilayah' && (
            <LintasWilayahTabView
              records={dbState.records}
              filter={filter}
              lockedSbhCodes={dbState.lockedSbhCodes}
              onSaveLockedSbhCodes={handleSaveLockedSbhCodes}
            />
          )}
          {subTab === 'paparan' && (
            <PaparanKalbarTabView records={dbState.records} filter={filter} />
          )}
        </>
      )}

      {/* Column Mapper Modal */}
      {mapperSession && (
        <ColumnMapperModal
          mode={mapperSession.mode}
          previews={mapperSession.previews}
          isProcessing={isImporting}
          onUpdatePreviews={(next) =>
            setMapperSession((prev) => (prev ? { ...prev, previews: next } : null))
          }
          onConfirmImport={handleConfirmImport}
          onCancel={() => setMapperSession(null)}
        />
      )}
    </div>
  );
};
