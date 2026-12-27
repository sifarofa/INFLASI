import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Loader2,
  Presentation,
  RotateCcw,
  Trash2,
  Trophy,
  Upload,
  UploadCloud,
  Users,
} from 'lucide-react';
import type {
  AdminRole,
  AngkaSementaraDataset,
  CommodityInputRow,
  HierarchyNodeMeta,
  KabKotaCode,
  Nk0RegionMeta,
  PeriodSelection,
  RegionCode,
  RegionLKResult,
  RespondentFrequency,
  RespondentRHDataset,
  UpdateHistoryEntry,
} from '../types/inflasi';
import type {
  ParsedSheetPreview,
  RilisDatabaseState,
  RilisUploadLogItem,
  RilisUploadMode,
} from '../types/rilisInflasi';
import { isSupabaseConfigured, type SupabaseConnectionStatus } from '../lib/supabase';
import {
  BULAN_OPTIONS,
  formatPeriodLabel,
  getRegionInfo,
  REGIONS,
} from '../data/regions';
import {
  parseRespondentObservations,
  readSpreadsheetRows,
  summarizeRespondentRH,
} from '../utils/excelParser';
import { exportRespondentTemplateWorkbook } from '../utils/excelExporter';
import { formatSignedPct } from '../utils/formatters';
import {
  formatShortBulanTahun,
  inspectRilisFiles,
  isKalbarOrNasionalBenchmark,
  mergeRilisRecords,
  parseSheetsWithMapping,
} from '../utils/rilisInflasiParser';
import {
  clearRilisDatabaseInIndexedDB,
  clearRilisDatabaseInSupabase,
  createEmptyRilisDatabaseState,
  fetchRilisDatabaseFromSupabase,
  loadRilisDatabaseFromIndexedDB,
  saveRilisDatabaseToIndexedDB,
  saveRilisDatabaseToSupabase,
} from '../utils/rilisInflasiStorage';
import { getAvailablePeriods } from '../utils/rilisInflasiAnalytics';
import { parseAngkaSementaraFile } from '../utils/angkaSementaraParser';
import {
  clearAngkaSementaraDataset,
  loadAngkaSementaraDataset,
  saveAngkaSementaraDataset,
} from '../utils/angkaSementaraStorage';
import {
  clearAngkaSementaraInSupabase,
  fetchAngkaSementaraFromSupabase,
  saveAngkaSementaraToSupabase,
} from '../utils/supabaseSync';
import { UpdateDataView } from './UpdateDataView';
import { KelolaDataModal } from './rilis/KelolaDataModal';

export type PusatUploadSection = 'lk' | 'responden' | 'rilis' | 'ranking';

interface PusatUploadViewProps {
  period: PeriodSelection;
  selectedRegion: KabKotaCode;
  kabKotaInputs: Record<KabKotaCode, Record<string, CommodityInputRow>>;
  nk0Meta: Partial<Record<KabKotaCode, Nk0RegionMeta>>;
  allNodes: HierarchyNodeMeta[];
  results: Record<RegionCode, RegionLKResult>;
  history: UpdateHistoryEntry[];
  respondentDatasets: Record<string, RespondentRHDataset>;
  userRole: AdminRole;
  connectionStatus: SupabaseConnectionStatus;
  onSelectRegion: (code: RegionCode) => void;
  onApplyMonthlyUpload: (params: {
    regionCode: KabKotaCode;
    period: PeriodSelection;
    nk0Update?: {
      pakomCodes: string[];
      updatesMap: Record<string, number>;
      newHierarchyNodes?: HierarchyNodeMeta[];
      fileName?: string;
    };
    nkUpdates?: Record<string, number>;
    nkPrevPakomSync?: {
      pakomCodes: string[];
      derivedNk0Map: Record<string, number>;
      newHierarchyNodes?: HierarchyNodeMeta[];
      fileName?: string;
    };
    rhUpdates?: Record<string, number>;
    logs: Array<{
      kind: UpdateHistoryEntry['kind'];
      fileName: string;
      matchedCount: number;
      unmatchedCount: number;
    }>;
  }) => Promise<{ syncedToSupabase: boolean; savedRows: number; error?: string }>;
  onRolloverPrevMonth: (targetRegions: KabKotaCode[]) => Promise<{
    totalRolledRows: number;
    prevPeriod: PeriodSelection;
    perRegionCounts: Partial<Record<KabKotaCode, number>>;
  }>;
  onSetRespondentDataset: (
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
  onNavigateTab: (tab: 'lk' | 'responden' | 'rilis' | 'ranking', regionCode?: RegionCode) => void;
  initialSection?: PusatUploadSection;
}

const SAMPLE_BPS_PUSAT_URL = '/assets/aistudio/Angka_Sementara_26_Oktober__2026_new_a98b1d8c.csv';
const SAMPLE_LK_GABUNGAN_URL = '/assets/aistudio/LK_Gabungan_6100_472a956f.csv';
const SAMPLE_LK_BULANAN_URL = '/assets/aistudio/LK_Bulanan_6100_f97d476f.csv';
const SAMPLE_RANKING_NATIONAL_URL = '/assets/aistudio/Angka_Sementara_26_Oktober__2026_new_a98b1d8c.csv';
const SAMPLE_RANKING_KALBAR_URL = '/assets/aistudio/Angka_Sementara_26_Oktober__2026_new_5558fa55.csv';

const RESPONDENT_FREQ_LIST: Array<{
  freq: RespondentFrequency;
  shortLabel: string;
  title: string;
  desc: string;
  sampleUrl: string;
  sampleFileName: string;
  accent: string;
}> = [
  {
    freq: 'MINGGUAN',
    shortLabel: 'Mingguan',
    title: 'RH Mingguan (HK-1.1 / HK-1.2)',
    desc: 'Pencacahan mingguan M1–M5',
    sampleUrl: '/assets/aistudio/Tabel_Harga_per_Responden__Mingguan__526e5501.csv',
    sampleFileName: 'Tabel_Harga_per_Responden__Mingguan.csv',
    accent: 'text-sky-700',
  },
  {
    freq: 'DWIMINGGUAN',
    shortLabel: 'Dwimingguan',
    title: 'RH Dwimingguan (HK-1.2 / HK-2.1)',
    desc: 'Pencacahan dwimingguan M1 & M3',
    sampleUrl: '/assets/aistudio/Tabel_Harga_per_Responden__Dwimingguan__13e09b96.csv',
    sampleFileName: 'Tabel_Harga_per_Responden__Dwimingguan.csv',
    accent: 'text-indigo-700',
  },
  {
    freq: 'BULANAN',
    shortLabel: 'Bulanan',
    title: 'RH Bulanan (HK-2.1 / HK-2.2 / HK-3)',
    desc: 'Pencacahan bulanan (Bln)',
    sampleUrl: '/assets/aistudio/Tabel_Harga_per_Responden__Bulanan__a65d147f.csv',
    sampleFileName: 'Tabel_Harga_per_Responden__Bulanan.csv',
    accent: 'text-amber-700',
  },
];

function formatRankingPeriod(bulan: number | null, tahun: number | null): string {
  if (!bulan && !tahun) return 'Periode belum terdeteksi';
  const label = BULAN_OPTIONS.find((b) => b.value === bulan)?.label ?? (bulan ? `Bln ${bulan}` : '');
  return `${label} ${tahun ?? ''}`.trim();
}

export const PusatUploadView: React.FC<PusatUploadViewProps> = ({
  period,
  selectedRegion,
  kabKotaInputs,
  nk0Meta,
  allNodes,
  results,
  history,
  respondentDatasets,
  userRole,
  connectionStatus,
  onSelectRegion,
  onApplyMonthlyUpload,
  onRolloverPrevMonth,
  onSetRespondentDataset,
  onNavigateTab,
  initialSection = 'lk',
}) => {
  const [section, setSection] = useState<PusatUploadSection>(initialSection);

  useEffect(() => {
    setSection(initialSection);
  }, [initialSection]);
  const kabKotaList = useMemo(() => REGIONS.filter((r) => !r.isAggregated), []);
  const targetMeta = getRegionInfo(selectedRegion);

  // ---- Respondent Upload State ----
  const [autoSyncPrevMonth, setAutoSyncPrevMonth] = useState(true);
  const [autoFillEmptyRh100, setAutoFillEmptyRh100] = useState(true);
  const [respLoadingFreq, setRespLoadingFreq] = useState<RespondentFrequency | null>(null);
  const [respSyncingLK, setRespSyncingLK] = useState<RespondentFrequency | null>(null);
  const [respSuccessMsg, setRespSuccessMsg] = useState<string | null>(null);
  const [respErrorMsg, setRespErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    setRespSuccessMsg(null);
    setRespErrorMsg(null);
  }, [selectedRegion, period.year, period.month]);

  // ---- Rilis & Paparan (LK BRS) State ----
  const [rilisDb, setRilisDb] = useState<RilisDatabaseState>(createEmptyRilisDatabaseState);
  const [rilisRestoring, setRilisRestoring] = useState(true);
  const [rilisSyncing, setRilisSyncing] = useState(false);
  const [rilisSyncError, setRilisSyncError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const local = await loadRilisDatabaseFromIndexedDB();
        if (!active) return;
        let effectiveLocal = local;
        if (local && local.records.length > 0) {
          const sanitized = local.records.filter(isKalbarOrNasionalBenchmark);
          effectiveLocal =
            sanitized.length !== local.records.length
              ? { ...local, updatedAt: new Date().toISOString(), records: sanitized }
              : local;
          setRilisDb(effectiveLocal);
        }
        setRilisRestoring(false);

        if (isSupabaseConfigured) {
          setRilisSyncing(true);
          try {
            const remote = await fetchRilisDatabaseFromSupabase();
            if (!active) return;
            if (remote.status === 'FOUND') {
              const sanitized = remote.state.records.filter(isKalbarOrNasionalBenchmark);
              const nextRemote =
                sanitized.length !== remote.state.records.length
                  ? { ...remote.state, updatedAt: new Date().toISOString(), records: sanitized }
                  : remote.state;
              if (
                !effectiveLocal ||
                nextRemote.updatedAt > effectiveLocal.updatedAt ||
                nextRemote.records.length !== effectiveLocal.records.length
              ) {
                setRilisDb(nextRemote);
                await saveRilisDatabaseToIndexedDB(nextRemote, true);
              }
            }
          } catch (err) {
            if (active) {
              setRilisSyncError(
                err instanceof Error ? err.message : 'Gagal menyinkronkan database LK BRS.'
              );
            }
          } finally {
            if (active) setRilisSyncing(false);
          }
        }
      } catch {
        if (active) setRilisRestoring(false);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const persistRilisState = useCallback(async (nextState: RilisDatabaseState) => {
    setRilisDb(nextState);
    await saveRilisDatabaseToIndexedDB(nextState);
    if (isSupabaseConfigured) {
      setRilisSyncing(true);
      setRilisSyncError(null);
      try {
        await saveRilisDatabaseToSupabase(nextState);
      } catch (err) {
        setRilisSyncError(
          err instanceof Error
            ? err.message
            : 'Gagal menyinkronkan ke Supabase (tersimpan lokal).'
        );
      } finally {
        setRilisSyncing(false);
      }
    }
  }, []);

  const rilisPeriods = useMemo(() => getAvailablePeriods(rilisDb.records), [rilisDb.records]);
  const rilisHasActivePeriod = useMemo(
    () => rilisDb.records.some((r) => r.tahun === period.year && r.bulan === period.month),
    [rilisDb.records, period.year, period.month]
  );

  // ---- Angka Sementara (Ranking INF MoM) State ----
  const [rankingDataset, setRankingDataset] = useState<AngkaSementaraDataset | null>(null);
  const [rankingLoading, setRankingLoading] = useState(false);
  const [rankingMsg, setRankingMsg] = useState<string | null>(null);
  const [rankingErr, setRankingErr] = useState<string | null>(null);
  const rankingInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let active = true;
    (async () => {
      const local = await loadAngkaSementaraDataset();
      if (!active) return;
      if (local) setRankingDataset(local);
      if (isSupabaseConfigured) {
        try {
          const remote = await fetchAngkaSementaraFromSupabase();
          if (!active) return;
          if (remote.status === 'FOUND') {
            setRankingDataset(remote.dataset);
            await saveAngkaSementaraDataset(remote.dataset);
          } else if (remote.status === 'CLEARED') {
            setRankingDataset(null);
            await clearAngkaSementaraDataset();
          }
        } catch {
          // Keep local snapshot if remote fetch fails
        }
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  // ---- Respondent Upload Handlers ----
  const handleRespondentUpload = async (
    freq: RespondentFrequency,
    fileOrText: File | string,
    fileName: string
  ) => {
    setRespLoadingFreq(freq);
    setRespErrorMsg(null);
    setRespSuccessMsg(null);
    try {
      const rawRows = await readSpreadsheetRows(fileOrText, fileName, { hint: 'RESPONDENT' });
      const parsed = parseRespondentObservations(rawRows, freq, selectedRegion);
      const observations = autoFillEmptyRh100
        ? parsed.map((o) => (o.priceRelative === null ? { ...o, priceRelative: 100 } : o))
        : parsed;
      const commoditySummaries = summarizeRespondentRH(observations, freq);

      const res = await onSetRespondentDataset(
        freq,
        {
          regionCode: selectedRegion,
          period,
          frequency: freq,
          fileName,
          loadedAt: new Date().toISOString(),
          observations,
          commoditySummaries,
        },
        { syncPrevMonth: autoSyncPrevMonth }
      );

      const prevNote = res.prevPeriodResult
        ? ` Harga N-1 ikut tersimpan ke ${formatPeriodLabel(res.prevPeriodResult.period)}.`
        : '';

      if (res.syncedToSupabase) {
        setRespSuccessMsg(
          `Responden ${freq} ${selectedRegion} (${res.savedRows} observasi) tersimpan ke Supabase untuk ${formatPeriodLabel(period)}.${prevNote}`
        );
      } else if (res.error) {
        setRespErrorMsg(`Tersimpan lokal, gagal sinkron Supabase: ${res.error}`);
      } else {
        setRespSuccessMsg(
          `Responden ${freq} ${selectedRegion} (${res.savedRows} observasi) tersimpan lokal untuk ${formatPeriodLabel(period)}.${prevNote}`
        );
      }
    } catch (err) {
      setRespErrorMsg(err instanceof Error ? err.message : `Gagal memproses file ${freq}.`);
    } finally {
      setRespLoadingFreq(null);
    }
  };

  const handleLoadRespondentSample = async (
    freq: RespondentFrequency,
    url: string,
    fileName: string
  ) => {
    setRespLoadingFreq(freq);
    setRespErrorMsg(null);
    try {
      const resp = await fetch(url);
      if (!resp.ok) throw new Error('Template contoh responden tidak ditemukan.');
      const text = await resp.text();
      await handleRespondentUpload(freq, text, fileName);
    } catch (err) {
      setRespErrorMsg(err instanceof Error ? err.message : 'Gagal memuat contoh responden.');
      setRespLoadingFreq(null);
    }
  };

  const handleReplaceMissingRespondent = async (freq: RespondentFrequency) => {
    const ds = respondentDatasets[`${selectedRegion}_${freq}`];
    if (!ds) return;
    setRespLoadingFreq(freq);
    setRespErrorMsg(null);
    try {
      const updatedObs = ds.observations.map((o) =>
        o.priceRelative === null ? { ...o, priceRelative: 100 } : o
      );
      const updatedSummaries = summarizeRespondentRH(updatedObs, freq);
      await onSetRespondentDataset(freq, {
        ...ds,
        observations: updatedObs,
        commoditySummaries: updatedSummaries,
      });
      setRespSuccessMsg(`RH kosong pada ${freq} (${selectedRegion}) berhasil diisi 100.`);
    } catch (err) {
      setRespErrorMsg(err instanceof Error ? err.message : 'Gagal memperbarui RH kosong.');
    } finally {
      setRespLoadingFreq(null);
    }
  };

  const handleSyncRespondentToLK = async (freq: RespondentFrequency) => {
    const ds = respondentDatasets[`${selectedRegion}_${freq}`];
    if (!ds) return;
    const updates: Record<string, number> = {};
    for (const s of ds.commoditySummaries) {
      if (s.calculatedRH !== null && s.calculatedRH > 0) {
        updates[s.kodeKomoditas] = s.calculatedRH;
      }
    }
    const count = Object.keys(updates).length;
    if (count === 0) return;

    setRespSyncingLK(freq);
    setRespErrorMsg(null);
    setRespSuccessMsg(null);
    try {
      const res = await onApplyMonthlyUpload({
        regionCode: selectedRegion,
        period,
        rhUpdates: updates,
        logs: [
          {
            kind: 'RESPONDEN_SYNC',
            fileName: `Responden_${freq}_${ds.fileName ?? 'data'}`,
            matchedCount: count,
            unmatchedCount: 0,
          },
        ],
      });
      setRespSuccessMsg(
        `Berhasil menerapkan RH ${freq} (${count} komoditas) ke LK ${selectedRegion} (${targetMeta.shortName}).${
          res.syncedToSupabase ? ' Tersinkron ke Supabase.' : ''
        }`
      );
    } catch (err) {
      setRespErrorMsg(err instanceof Error ? err.message : 'Gagal menyinkronkan RH ke LK.');
    } finally {
      setRespSyncingLK(null);
    }
  };

  // ---- Rilis Handlers ----
  const handleRilisImport = async (previews: ParsedSheetPreview[], mode: RilisUploadMode) => {
    const incoming = parseSheetsWithMapping(previews);
    if (incoming.length === 0) {
      throw new Error(
        'Tidak ditemukan baris Provinsi Kalbar (6100) atau Kab/Kota Kalbar (61xx) pada file tersebut.'
      );
    }
    const { merged, insertedCount, overwrittenCount, periodsCovered } = mergeRilisRecords(
      rilisDb.records,
      incoming
    );
    const logItem: RilisUploadLogItem = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      uploadedAt: new Date().toISOString(),
      mode,
      fileNames: Array.from(new Set(previews.map((p) => p.fileName))),
      totalRowsImported: incoming.length,
      insertedCount,
      overwrittenCount,
      periodsCovered,
    };
    await persistRilisState({
      ...rilisDb,
      updatedAt: new Date().toISOString(),
      records: merged,
      uploadLogs: [logItem, ...rilisDb.uploadLogs].slice(0, 30),
    });
    return {
      totalRows: incoming.length,
      insertedCount,
      overwrittenCount,
      mode,
      periodsCovered,
    };
  };

  const handleRilisSample = async (kind: 'ALL_SAMPLES' | 'BPS_PUSAT_OKT2026') => {
    const items: Array<{ text: string; fileName: string }> = [];
    const resPusat = await fetch(SAMPLE_BPS_PUSAT_URL);
    if (!resPusat.ok) throw new Error('Gagal mengunduh sampel BPS Pusat.');
    items.push({
      text: await resPusat.text(),
      fileName: 'Angka_Sementara_BPS_Pusat_Okt_2026.csv',
    });
    if (kind === 'ALL_SAMPLES') {
      const [resGab, resBul] = await Promise.all([
        fetch(SAMPLE_LK_GABUNGAN_URL),
        fetch(SAMPLE_LK_BULANAN_URL),
      ]);
      if (resGab.ok) items.push({ text: await resGab.text(), fileName: 'LK_Gabungan_6100.csv' });
      if (resBul.ok) items.push({ text: await resBul.text(), fileName: 'LK_Bulanan_6100.csv' });
    }
    const previews = await inspectRilisFiles(items);
    await handleRilisImport(previews, kind === 'BPS_PUSAT_OKT2026' ? 'BULANAN' : 'BASELINE');
  };

  const handleRilisDeletePeriod = async (tahun: number, bulan: number) => {
    await persistRilisState({
      ...rilisDb,
      updatedAt: new Date().toISOString(),
      records: rilisDb.records.filter((r) => !(r.tahun === tahun && r.bulan === bulan)),
    });
  };

  const handleRilisClear = async () => {
    setRilisDb(createEmptyRilisDatabaseState());
    await clearRilisDatabaseInIndexedDB();
    if (isSupabaseConfigured) {
      setRilisSyncing(true);
      try {
        await clearRilisDatabaseInSupabase();
      } catch (err) {
        setRilisSyncError(err instanceof Error ? err.message : 'Gagal membersihkan Supabase.');
      } finally {
        setRilisSyncing(false);
      }
    }
  };

  // ---- Ranking Upload Handlers ----
  const handleRankingUpload = async (fileOrText: File | string, fileName: string) => {
    setRankingLoading(true);
    setRankingErr(null);
    setRankingMsg(null);
    try {
      const parsed = await parseAngkaSementaraFile(fileOrText, fileName);
      setRankingDataset(parsed);
      await saveAngkaSementaraDataset(parsed);
      if (isSupabaseConfigured) {
        const res = await saveAngkaSementaraToSupabase(parsed);
        setRankingMsg(
          `File ${fileName} berhasil disimpan ke Supabase (${res.rowCount.toLocaleString('id-ID')} baris).`
        );
      } else {
        setRankingMsg(`File ${fileName} berhasil dimuat lokal.`);
      }
    } catch (err) {
      setRankingErr(err instanceof Error ? err.message : 'Gagal membaca file Angka Sementara.');
    } finally {
      setRankingLoading(false);
    }
  };

  const handleLoadRankingSample = async (url: string, label: string) => {
    setRankingLoading(true);
    setRankingErr(null);
    try {
      const resp = await fetch(url);
      if (!resp.ok) throw new Error('File contoh Angka Sementara tidak ditemukan.');
      await handleRankingUpload(await resp.text(), label);
    } catch (err) {
      setRankingErr(err instanceof Error ? err.message : 'Gagal memuat contoh Ranking.');
      setRankingLoading(false);
    }
  };

  const handleClearRanking = async () => {
    setRankingDataset(null);
    setRankingMsg(null);
    setRankingErr(null);
    await clearAngkaSementaraDataset();
    if (isSupabaseConfigured) {
      try {
        await clearAngkaSementaraInSupabase();
      } catch (err) {
        setRankingErr(err instanceof Error ? err.message : 'Gagal menghapus dari Supabase.');
      }
    }
  };

  return (
    <div className="space-y-4">
      {/* Header & Checklist Kelengkapan Upload Satu Pintu */}
      <section className="rounded-lg border border-slate-200 bg-white overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <UploadCloud className="h-4 w-4 text-slate-700" />
              <span>Pusat Upload Data (Satu Pintu)</span>
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Seluruh unggahan periode <strong>{formatPeriodLabel(period)}</strong> dikumpulkan di sini. Klik baris Kab/Kota untuk berpindah wilayah target.
            </p>
          </div>
          <div className="text-xs font-mono text-slate-600 bg-slate-50 border border-slate-200 rounded-md px-2.5 py-1">
            Target aktif: <strong className="text-slate-900">{selectedRegion}</strong> ({targetMeta.shortName})
          </div>
        </div>

        {/* Matriks Status 5 Kab/Kota */}
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead className="bg-slate-50 text-[11px] font-bold text-slate-600 border-b border-slate-200">
              <tr>
                <th className="py-2 px-3">Kab/Kota</th>
                <th className="py-2 px-2.5 text-center">NK0</th>
                <th className="py-2 px-2.5 text-center">LK (NK &amp; RH)</th>
                <th className="py-2 px-2.5 text-center">Resp. Mingguan</th>
                <th className="py-2 px-2.5 text-center">Resp. Dwimingguan</th>
                <th className="py-2 px-2.5 text-center">Resp. Bulanan</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {kabKotaList.map((reg) => {
                const kCode = reg.code as KabKotaCode;
                const active = kCode === selectedRegion;
                const nkMeta = nk0Meta[kCode];
                const lkRes = results[kCode];
                const mDs = respondentDatasets[`${kCode}_MINGGUAN`];
                const dmDs = respondentDatasets[`${kCode}_DWIMINGGUAN`];
                const bDs = respondentDatasets[`${kCode}_BULANAN`];

                const renderRespCell = (ds: RespondentRHDataset | undefined) =>
                  ds ? (
                    <span className="inline-flex items-center gap-1 font-mono text-[11px] font-semibold text-emerald-700">
                      <span>●</span>
                      <span>{ds.observations.length} obs</span>
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-[11px] text-slate-400">
                      <span>○</span>
                      <span>Kosong</span>
                    </span>
                  );

                return (
                  <tr
                    key={`status-${kCode}`}
                    onClick={() => onSelectRegion(kCode)}
                    className={`cursor-pointer transition-colors ${
                      active ? 'bg-slate-900/5 font-semibold' : 'hover:bg-slate-50'
                    }`}
                  >
                    <td className="py-2 px-3 whitespace-nowrap">
                      <span
                        className={`inline-block w-1.5 h-1.5 rounded-full mr-2 ${
                          active ? 'bg-slate-900' : 'bg-transparent'
                        }`}
                      />
                      <span className="font-mono font-bold text-slate-500 mr-1.5">{kCode}</span>
                      <span className="text-slate-900 font-semibold">{reg.shortName}</span>
                    </td>
                    <td className="py-2 px-2.5 text-center whitespace-nowrap">
                      {nkMeta?.isCustom ? (
                        <span className="text-[11px] font-semibold text-emerald-700">● Custom</span>
                      ) : (
                        <span className="text-[11px] text-amber-600">● Baseline</span>
                      )}
                    </td>
                    <td className="py-2 px-2.5 text-center whitespace-nowrap font-mono text-[11px]">
                      <span className="text-slate-700">{lkRes.pakomCount} kom</span>
                      <span className="text-slate-300 mx-1">·</span>
                      <span
                        className={
                          lkRes.umum.inflasi > 0.0005
                            ? 'text-rose-700 font-semibold'
                            : lkRes.umum.inflasi < -0.0005
                            ? 'text-emerald-700 font-semibold'
                            : 'text-slate-500'
                        }
                      >
                        {formatSignedPct(lkRes.umum.inflasi, 2)}
                      </span>
                    </td>
                    <td className="py-2 px-2.5 text-center whitespace-nowrap">
                      {renderRespCell(mDs)}
                    </td>
                    <td className="py-2 px-2.5 text-center whitespace-nowrap">
                      {renderRespCell(dmDs)}
                    </td>
                    <td className="py-2 px-2.5 text-center whitespace-nowrap">
                      {renderRespCell(bDs)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {/* Status Data Gabungan (LK BRS & Angka Sementara) */}
        <div className="px-4 py-2.5 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3 text-[11px]">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <button
              type="button"
              onClick={() => setSection('rilis')}
              className="inline-flex items-center gap-1.5 text-slate-700 hover:text-slate-950"
            >
              <span
                className={
                  rilisHasActivePeriod
                    ? 'text-emerald-600'
                    : rilisPeriods.length > 0
                    ? 'text-amber-500'
                    : 'text-slate-400'
                }
              >
                ●
              </span>
              <span className="font-semibold">LK BRS / Rilis:</span>
              <span className="font-mono">
                {rilisHasActivePeriod
                  ? `${formatPeriodLabel(period)} tersedia`
                  : rilisPeriods[0]
                  ? `s.d. ${formatShortBulanTahun(rilisPeriods[0].tahun, rilisPeriods[0].bulan)}`
                  : 'Kosong'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setSection('ranking')}
              className="inline-flex items-center gap-1.5 text-slate-700 hover:text-slate-950"
            >
              <span className={rankingDataset ? 'text-emerald-600' : 'text-slate-400'}>●</span>
              <span className="font-semibold">Angka Sementara (Ranking):</span>
              <span className="font-mono">
                {rankingDataset
                  ? formatRankingPeriod(rankingDataset.bulan, rankingDataset.tahun)
                  : 'Kosong'}
              </span>
            </button>
          </div>
          <span className="text-slate-400 hidden sm:inline">
            Gunakan pilihan Periode &amp; Wilayah di bar atas sebelum unggah file.
          </span>
        </div>
      </section>

      {/* 4 Unified Upload Sub-Tabs */}
      <div className="border-b border-slate-200 bg-white rounded-t-lg px-2 sm:px-4 flex items-center gap-1 overflow-x-auto">
        {(
          [
            {
              id: 'lk' as const,
              label: '1. LK Bulanan (NK0 / NK / RH)',
              icon: FileSpreadsheet,
            },
            {
              id: 'responden' as const,
              label: '2. Harga Responden (M / DM / B)',
              icon: Users,
            },
            {
              id: 'rilis' as const,
              label: '3. LK BRS / Rilis & Paparan',
              icon: Presentation,
            },
            {
              id: 'ranking' as const,
              label: '4. Angka Sementara (Ranking)',
              icon: Trophy,
            },
          ]
        ).map((tab) => {
          const Icon = tab.icon;
          const active = section === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setSection(tab.id)}
              className={`inline-flex items-center gap-1.5 border-b-2 px-3 py-2.5 text-xs font-bold whitespace-nowrap shrink-0 transition-colors ${
                active
                  ? 'border-slate-900 text-slate-900'
                  : 'border-transparent text-slate-500 hover:text-slate-900'
              }`}
            >
              <Icon className={`h-3.5 w-3.5 ${active ? 'text-slate-900' : 'text-slate-400'}`} />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* Section 1: LK Bulanan (Reuses UpdateDataView directly) */}
      {section === 'lk' && (
        <UpdateDataView
          period={period}
          selectedRegion={selectedRegion}
          kabKotaInputs={kabKotaInputs}
          nk0Meta={nk0Meta}
          allNodes={allNodes}
          results={results}
          history={history}
          userRole={userRole}
          connectionStatus={connectionStatus}
          onSelectRegion={onSelectRegion}
          onApplyMonthlyUpload={onApplyMonthlyUpload}
          onRolloverPrevMonth={onRolloverPrevMonth}
          onNavigateToLK={(code) => onNavigateTab('lk', code)}
        />
      )}

      {/* Section 2: Harga Responden (Mingguan, Dwimingguan, Bulanan in 1 screen) */}
      {section === 'responden' && (
        <div className="space-y-3">
          <section className="rounded-lg border border-slate-200 bg-white px-4 py-3 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-4 text-xs text-slate-700">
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
            <button
              type="button"
              onClick={() => onNavigateTab('responden', selectedRegion)}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-50"
            >
              <span>Buka Tabel RH Responden</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </section>

          {respErrorMsg && (
            <div className="rounded-md border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800 flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 text-rose-600 shrink-0" />
              <span>{respErrorMsg}</span>
            </div>
          )}

          {respSuccessMsg && (
            <div className="rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-900 flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
              <span>{respSuccessMsg}</span>
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
            {RESPONDENT_FREQ_LIST.map((item) => {
              const ds = respondentDatasets[`${selectedRegion}_${item.freq}`];
              const missingCount = ds
                ? ds.observations.filter((o) => o.priceRelative === null).length
                : 0;
              const isBusy = respLoadingFreq === item.freq;
              const isSyncing = respSyncingLK === item.freq;

              return (
                <div
                  key={item.freq}
                  className="rounded-lg border border-slate-200 bg-white p-4 flex flex-col justify-between gap-3"
                >
                  <div className="space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <span className={`text-[10.5px] font-mono font-bold uppercase ${item.accent}`}>
                          {item.shortLabel} · {selectedRegion}
                        </span>
                        <h3 className="text-xs font-bold text-slate-900">{item.title}</h3>
                        <p className="text-[11px] text-slate-500">{item.desc}</p>
                      </div>
                      <span
                        className={`text-[11px] font-mono font-semibold whitespace-nowrap ${
                          ds ? 'text-emerald-700' : 'text-slate-400'
                        }`}
                      >
                        {ds ? `● ${ds.observations.length}` : '○ Kosong'}
                      </span>
                    </div>

                    <label className="flex flex-col items-center justify-center rounded-md border border-dashed border-slate-300 bg-slate-50/70 px-3 py-4 text-center cursor-pointer hover:border-slate-500 hover:bg-slate-50 transition-colors">
                      {isBusy ? (
                        <Loader2 className="h-4 w-4 animate-spin text-sky-700 mb-1" />
                      ) : (
                        <Upload className="h-4 w-4 text-slate-400 mb-1" />
                      )}
                      <span className="text-xs font-semibold text-slate-800">
                        {isBusy
                          ? 'Memproses file...'
                          : `Upload ${item.shortLabel} (${targetMeta.shortName})`}
                      </span>
                      <span className="text-[10.5px] text-slate-500">
                        .xlsx / .csv · {formatPeriodLabel(period)}
                      </span>
                      <input
                        type="file"
                        accept=".csv,.xlsx,.xls"
                        className="hidden"
                        disabled={isBusy}
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (f) void handleRespondentUpload(item.freq, f, f.name);
                          e.target.value = '';
                        }}
                      />
                    </label>

                    {ds && (
                      <div className="rounded border border-slate-200 bg-slate-50 px-2.5 py-2 text-[11px] space-y-1.5">
                        <p className="font-semibold text-slate-800 truncate" title={ds.fileName ?? undefined}>
                          {ds.fileName ?? 'Dataset tersimpan'}
                        </p>
                        <div className="flex items-center justify-between text-slate-600 font-mono">
                          <span>{ds.commoditySummaries.length} komoditas</span>
                          {missingCount > 0 ? (
                            <span className="text-amber-700 font-semibold">
                              {missingCount} RH kosong
                            </span>
                          ) : (
                            <span className="text-emerald-700">Lengkap</span>
                          )}
                        </div>
                        <div className="flex flex-wrap gap-1.5 pt-1">
                          <button
                            type="button"
                            disabled={isSyncing}
                            onClick={() => void handleSyncRespondentToLK(item.freq)}
                            className="inline-flex items-center gap-1 rounded bg-slate-900 px-2 py-1 text-[10.5px] font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
                          >
                            {isSyncing ? (
                              <Loader2 className="h-3 w-3 animate-spin" />
                            ) : (
                              <CheckCircle2 className="h-3 w-3" />
                            )}
                            <span>Terapkan ke LK</span>
                          </button>
                          {missingCount > 0 && (
                            <button
                              type="button"
                              onClick={() => void handleReplaceMissingRespondent(item.freq)}
                              className="inline-flex items-center gap-1 rounded border border-amber-300 bg-amber-50 px-2 py-1 text-[10.5px] font-semibold text-amber-900 hover:bg-amber-100"
                            >
                              <RotateCcw className="h-3 w-3" />
                              <span>Kosong → 100</span>
                            </button>
                          )}
                        </div>
                      </div>
                    )}
                  </div>

                  <div className="pt-2 border-t border-slate-100 flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => exportRespondentTemplateWorkbook(item.freq)}
                      className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
                    >
                      <Download className="h-3 w-3" />
                      <span>Template</span>
                    </button>
                    {selectedRegion === '6107' && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() =>
                          void handleLoadRespondentSample(
                            item.freq,
                            item.sampleUrl,
                            item.sampleFileName
                          )
                        }
                        className="text-[11px] font-semibold text-sky-700 hover:underline disabled:opacity-50"
                      >
                        Muat Contoh
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Section 3: LK BRS / Rilis & Paparan (Reuses KelolaDataModal inline) */}
      {section === 'rilis' && (
        <div className="space-y-3">
          {rilisRestoring ? (
            <div className="rounded-lg border border-slate-200 bg-white p-10 flex items-center justify-center gap-2 text-xs text-slate-600">
              <Loader2 className="h-4 w-4 animate-spin text-sky-700" />
              <span>Memuat database LK BRS &amp; Rilis Inflasi...</span>
            </div>
          ) : (
            <>
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => onNavigateTab('rilis')}
                  className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-50"
                >
                  <span>Buka Menu Rilis &amp; Paparan</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </div>
              <KelolaDataModal
                embedded
                isOpen={true}
                dbState={rilisDb}
                connectionStatus={connectionStatus}
                isSyncing={rilisSyncing}
                syncError={rilisSyncError}
                onClose={() => {}}
                onImportWithMode={handleRilisImport}
                onLoadSampleDataset={handleRilisSample}
                onDeletePeriod={handleRilisDeletePeriod}
                onRestoreBackupJson={persistRilisState}
                onClearDatabase={handleRilisClear}
              />
            </>
          )}
        </div>
      )}

      {/* Section 4: Angka Sementara (Ranking INF MoM) */}
      {section === 'ranking' && (
        <section className="rounded-lg border border-slate-200 bg-white p-5 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                Upload Angka Sementara (Ranking INF MoM Nasional)
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Unggah file rilis Angka Sementara BPS Pusat (.csv/.xlsx) untuk membandingkan peringkat inflasi antar-provinsi &amp; kab/kota.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigateTab('ranking')}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-50"
            >
              <span>Buka Ranking INF(MoM)</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>

          {rankingErr && (
            <div className="rounded-md border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800 flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 shrink-0" />
              <span>{rankingErr}</span>
            </div>
          )}

          {rankingMsg && (
            <div className="rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-900 flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>{rankingMsg}</span>
            </div>
          )}

          <div
            onClick={() => !rankingLoading && rankingInputRef.current?.click()}
            className="cursor-pointer rounded-xl border-2 border-dashed border-slate-300 bg-slate-50/70 px-6 py-8 text-center hover:border-slate-500 hover:bg-slate-50 transition-colors"
          >
            <input
              ref={rankingInputRef}
              type="file"
              accept=".csv,.xlsx,.xls"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void handleRankingUpload(f, f.name);
                e.target.value = '';
              }}
            />
            {rankingLoading ? (
              <Loader2 className="h-6 w-6 animate-spin text-sky-700 mx-auto mb-2" />
            ) : (
              <UploadCloud className="h-6 w-6 text-slate-500 mx-auto mb-2" />
            )}
            <p className="text-sm font-bold text-slate-900">
              {rankingLoading
                ? 'Memproses file Angka Sementara...'
                : 'Klik untuk memilih file Angka Sementara (.csv / .xlsx)'}
            </p>
            <p className="text-xs text-slate-500 mt-1">
              Otomatis tersimpan ke browser &amp; disinkronkan ke Supabase
            </p>
          </div>

          {rankingDataset && (
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5 flex flex-wrap items-center justify-between gap-3 text-xs">
              <div>
                <p className="font-bold text-slate-900">{rankingDataset.fileName}</p>
                <p className="text-[11px] text-slate-600 font-mono mt-0.5">
                  {formatRankingPeriod(rankingDataset.bulan, rankingDataset.tahun)} ·{' '}
                  {rankingDataset.rows.length.toLocaleString('id-ID')} baris
                </p>
              </div>
              <button
                type="button"
                onClick={() => void handleClearRanking()}
                className="inline-flex items-center gap-1 rounded border border-rose-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-rose-700 hover:bg-rose-50"
              >
                <Trash2 className="h-3 w-3" />
                <span>Hapus Dataset</span>
              </button>
            </div>
          )}

          <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center gap-2 text-xs">
            <span className="text-slate-500">Contoh cepat:</span>
            <button
              type="button"
              disabled={rankingLoading}
              onClick={() =>
                void handleLoadRankingSample(
                  SAMPLE_RANKING_NATIONAL_URL,
                  'Angka_Sementara_Nasional_Okt_2026.csv'
                )
              }
              className="rounded border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              Muat Contoh Nasional
            </button>
            <button
              type="button"
              disabled={rankingLoading}
              onClick={() =>
                void handleLoadRankingSample(
                  SAMPLE_RANKING_KALBAR_URL,
                  'Angka_Sementara_Kalbar_Okt_2026.csv'
                )
              }
              className="rounded border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              Muat Contoh Kalbar
            </button>
          </div>
        </section>
      )}
    </div>
  );
};
