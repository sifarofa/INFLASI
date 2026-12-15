import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Download,
  FileSpreadsheet,
  Flag,
  Loader2,
  RefreshCw,
  Search,
  Trash2,
  Trophy,
  UploadCloud,
  X,
} from 'lucide-react';
import type {
  AngkaSementaraDataset,
  AngkaSementaraRow,
  HierarchyFlag,
  KalbarFlagType,
} from '../types/inflasi';
import { BULAN_OPTIONS } from '../data/regions';
import {
  buildAngkaSementaraIndex,
  type CommodityCatalogItem,
  parseAngkaSementaraFile,
} from '../utils/angkaSementaraParser';
import {
  clearAngkaSementaraDataset,
  loadAngkaSementaraDataset,
  saveAngkaSementaraDataset,
} from '../utils/angkaSementaraStorage';
import { isSupabaseConfigured } from '../lib/supabase';
import {
  clearAngkaSementaraInSupabase,
  fetchAngkaSementaraFromSupabase,
  saveAngkaSementaraToSupabase,
} from '../utils/supabaseSync';
import { exportAngkaSementaraRankingWorkbook } from '../utils/excelExporter';
import { formatAndil, formatIndex, formatSignedPct } from '../utils/formatters';
import { useTableSort } from '../hooks/useTableSort';
import { CompactToolbar } from './ui/CompactToolbar';

type RankingSubTab = 'KALBAR_DETECTION' | 'CROSS_REGION' | 'KALBAR_COMMODITIES';
type ScopeFilter = 'PROVINSI' | 'KABKOTA' | 'ALL';
type KalbarFilter = 'ALL' | 'KALBAR_ONLY';
type FlagFilter = 'ALL' | '0' | '1' | '2' | '3';
type CrossSortKey = 'INF_MOM' | 'ANDIL_MOM' | 'IHK' | 'INF_YTD' | 'INF_YOY' | 'KODE_KOTA' | 'NAMA_KOTA';
type KalbarSortKey = 'INF_MOM' | 'ANDIL_MOM' | 'IHK' | 'INF_YTD' | 'INF_YOY' | 'KODE' | 'NAMA' | 'RANK_NASIONAL';

const SAMPLE_NATIONAL_URL = '/assets/aistudio/Angka_Sementara_26_Oktober__2026_new_a98b1d8c.csv';
const SAMPLE_KALBAR_URL = '/assets/aistudio/Angka_Sementara_26_Oktober__2026_new_5558fa55.csv';
const PAGE_SIZE = 50;

function formatBulanTahun(bulan: number | null, tahun: number | null): string {
  if (!bulan && !tahun) return 'Periode tidak terdeteksi';
  const bLabel = BULAN_OPTIONS.find((b) => b.value === bulan)?.label ?? (bulan ? `Bulan ${bulan}` : '');
  return `${bLabel} ${tahun ?? ''}`.trim();
}

function getFlagLabel(flag: HierarchyFlag): string {
  if (flag === 0) return 'Umum (0)';
  if (flag === 1) return 'Kelompok (1)';
  if (flag === 2) return 'Subkelompok (2)';
  return 'Komoditas (3)';
}

function renderKalbarFlagDot(kalbarFlag: KalbarFlagType) {
  if (kalbarFlag === 'PROV_KALBAR') {
    return (
      <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-sky-700 whitespace-nowrap">
        <span>●</span>
        <span>Prov. Kalbar</span>
      </span>
    );
  }
  if (kalbarFlag === 'KABKOTA_KALBAR') {
    return (
      <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-amber-700 whitespace-nowrap">
        <span>●</span>
        <span>Kab/Kota Kalbar</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 text-[11px] text-slate-400 whitespace-nowrap">
      <span>○</span>
      <span>Luar Kalbar</span>
    </span>
  );
}

export const AngkaSementaraRankingView: React.FC = () => {
  const [dataset, setDataset] = useState<AngkaSementaraDataset | null>(null);
  const [isRestoring, setIsRestoring] = useState<boolean>(true);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [syncStatus, setSyncStatus] = useState<'synced' | 'syncing' | 'local' | 'error'>(
    isSupabaseConfigured ? 'syncing' : 'local'
  );
  const [syncMessage, setSyncMessage] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState<boolean>(false);

  const [activeSubTab, setActiveSubTab] = useState<RankingSubTab>('KALBAR_DETECTION');

  // Commodity search & selection state
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [flagFilter, setFlagFilter] = useState<FlagFilter>('ALL');
  const [selectedCommodityKey, setSelectedCommodityKey] = useState<string>('0|0');

  // Cross-region ranking table controls
  const [scopeFilter, setScopeFilter] = useState<ScopeFilter>('PROVINSI');
  const [kalbarFilter, setKalbarFilter] = useState<KalbarFilter>('ALL');
  const [page, setPage] = useState<number>(1);
  const [showAllRows, setShowAllRows] = useState<boolean>(false);

  // Kalbar intra-region commodity ranking controls
  const [selectedKalbarRegion, setSelectedKalbarRegion] = useState<string>('61');
  const [kalbarCommoditySearch, setKalbarCommoditySearch] = useState<string>('');
  const [kalbarFlagLevel, setKalbarFlagLevel] = useState<FlagFilter>('3');

  const crossSort = useTableSort<CrossSortKey>({
    initialKey: 'INF_MOM',
    initialDir: 'desc',
    ascByDefaultKeys: ['KODE_KOTA', 'NAMA_KOTA'],
  });

  const kalbarSort = useTableSort<KalbarSortKey>({
    initialKey: 'INF_MOM',
    initialDir: 'desc',
    ascByDefaultKeys: ['KODE', 'NAMA', 'RANK_NASIONAL'],
  });

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const syncFromSupabase = useCallback(async (localCached: AngkaSementaraDataset | null) => {
    if (!isSupabaseConfigured) {
      setSyncStatus('local');
      return;
    }
    setSyncStatus('syncing');
    setSyncMessage(null);
    try {
      const remote = await fetchAngkaSementaraFromSupabase();
      if (remote.status === 'FOUND') {
        const isDifferent =
          !localCached ||
          localCached.uploadedAt !== remote.dataset.uploadedAt ||
          localCached.fileName !== remote.dataset.fileName ||
          localCached.rows.length !== remote.dataset.rows.length;
        if (isDifferent) {
          setDataset(remote.dataset);
          await saveAngkaSementaraDataset(remote.dataset);
          setPage(1);
        }
        setSyncStatus('synced');
        setSyncMessage('Tersinkronisasi dengan Supabase');
      } else if (remote.status === 'CLEARED') {
        if (
          localCached &&
          new Date(localCached.uploadedAt).getTime() <= new Date(remote.clearedAt).getTime()
        ) {
          setDataset(null);
          await clearAngkaSementaraDataset();
        }
        setSyncStatus('synced');
        setSyncMessage('Belum ada file tersimpan di Supabase');
      } else {
        if (localCached && localCached.rows.length > 0) {
          await saveAngkaSementaraToSupabase(localCached);
          setSyncStatus('synced');
          setSyncMessage('Data lokal disinkronkan ke Supabase');
        } else {
          setSyncStatus('synced');
          setSyncMessage('Belum ada file tersimpan di Supabase');
        }
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal menyinkronkan dengan Supabase.';
      setSyncStatus('error');
      setSyncMessage(msg);
    }
  }, []);

  useEffect(() => {
    let active = true;
    (async () => {
      const stored = await loadAngkaSementaraDataset();
      if (!active) return;
      if (stored) setDataset(stored);
      setIsRestoring(false);
      if (isSupabaseConfigured) {
        await syncFromSupabase(stored);
      }
    })();
    return () => {
      active = false;
    };
  }, [syncFromSupabase]);

  const index = useMemo(() => {
    if (!dataset) return null;
    return buildAngkaSementaraIndex(dataset);
  }, [dataset]);

  useEffect(() => {
    if (!index) return;
    if (index.kalbarRegions.length > 0) {
      const exists = index.kalbarRegions.some((r) => r.kdKota === selectedKalbarRegion);
      if (!exists) setSelectedKalbarRegion(index.kalbarRegions[0].kdKota);
    }
    const defaultKey = index.byCommodity.has('3|0111001')
      ? '3|0111001'
      : index.byCommodity.has('0|0')
        ? '0|0'
        : index.catalog[0]
          ? `${index.catalog[0].flag}|${index.catalog[0].kode}`
          : '';
    if (defaultKey && !index.byCommodity.has(selectedCommodityKey)) {
      setSelectedCommodityKey(defaultKey);
    }
  }, [index, selectedKalbarRegion, selectedCommodityKey]);

  const matchingCatalog = useMemo<CommodityCatalogItem[]>(() => {
    if (!index) return [];
    const q = searchQuery.trim().toLowerCase();
    const filtered = index.catalog.filter((item) => {
      if (flagFilter !== 'ALL' && String(item.flag) !== flagFilter) return false;
      if (!q) return true;
      return item.nama.toLowerCase().includes(q) || item.kode.toLowerCase().includes(q);
    });

    if (!q) return filtered.slice(0, 60);

    return [...filtered].sort((a, b) => {
      const aNama = a.nama.toLowerCase();
      const bNama = b.nama.toLowerCase();
      const aExact = aNama === q || a.kode.toLowerCase() === q ? 0 : 1;
      const bExact = bNama === q || b.kode.toLowerCase() === q ? 0 : 1;
      if (aExact !== bExact) return aExact - bExact;
      const aStarts = aNama.startsWith(q) ? 0 : 1;
      const bStarts = bNama.startsWith(q) ? 0 : 1;
      if (aStarts !== bStarts) return aStarts - bStarts;
      if (a.flag !== b.flag) return b.flag - a.flag;
      return aNama.localeCompare(bNama);
    });
  }, [index, searchQuery, flagFilter]);

  useEffect(() => {
    const q = searchQuery.trim();
    if (!q || matchingCatalog.length === 0) return;
    const topMatch = matchingCatalog[0];
    setSelectedCommodityKey(`${topMatch.flag}|${topMatch.kode}`);
    setPage(1);
  }, [searchQuery, matchingCatalog]);

  const activeCatalogItem = useMemo(() => {
    if (!index) return null;
    const [fStr, kode] = selectedCommodityKey.split('|');
    return (
      index.catalog.find((c) => String(c.flag) === fStr && c.kode === kode) ??
      index.catalog[0] ??
      null
    );
  }, [index, selectedCommodityKey]);

  const activeCommodityRows = useMemo<AngkaSementaraRow[]>(() => {
    if (!index || !activeCatalogItem) return [];
    return index.byCommodity.get(`${activeCatalogItem.flag}|${activeCatalogItem.kode}`) ?? [];
  }, [index, activeCatalogItem]);

  const kalbarDetection = useMemo(() => {
    if (!index || !activeCatalogItem) {
      return {
        provRow: null,
        kabRows: [] as Array<{
          row: AngkaSementaraRow;
          rankLevel: number;
          totalLevel: number;
          rankAll: number;
          totalAll: number;
        }>,
      };
    }
    const provRaw = activeCommodityRows.find((r) => r.kalbarFlag === 'PROV_KALBAR') ?? null;
    const provRankLevel = provRaw
      ? index.rankInLevelMap.get(`${provRaw.kdKota}|${provRaw.flag}|${provRaw.kode}`) ?? {
          rank: 1,
          total: 1,
        }
      : null;
    const provRankAll = provRaw
      ? index.rankInAllMap.get(`${provRaw.kdKota}|${provRaw.flag}|${provRaw.kode}`) ?? {
          rank: 1,
          total: 1,
        }
      : null;

    const kabRows = activeCommodityRows
      .filter((r) => r.kalbarFlag === 'KABKOTA_KALBAR')
      .map((row) => {
        const lvl = index.rankInLevelMap.get(`${row.kdKota}|${row.flag}|${row.kode}`) ?? {
          rank: 1,
          total: 1,
        };
        const all = index.rankInAllMap.get(`${row.kdKota}|${row.flag}|${row.kode}`) ?? {
          rank: 1,
          total: 1,
        };
        return {
          row,
          rankLevel: lvl.rank,
          totalLevel: lvl.total,
          rankAll: all.rank,
          totalAll: all.total,
        };
      })
      .sort((a, b) => b.row.infMom - a.row.infMom);

    return {
      provRow:
        provRaw && provRankLevel && provRankAll
          ? {
              row: provRaw,
              rankLevel: provRankLevel.rank,
              totalLevel: provRankLevel.total,
              rankAll: provRankAll.rank,
              totalAll: provRankAll.total,
            }
          : null,
      kabRows,
    };
  }, [index, activeCatalogItem, activeCommodityRows]);

  const crossRegionRows = useMemo(() => {
    if (!index) return [];
    let scoped = activeCommodityRows.filter((r) => {
      if (scopeFilter === 'PROVINSI' && r.regionLevel !== 'PROVINSI') return false;
      if (scopeFilter === 'KABKOTA' && r.regionLevel !== 'KABKOTA') return false;
      if (kalbarFilter === 'KALBAR_ONLY' && r.kalbarFlag === 'NON_KALBAR') return false;
      return true;
    });

    scoped = [...scoped].sort((a, b) => {
      let cmp = 0;
      switch (crossSort.sortKey) {
        case 'INF_MOM':
          cmp = a.infMom - b.infMom;
          break;
        case 'ANDIL_MOM':
          cmp = a.andilMom - b.andilMom;
          break;
        case 'IHK':
          cmp = a.ihk - b.ihk;
          break;
        case 'INF_YTD':
          cmp = a.infYtd - b.infYtd;
          break;
        case 'INF_YOY':
          cmp = a.infYoy - b.infYoy;
          break;
        case 'KODE_KOTA':
          cmp = a.kdKota.localeCompare(b.kdKota);
          break;
        case 'NAMA_KOTA':
          cmp = a.namaKota.localeCompare(b.namaKota);
          break;
      }
      if (cmp === 0) cmp = a.kdKota.localeCompare(b.kdKota);
      return crossSort.sortDir === 'desc' ? -cmp : cmp;
    });

    return scoped.map((row, idx) => {
      const lvl = index.rankInLevelMap.get(`${row.kdKota}|${row.flag}|${row.kode}`) ?? {
        rank: idx + 1,
        total: scoped.length,
      };
      const all = index.rankInAllMap.get(`${row.kdKota}|${row.flag}|${row.kode}`) ?? {
        rank: idx + 1,
        total: scoped.length,
      };
      return { displayOrder: idx + 1, row, rankLevel: lvl, rankAll: all };
    });
  }, [index, activeCommodityRows, scopeFilter, kalbarFilter, crossSort.sortKey, crossSort.sortDir]);

  const paginatedCrossRows = useMemo(() => {
    if (showAllRows) return crossRegionRows;
    const start = (page - 1) * PAGE_SIZE;
    return crossRegionRows.slice(start, start + PAGE_SIZE);
  }, [crossRegionRows, page, showAllRows]);

  const totalPages = Math.max(1, Math.ceil(crossRegionRows.length / PAGE_SIZE));

  const kalbarCommodityRows = useMemo(() => {
    if (!dataset || !index) return [];
    const q = kalbarCommoditySearch.trim().toLowerCase();
    const filtered = dataset.rows.filter((r) => {
      if (r.kdKota !== selectedKalbarRegion) return false;
      if (kalbarFlagLevel !== 'ALL' && String(r.flag) !== kalbarFlagLevel) return false;
      if (q && !r.nama.toLowerCase().includes(q) && !r.kode.toLowerCase().includes(q)) return false;
      return true;
    });

    const mapped = filtered.map((row) => {
      const lvl = index.rankInLevelMap.get(`${row.kdKota}|${row.flag}|${row.kode}`) ?? {
        rank: 1,
        total: 1,
      };
      const all = index.rankInAllMap.get(`${row.kdKota}|${row.flag}|${row.kode}`) ?? {
        rank: 1,
        total: 1,
      };
      return { row, rankLevel: lvl, rankAll: all };
    });

    return mapped.sort((a, b) => {
      let cmp = 0;
      switch (kalbarSort.sortKey) {
        case 'INF_MOM':
          cmp = a.row.infMom - b.row.infMom;
          break;
        case 'ANDIL_MOM':
          cmp = a.row.andilMom - b.row.andilMom;
          break;
        case 'IHK':
          cmp = a.row.ihk - b.row.ihk;
          break;
        case 'INF_YTD':
          cmp = a.row.infYtd - b.row.infYtd;
          break;
        case 'INF_YOY':
          cmp = a.row.infYoy - b.row.infYoy;
          break;
        case 'KODE':
          cmp = a.row.kode.localeCompare(b.row.kode);
          break;
        case 'NAMA':
          cmp = a.row.nama.localeCompare(b.row.nama);
          break;
        case 'RANK_NASIONAL':
          cmp = a.rankLevel.rank - b.rankLevel.rank;
          break;
      }
      if (cmp === 0) cmp = a.row.kode.localeCompare(b.row.kode);
      return kalbarSort.sortDir === 'desc' ? -cmp : cmp;
    });
  }, [
    dataset,
    index,
    selectedKalbarRegion,
    kalbarFlagLevel,
    kalbarCommoditySearch,
    kalbarSort.sortKey,
    kalbarSort.sortDir,
  ]);

  const pushDatasetToSupabase = async (parsed: AngkaSementaraDataset) => {
    if (!isSupabaseConfigured) {
      setSyncStatus('local');
      return;
    }
    setSyncStatus('syncing');
    setSyncMessage('Mengunggah ke Supabase...');
    try {
      const res = await saveAngkaSementaraToSupabase(parsed);
      setSyncStatus('synced');
      setSyncMessage(`Tersimpan (${new Intl.NumberFormat('id-ID').format(res.rowCount)} baris)`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal menyinkronkan file ke Supabase.';
      setSyncStatus('error');
      setSyncMessage(msg);
      setErrorMsg(`File dimuat secara lokal, tetapi sinkronisasi ke Supabase gagal: ${msg}`);
    }
  };

  const handleFileUpload = async (file: File) => {
    setErrorMsg(null);
    setIsLoading(true);
    try {
      const parsed = await parseAngkaSementaraFile(file, file.name);
      setDataset(parsed);
      await saveAngkaSementaraDataset(parsed);
      setPage(1);
      await pushDatasetToSupabase(parsed);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal membaca file Angka Sementara.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleLoadSample = async (url: string, labelFileName: string) => {
    setErrorMsg(null);
    setIsLoading(true);
    try {
      const resp = await fetch(url);
      if (!resp.ok) throw new Error(`Gagal memuat file contoh (${resp.status}).`);
      const text = await resp.text();
      const parsed = await parseAngkaSementaraFile(text, labelFileName);
      setDataset(parsed);
      await saveAngkaSementaraDataset(parsed);
      setPage(1);
      await pushDatasetToSupabase(parsed);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal memuat contoh Angka Sementara.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleClearDataset = async () => {
    setDataset(null);
    setErrorMsg(null);
    setSearchQuery('');
    await clearAngkaSementaraDataset();
    if (isSupabaseConfigured) {
      setSyncStatus('syncing');
      try {
        await clearAngkaSementaraInSupabase();
        setSyncStatus('synced');
        setSyncMessage('Dataset dihapus di Supabase');
      } catch (err) {
        setSyncStatus('error');
        setSyncMessage(
          err instanceof Error ? err.message : 'Gagal menghapus snapshot di Supabase.'
        );
      }
    }
  };

  const handleExport = () => {
    if (!dataset || !activeCatalogItem) return;
    const scopeLabel =
      scopeFilter === 'PROVINSI'
        ? 'Provinsi'
        : scopeFilter === 'KABKOTA'
          ? 'Kabupaten/Kota'
          : 'Semua Wilayah';

    const kalbarCombined = [
      ...(kalbarDetection.provRow
        ? [
            {
              rank: 1,
              row: kalbarDetection.provRow.row,
              rankLevelLabel: `#${kalbarDetection.provRow.rankLevel} / ${kalbarDetection.provRow.totalLevel} Prov`,
              rankAllLabel: `#${kalbarDetection.provRow.rankAll} / ${kalbarDetection.provRow.totalAll} Wil`,
            },
          ]
        : []),
      ...kalbarDetection.kabRows.map((k, idx) => ({
        rank: idx + 1,
        row: k.row,
        rankLevelLabel: `#${k.rankLevel} / ${k.totalLevel} KabKota`,
        rankAllLabel: `#${k.rankAll} / ${k.totalAll} Wil`,
      })),
    ];

    exportAngkaSementaraRankingWorkbook({
      title: dataset.title,
      commodityLabel: `${activeCatalogItem.kode} - ${activeCatalogItem.nama}`,
      scopeLabel,
      rows: crossRegionRows.map((item) => ({
        rank: item.displayOrder,
        row: item.row,
        rankLevelLabel: `#${item.rankLevel.rank} / ${item.rankLevel.total}`,
        rankAllLabel: `#${item.rankAll.rank} / ${item.rankAll.total}`,
      })),
      kalbarRows: kalbarCombined,
    });
  };

  const renderCrossSortIcon = (key: CrossSortKey) => {
    if (!crossSort.isSorted(key)) return <ArrowUpDown className="h-3 w-3 text-slate-400" />;
    return crossSort.sortDir === 'desc' ? (
      <ArrowDown className="h-3 w-3 text-slate-900" />
    ) : (
      <ArrowUp className="h-3 w-3 text-slate-900" />
    );
  };

  const renderKalbarSortIcon = (key: KalbarSortKey) => {
    if (!kalbarSort.isSorted(key)) return <ArrowUpDown className="h-3 w-3 text-slate-400" />;
    return kalbarSort.sortDir === 'desc' ? (
      <ArrowDown className="h-3 w-3 text-slate-900" />
    ) : (
      <ArrowUp className="h-3 w-3 text-slate-900" />
    );
  };

  const fileInputElement = (
    <input
      ref={fileInputRef}
      type="file"
      accept=".csv,.tsv,.txt,.xlsx,.xls"
      className="hidden"
      onChange={(e) => {
        const f = e.target.files?.[0];
        if (f) void handleFileUpload(f);
        e.target.value = '';
      }}
    />
  );

  if (isRestoring) {
    return (
      <div className="rounded-lg border border-slate-200 bg-white p-8 flex items-center justify-center gap-2 text-xs text-slate-500">
        <Loader2 className="h-4 w-4 animate-spin" />
        <span>Memuat dataset Ranking INF(MoM)...</span>
      </div>
    );
  }

  // Empty state before any file is uploaded
  if (!dataset || !index) {
    return (
      <div className="space-y-4">
        {fileInputElement}

        <div className="rounded-lg border border-slate-200 bg-white overflow-hidden">
          <CompactToolbar
            title="Ranking INF(MoM) Angka Sementara"
            tooltip="Unggah file Angka Sementara (.csv/.xlsx) dengan kolom Tahun, Bulan, Kd.Kota, Nama Kota, Kode, Nama, Flag, IHK, INF(MOM), INF(YTD), INF(YOY), ANDIL(MOM). Sistem mendeteksi otomatis posisi Provinsi Kalbar (61) dan 5 Kab/Kota."
            rightSlot={
              <span
                title={syncMessage ?? undefined}
                className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-600 mr-1"
              >
                <span
                  className={
                    syncStatus === 'synced'
                      ? 'text-emerald-600'
                      : syncStatus === 'error'
                        ? 'text-rose-600'
                        : 'text-amber-600'
                  }
                >
                  ●
                </span>
                <span>
                  {syncStatus === 'syncing'
                    ? 'Sync...'
                    : syncStatus === 'synced'
                      ? 'Supabase'
                      : syncStatus === 'error'
                        ? 'Gagal Sync'
                        : 'Lokal'}
                </span>
              </span>
            }
            primaryAction={{
              label: isLoading ? 'Memuat...' : 'Pilih File (.csv/.xlsx)',
              icon: <FileSpreadsheet className="h-3.5 w-3.5" />,
              disabled: isLoading,
              onClick: () => fileInputRef.current?.click(),
            }}
            secondaryActions={[
              {
                id: 'sample-nat',
                label: 'Muat Contoh Nasional (188 Wil)',
                icon: <Trophy className="h-3.5 w-3.5 text-sky-700" />,
                disabled: isLoading,
                onClick: () =>
                  void handleLoadSample(
                    SAMPLE_NATIONAL_URL,
                    'Angka_Sementara_26_Oktober_2026_Nasional.csv'
                  ),
              },
              {
                id: 'sample-kalbar',
                label: 'Muat Contoh Template Kalbar',
                icon: <Flag className="h-3.5 w-3.5 text-amber-700" />,
                disabled: isLoading,
                onClick: () =>
                  void handleLoadSample(
                    SAMPLE_KALBAR_URL,
                    'Angka_Sementara_26_Oktober_2026_Kalbar.csv'
                  ),
              },
              ...(isSupabaseConfigured
                ? [
                    {
                      id: 'reload-db',
                      label: 'Muat Ulang dari Supabase',
                      icon: <RefreshCw className="h-3.5 w-3.5 text-slate-600" />,
                      disabled: syncStatus === 'syncing' || isLoading,
                      onClick: () => void syncFromSupabase(dataset),
                      dividerBefore: true,
                    },
                  ]
                : []),
            ]}
          />

          <div className="p-6">
            {errorMsg && (
              <div className="mb-4 rounded-md border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs font-medium text-rose-800 flex items-center justify-between gap-2">
                <span>{errorMsg}</span>
                <button type="button" onClick={() => setErrorMsg(null)}>
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            )}

            <div
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setIsDragging(false);
                const f = e.dataTransfer.files?.[0];
                if (f) void handleFileUpload(f);
              }}
              onClick={() => !isLoading && fileInputRef.current?.click()}
              className={`cursor-pointer rounded-lg border-2 border-dashed p-10 text-center transition-colors ${
                isDragging
                  ? 'border-sky-600 bg-sky-50'
                  : 'border-slate-300 bg-slate-50/60 hover:border-slate-400'
              }`}
            >
              <UploadCloud className="mx-auto h-8 w-8 text-slate-400" />
              <p className="mt-2.5 text-sm font-bold text-slate-900">
                {isLoading ? 'Memproses file Angka Sementara...' : 'Seret & lepas file Angka Sementara di sini'}
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Format standar BPS: Tahun, Bulan, Kd.Kota, Nama Kota, Kode, Nama, Flag, IHK, INF(MOM), ANDIL(MOM)
              </p>
            </div>
          </div>
        </div>
      </div>
    );
  }

  const activeKalbarRegionInfo = index.kalbarRegions.find((r) => r.kdKota === selectedKalbarRegion);

  return (
    <div className="space-y-4">
      {fileInputElement}

      {/* Top Toolbar Card */}
      <div className="rounded-lg border border-slate-200 bg-white overflow-hidden">
        <CompactToolbar
          title={dataset.title}
          subtitle={`${formatBulanTahun(dataset.bulan, dataset.tahun)} · ${dataset.fileName}`}
          tooltip="Cari komoditas untuk melihat posisi peringkat Provinsi Kalimantan Barat (61) dan 5 Kab/Kota terhadap seluruh wilayah Indonesia."
          filters={
            activeSubTab !== 'KALBAR_COMMODITIES' ? (
              <select
                aria-label="Filter level flag"
                value={flagFilter}
                onChange={(e) => setFlagFilter(e.target.value as FlagFilter)}
                className="h-8 rounded-md border border-slate-300 bg-white px-2 text-xs font-semibold text-slate-800 focus:border-slate-900 focus:outline-none"
              >
                <option value="ALL">Semua Flag</option>
                <option value="3">Komoditas (3)</option>
                <option value="0">Umum (0)</option>
                <option value="1">Kelompok (1)</option>
                <option value="2">Subkelompok (2)</option>
              </select>
            ) : undefined
          }
          search={
            activeSubTab !== 'KALBAR_COMMODITIES'
              ? {
                  value: searchQuery,
                  onChange: setSearchQuery,
                  placeholder: 'Cari komoditas / kode...',
                  widthClassName: 'w-48 sm:w-56',
                }
              : undefined
          }
          rightSlot={
            <span
              title={syncMessage ?? undefined}
              className="hidden sm:inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-600 mr-1"
            >
              <span
                className={
                  syncStatus === 'synced'
                    ? 'text-emerald-600'
                    : syncStatus === 'error'
                      ? 'text-rose-600'
                      : 'text-amber-600'
                }
              >
                ●
              </span>
              <span>
                {syncStatus === 'syncing' ? 'Sync...' : syncStatus === 'synced' ? 'Supabase' : 'Lokal'}
              </span>
            </span>
          }
          primaryAction={{
            label: isLoading ? 'Memuat...' : 'Upload File Baru',
            icon: <UploadCloud className="h-3.5 w-3.5" />,
            disabled: isLoading || syncStatus === 'syncing',
            onClick: () => fileInputRef.current?.click(),
          }}
          secondaryActions={[
            {
              id: 'export-xlsx',
              label: 'Export Excel (.xlsx)',
              icon: <Download className="h-3.5 w-3.5 text-emerald-700" />,
              disabled: !activeCatalogItem,
              onClick: handleExport,
            },
            ...(isSupabaseConfigured
              ? [
                  {
                    id: 'reload-db',
                    label: 'Muat Ulang dari Supabase',
                    icon: <RefreshCw className="h-3.5 w-3.5 text-slate-600" />,
                    disabled: syncStatus === 'syncing' || isLoading,
                    onClick: () => void syncFromSupabase(dataset),
                  },
                ]
              : []),
            {
              id: 'sample-nat',
              label: 'Muat Contoh Nasional (188 Wil)',
              icon: <Trophy className="h-3.5 w-3.5 text-sky-700" />,
              disabled: isLoading,
              onClick: () =>
                void handleLoadSample(
                  SAMPLE_NATIONAL_URL,
                  'Angka_Sementara_26_Oktober_2026_Nasional.csv'
                ),
              dividerBefore: true,
            },
            {
              id: 'clear-ds',
              label: 'Hapus Dataset',
              icon: <Trash2 className="h-3.5 w-3.5 text-rose-600" />,
              tone: 'danger',
              disabled: syncStatus === 'syncing',
              onClick: () => void handleClearDataset(),
              dividerBefore: true,
            },
          ]}
        />

        {/* Quick Matching Commodities Strip when in detection/national mode */}
        {activeSubTab !== 'KALBAR_COMMODITIES' && matchingCatalog.length > 0 && (
          <div className="px-4 py-2 bg-slate-50/70 border-t border-slate-100 flex items-center gap-1.5 overflow-x-auto">
            <span className="text-[11px] font-semibold text-slate-500 whitespace-nowrap shrink-0 mr-1">
              Komoditas:
            </span>
            {matchingCatalog.slice(0, 10).map((item) => {
              const key = `${item.flag}|${item.kode}`;
              const isSelected = key === `${activeCatalogItem?.flag}|${activeCatalogItem?.kode}`;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => {
                    setSelectedCommodityKey(key);
                    setPage(1);
                  }}
                  className={`rounded border px-2 py-0.5 text-[11px] transition-colors whitespace-nowrap shrink-0 ${
                    isSelected
                      ? 'border-slate-900 bg-slate-900 text-white font-bold'
                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100 font-medium'
                  }`}
                >
                  <span className="font-mono opacity-75 mr-1">{item.kode}</span>
                  <span>{item.nama}</span>
                </button>
              );
            })}
          </div>
        )}

        {errorMsg && (
          <div className="px-4 py-2 border-t border-rose-200 bg-rose-50 text-xs font-medium text-rose-800 flex items-center justify-between gap-2">
            <span>{errorMsg}</span>
            <button type="button" onClick={() => setErrorMsg(null)}>
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}
      </div>

      {/* 4 Compact KPI Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-lg border border-slate-200 bg-white px-4 py-3">
          <div className="text-[11px] font-semibold text-slate-500 truncate">
            Rank Prov. Kalbar ({activeCatalogItem?.nama ?? 'Umum'})
          </div>
          <div className="mt-1 text-xl font-extrabold font-mono tabular-nums text-slate-900">
            {kalbarDetection.provRow
              ? `#${kalbarDetection.provRow.rankLevel} / ${kalbarDetection.provRow.totalLevel}`
              : '—'}
          </div>
          <div className="mt-0.5 text-[11px] text-slate-500">
            {kalbarDetection.provRow
              ? `Gabungan #${kalbarDetection.provRow.rankAll} dari ${kalbarDetection.provRow.totalAll} wil`
              : 'Tidak tercatat di level provinsi'}
          </div>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white px-4 py-3">
          <div className="text-[11px] font-semibold text-slate-500">INF(MoM) Prov. Kalbar</div>
          <div
            className={`mt-1 text-xl font-extrabold font-mono tabular-nums ${
              kalbarDetection.provRow
                ? kalbarDetection.provRow.row.infMom > 0
                  ? 'text-rose-700'
                  : kalbarDetection.provRow.row.infMom < 0
                    ? 'text-emerald-700'
                    : 'text-slate-900'
                : 'text-slate-400'
            }`}
          >
            {kalbarDetection.provRow ? formatSignedPct(kalbarDetection.provRow.row.infMom, 2) : '—'}
          </div>
          <div className="mt-0.5 text-[11px] font-mono text-slate-500 tabular-nums">
            {kalbarDetection.provRow
              ? `Andil ${formatAndil(kalbarDetection.provRow.row.andilMom, 4)} · IHK ${formatIndex(
                  kalbarDetection.provRow.row.ihk,
                  2
                )}`
              : '—'}
          </div>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white px-4 py-3">
          <div className="text-[11px] font-semibold text-slate-500">Kab/Kota Kalbar Terpantau</div>
          <div className="mt-1 text-xl font-extrabold font-mono tabular-nums text-slate-900">
            {kalbarDetection.kabRows.length}{' '}
            <span className="text-xs font-medium text-slate-500">wilayah</span>
          </div>
          <div className="mt-0.5 text-[11px] text-slate-500">
            {kalbarDetection.kabRows[0]
              ? `Tertinggi: ${kalbarDetection.kabRows[0].row.namaKota}`
              : 'Tidak ada data Kab/Kota'}
          </div>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white px-4 py-3">
          <div className="text-[11px] font-semibold text-slate-500">Cakupan Dataset Nasional</div>
          <div className="mt-1 text-xl font-extrabold font-mono tabular-nums text-slate-900">
            {index.totalRegions} <span className="text-xs font-medium text-slate-500">wilayah</span>
          </div>
          <div className="mt-0.5 text-[11px] font-mono text-slate-500 tabular-nums">
            {index.provCount} Prov · {index.kabKotaCount} Kab/Kota ·{' '}
            {new Intl.NumberFormat('id-ID').format(dataset.rows.length)} baris
          </div>
        </div>
      </div>

      {/* Sub-Tabs (No Vertical Stacking) */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div
          className="inline-flex flex-wrap items-center gap-1 rounded-lg border border-slate-200 bg-slate-100 p-1"
          role="tablist"
        >
          {(
            [
              { id: 'KALBAR_DETECTION', label: 'Deteksi Kalbar' },
              { id: 'CROSS_REGION', label: 'Peringkat Nasional' },
              { id: 'KALBAR_COMMODITIES', label: 'Sorting Komoditas Kalbar' },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={activeSubTab === t.id}
              onClick={() => setActiveSubTab(t.id)}
              className={`rounded-md px-3 py-1.5 text-xs font-bold transition-colors whitespace-nowrap ${
                activeSubTab === t.id
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {activeCatalogItem && activeSubTab !== 'KALBAR_COMMODITIES' && (
          <div className="text-xs text-slate-600 font-mono">
            Aktif: <strong className="text-slate-900">{activeCatalogItem.kode}</strong> ·{' '}
            <span className="font-sans font-semibold text-slate-800">{activeCatalogItem.nama}</span>{' '}
            <span className="text-slate-400">({getFlagLabel(activeCatalogItem.flag)})</span>
          </div>
        )}
      </div>

      {/* Sub-Tab 1: Deteksi Kalbar */}
      {activeSubTab === 'KALBAR_DETECTION' && activeCatalogItem && (
        <section className="rounded-lg border border-slate-200 bg-white overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                Posisi Kalimantan Barat — {activeCatalogItem.nama}
              </h3>
              <p className="text-[11px] text-slate-500">
                Peringkat INF(MoM) tertinggi ke terendah terhadap seluruh provinsi &amp; kabupaten/kota IHK
              </p>
            </div>
            <span className="text-[11px] font-mono text-slate-500">
              {activeCatalogItem.regionCount} wilayah nasional
            </span>
          </div>

          <div className="p-4 space-y-4">
            {kalbarDetection.provRow ? (
              <div className="rounded-lg border border-slate-200 bg-slate-50/60 p-3.5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="rounded-md bg-slate-900 px-3 py-1.5 text-center text-white shrink-0">
                    <div className="text-[10px] opacity-75">Rank Prov.</div>
                    <div className="font-mono text-base font-extrabold tabular-nums">
                      #{kalbarDetection.provRow.rankLevel}
                      <span className="text-[10px] font-normal opacity-75">
                        /{kalbarDetection.provRow.totalLevel}
                      </span>
                    </div>
                  </div>
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs font-bold text-slate-600">
                        {kalbarDetection.provRow.row.kdKota}
                      </span>
                      <span className="text-sm font-bold text-slate-900">
                        {kalbarDetection.provRow.row.namaKota}
                      </span>
                      {renderKalbarFlagDot('PROV_KALBAR')}
                    </div>
                    <p className="mt-0.5 text-xs text-slate-500 tabular-nums">
                      Peringkat gabungan #{kalbarDetection.provRow.rankAll} dari{' '}
                      {kalbarDetection.provRow.totalAll} wilayah Indonesia
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-5 gap-4 text-right shrink-0">
                  <div>
                    <div className="text-[10.5px] text-slate-500">INF(MoM)</div>
                    <div
                      className={`font-mono text-xs font-extrabold tabular-nums ${
                        kalbarDetection.provRow.row.infMom > 0
                          ? 'text-rose-700'
                          : kalbarDetection.provRow.row.infMom < 0
                            ? 'text-emerald-700'
                            : 'text-slate-700'
                      }`}
                    >
                      {formatSignedPct(kalbarDetection.provRow.row.infMom, 2)}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10.5px] text-slate-500">Andil</div>
                    <div className="font-mono text-xs font-bold text-slate-900 tabular-nums">
                      {formatAndil(kalbarDetection.provRow.row.andilMom, 4)}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10.5px] text-slate-500">IHK</div>
                    <div className="font-mono text-xs font-bold text-slate-900 tabular-nums">
                      {formatIndex(kalbarDetection.provRow.row.ihk, 2)}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10.5px] text-slate-500">YtD</div>
                    <div className="font-mono text-xs font-semibold text-slate-700 tabular-nums">
                      {formatSignedPct(kalbarDetection.provRow.row.infYtd, 2)}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10.5px] text-slate-500">YoY</div>
                    <div className="font-mono text-xs font-semibold text-slate-700 tabular-nums">
                      {formatSignedPct(kalbarDetection.provRow.row.infYoy, 2)}
                    </div>
                  </div>
                </div>
              </div>
            ) : (
              <div className="rounded-md border border-slate-200 bg-slate-50 px-4 py-3 text-xs text-slate-500">
                Komoditas ini tidak tercatat pada Provinsi Kalimantan Barat di file yang diunggah.
              </div>
            )}

            {kalbarDetection.kabRows.length === 0 ? (
              <div className="rounded-md border border-slate-200 bg-slate-50 px-4 py-3 text-xs text-slate-500">
                Tidak ada data Kab/Kota Kalbar untuk komoditas ini.
              </div>
            ) : (
              <div className="overflow-x-auto rounded-lg border border-slate-200">
                <table className="w-full min-w-[680px] text-left border-collapse text-[11px]">
                  <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                    <tr>
                      <th className="py-2 px-2.5 font-semibold">Rank Kab/Kota</th>
                      <th className="py-2 px-2.5 font-semibold">Rank All</th>
                      <th className="py-2 px-2.5 font-semibold">Kode</th>
                      <th className="py-2 px-2.5 font-semibold">Nama Kab/Kota</th>
                      <th className="py-2 px-2.5 font-semibold">Flag</th>
                      <th className="py-2 px-2.5 font-semibold text-right">IHK</th>
                      <th className="py-2 px-2.5 font-semibold text-right">INF(MoM)</th>
                      <th className="py-2 px-2.5 font-semibold text-right">Andil</th>
                      <th className="py-2 px-2.5 font-semibold text-right">INF(YtD)</th>
                      <th className="py-2 px-2.5 font-semibold text-right">INF(YoY)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {kalbarDetection.kabRows.map((item) => (
                      <tr key={item.row.kdKota} className="hover:bg-slate-50 transition-colors">
                        <td className="py-2 px-2.5 font-mono font-bold text-slate-900 tabular-nums">
                          #{item.rankLevel}
                          <span className="text-[10px] font-normal text-slate-400">
                            /{item.totalLevel}
                          </span>
                        </td>
                        <td className="py-2 px-2.5 font-mono text-slate-700 tabular-nums">
                          #{item.rankAll}
                          <span className="text-[10px] text-slate-400">/{item.totalAll}</span>
                        </td>
                        <td className="py-2 px-2.5 font-mono font-semibold text-slate-700">
                          {item.row.kdKota}
                        </td>
                        <td className="py-2 px-2.5 font-semibold text-slate-900">
                          {item.row.namaKota}
                        </td>
                        <td className="py-2 px-2.5">{renderKalbarFlagDot(item.row.kalbarFlag)}</td>
                        <td className="py-2 px-2.5 text-right font-mono tabular-nums text-slate-700">
                          {formatIndex(item.row.ihk, 2)}
                        </td>
                        <td
                          className={`py-2 px-2.5 text-right font-mono font-bold tabular-nums ${
                            item.row.infMom > 0
                              ? 'text-rose-700'
                              : item.row.infMom < 0
                                ? 'text-emerald-700'
                                : 'text-slate-700'
                          }`}
                        >
                          {formatSignedPct(item.row.infMom, 2)}
                        </td>
                        <td className="py-2 px-2.5 text-right font-mono tabular-nums text-slate-800">
                          {formatAndil(item.row.andilMom, 4)}
                        </td>
                        <td className="py-2 px-2.5 text-right font-mono tabular-nums text-slate-700">
                          {formatSignedPct(item.row.infYtd, 2)}
                        </td>
                        <td className="py-2 px-2.5 text-right font-mono tabular-nums text-slate-700">
                          {formatSignedPct(item.row.infYoy, 2)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </section>
      )}

      {/* Sub-Tab 2: Peringkat Nasional */}
      {activeSubTab === 'CROSS_REGION' && (
        <section className="rounded-lg border border-slate-200 bg-white overflow-hidden">
          <div className="border-b border-slate-200 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2">
            <div className="text-xs text-slate-600 tabular-nums">
              <strong className="text-slate-900">
                {activeCatalogItem ? activeCatalogItem.nama : 'Peringkat Lengkap'}
              </strong>{' '}
              · {crossRegionRows.length} wilayah
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex items-center gap-0.5 rounded-md bg-slate-100 p-0.5">
                {(
                  [
                    { id: 'PROVINSI', label: `Provinsi (${index.provCount})` },
                    { id: 'KABKOTA', label: `Kab/Kota (${index.kabKotaCount})` },
                    { id: 'ALL', label: `Semua (${index.totalRegions})` },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => {
                      setScopeFilter(opt.id);
                      setPage(1);
                    }}
                    className={`rounded px-2.5 py-1 text-[11px] font-semibold transition-colors whitespace-nowrap ${
                      scopeFilter === opt.id
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>

              <div className="inline-flex items-center gap-0.5 rounded-md bg-slate-100 p-0.5">
                <button
                  type="button"
                  onClick={() => {
                    setKalbarFilter('ALL');
                    setPage(1);
                  }}
                  className={`rounded px-2.5 py-1 text-[11px] font-semibold transition-colors whitespace-nowrap ${
                    kalbarFilter === 'ALL'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Semua Wilayah
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setKalbarFilter('KALBAR_ONLY');
                    setPage(1);
                  }}
                  className={`rounded px-2.5 py-1 text-[11px] font-semibold transition-colors whitespace-nowrap ${
                    kalbarFilter === 'KALBAR_ONLY'
                      ? 'bg-slate-900 text-white shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Hanya Kalbar
                </button>
              </div>
            </div>
          </div>

          <div className="overflow-auto max-h-[64vh]">
            <table className="w-full min-w-[740px] text-left border-collapse text-[11px]">
              <thead className="sticky top-0 z-10 bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="py-2 px-2.5 font-semibold w-10">No</th>
                  <th className="py-2 px-2.5 font-semibold">Rank MoM</th>
                  <th className="py-2 px-2.5 font-semibold">
                    <button
                      type="button"
                      onClick={() => {
                        crossSort.toggleSort('KODE_KOTA');
                        setPage(1);
                      }}
                      className="inline-flex items-center gap-0.5 hover:text-slate-900"
                    >
                      <span>Kode</span>
                      {renderCrossSortIcon('KODE_KOTA')}
                    </button>
                  </th>
                  <th className="py-2 px-2.5 font-semibold">
                    <button
                      type="button"
                      onClick={() => {
                        crossSort.toggleSort('NAMA_KOTA');
                        setPage(1);
                      }}
                      className="inline-flex items-center gap-1 hover:text-slate-900"
                    >
                      <span>Nama Kota / Provinsi</span>
                      {renderCrossSortIcon('NAMA_KOTA')}
                    </button>
                  </th>
                  <th className="py-2 px-2.5 font-semibold">Status Kalbar</th>
                  <th className="py-2 px-2.5 font-semibold text-right">
                    <button
                      type="button"
                      onClick={() => {
                        crossSort.toggleSort('IHK');
                        setPage(1);
                      }}
                      className="inline-flex items-center gap-0.5 hover:text-slate-900"
                    >
                      <span>IHK</span>
                      {renderCrossSortIcon('IHK')}
                    </button>
                  </th>
                  <th className="py-2 px-2.5 font-semibold text-right">
                    <button
                      type="button"
                      onClick={() => {
                        crossSort.toggleSort('INF_MOM');
                        setPage(1);
                      }}
                      className="inline-flex items-center gap-0.5 hover:text-slate-900"
                    >
                      <span>INF(MoM)</span>
                      {renderCrossSortIcon('INF_MOM')}
                    </button>
                  </th>
                  <th className="py-2 px-2.5 font-semibold text-right">
                    <button
                      type="button"
                      onClick={() => {
                        crossSort.toggleSort('INF_YTD');
                        setPage(1);
                      }}
                      className="inline-flex items-center gap-0.5 hover:text-slate-900"
                    >
                      <span>INF(YtD)</span>
                      {renderCrossSortIcon('INF_YTD')}
                    </button>
                  </th>
                  <th className="py-2 px-2.5 font-semibold text-right">
                    <button
                      type="button"
                      onClick={() => {
                        crossSort.toggleSort('INF_YOY');
                        setPage(1);
                      }}
                      className="inline-flex items-center gap-0.5 hover:text-slate-900"
                    >
                      <span>INF(YoY)</span>
                      {renderCrossSortIcon('INF_YOY')}
                    </button>
                  </th>
                  <th className="py-2 px-2.5 font-semibold text-right">
                    <button
                      type="button"
                      onClick={() => {
                        crossSort.toggleSort('ANDIL_MOM');
                        setPage(1);
                      }}
                      className="inline-flex items-center gap-0.5 hover:text-slate-900"
                    >
                      <span>Andil</span>
                      {renderCrossSortIcon('ANDIL_MOM')}
                    </button>
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {paginatedCrossRows.length === 0 ? (
                  <tr>
                    <td colSpan={10} className="py-8 text-center text-slate-500">
                      Tidak ada baris wilayah untuk filter yang dipilih.
                    </td>
                  </tr>
                ) : (
                  paginatedCrossRows.map(({ displayOrder, row, rankLevel, rankAll }) => {
                    const effectiveRank = scopeFilter === 'ALL' ? rankAll : rankLevel;
                    const rowBg =
                      row.kalbarFlag === 'PROV_KALBAR'
                        ? 'bg-sky-50/70 hover:bg-sky-100/60'
                        : row.kalbarFlag === 'KABKOTA_KALBAR'
                          ? 'bg-amber-50/50 hover:bg-amber-100/50'
                          : 'bg-white hover:bg-slate-50';
                    return (
                      <tr key={`${row.kdKota}-${row.kode}`} className={`${rowBg} transition-colors`}>
                        <td className="py-2 px-2.5 font-mono text-slate-400 tabular-nums">
                          {displayOrder}
                        </td>
                        <td className="py-2 px-2.5 font-mono font-bold text-slate-900 tabular-nums">
                          #{effectiveRank.rank}
                          <span className="text-[10px] font-normal text-slate-400">
                            /{effectiveRank.total}
                          </span>
                        </td>
                        <td className="py-2 px-2.5 font-mono font-semibold text-slate-700">
                          {row.kdKota}
                        </td>
                        <td className="py-2 px-2.5 font-semibold text-slate-900">{row.namaKota}</td>
                        <td className="py-2 px-2.5">{renderKalbarFlagDot(row.kalbarFlag)}</td>
                        <td className="py-2 px-2.5 text-right font-mono tabular-nums text-slate-700">
                          {formatIndex(row.ihk, 2)}
                        </td>
                        <td
                          className={`py-2 px-2.5 text-right font-mono font-bold tabular-nums ${
                            row.infMom > 0
                              ? 'text-rose-700'
                              : row.infMom < 0
                                ? 'text-emerald-700'
                                : 'text-slate-700'
                          }`}
                        >
                          {formatSignedPct(row.infMom, 2)}
                        </td>
                        <td className="py-2 px-2.5 text-right font-mono tabular-nums text-slate-700">
                          {formatSignedPct(row.infYtd, 2)}
                        </td>
                        <td className="py-2 px-2.5 text-right font-mono tabular-nums text-slate-700">
                          {formatSignedPct(row.infYoy, 2)}
                        </td>
                        <td className="py-2 px-2.5 text-right font-mono tabular-nums text-slate-800">
                          {formatAndil(row.andilMom, 4)}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          {crossRegionRows.length > PAGE_SIZE && (
            <div className="border-t border-slate-200 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
              <span className="tabular-nums">
                {showAllRows
                  ? `Menampilkan semua ${crossRegionRows.length} wilayah`
                  : `Halaman ${page} dari ${totalPages} (${crossRegionRows.length} wilayah)`}
              </span>
              <div className="flex items-center gap-1.5">
                {!showAllRows && (
                  <>
                    <button
                      type="button"
                      disabled={page <= 1}
                      onClick={() => setPage((p) => Math.max(1, p - 1))}
                      className="rounded border border-slate-300 bg-white px-2.5 py-1 font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40"
                    >
                      Prev
                    </button>
                    <button
                      type="button"
                      disabled={page >= totalPages}
                      onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                      className="rounded border border-slate-300 bg-white px-2.5 py-1 font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40"
                    >
                      Next
                    </button>
                  </>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setShowAllRows((v) => !v);
                    setPage(1);
                  }}
                  className="rounded border border-slate-300 bg-white px-2.5 py-1 font-semibold text-slate-700 hover:bg-slate-50"
                >
                  {showAllRows ? 'Paginasi (50)' : 'Tampilkan Semua'}
                </button>
              </div>
            </div>
          )}
        </section>
      )}

      {/* Sub-Tab 3: Sorting Komoditas Kalbar */}
      {activeSubTab === 'KALBAR_COMMODITIES' && (
        <section className="rounded-lg border border-slate-200 bg-white overflow-hidden">
          <div className="border-b border-slate-200 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              {index.kalbarRegions.map((reg) => {
                const isActive = reg.kdKota === selectedKalbarRegion;
                return (
                  <button
                    key={reg.kdKota}
                    type="button"
                    onClick={() => setSelectedKalbarRegion(reg.kdKota)}
                    className={`rounded-md border px-2.5 py-1 text-xs font-semibold transition-colors whitespace-nowrap ${
                      isActive
                        ? 'border-slate-900 bg-slate-900 text-white'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <span className="font-mono mr-1 opacity-75">{reg.kdKota}</span>
                    <span>{reg.namaKota}</span>
                  </button>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400" />
                <input
                  type="text"
                  value={kalbarCommoditySearch}
                  onChange={(e) => setKalbarCommoditySearch(e.target.value)}
                  placeholder="Filter komoditas..."
                  className="h-8 w-44 rounded-md border border-slate-300 bg-white pl-7 pr-2.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none"
                />
              </div>

              <select
                aria-label="Filter level flag"
                value={kalbarFlagLevel}
                onChange={(e) => setKalbarFlagLevel(e.target.value as FlagFilter)}
                className="h-8 rounded-md border border-slate-300 bg-white px-2.5 text-xs font-semibold text-slate-800 focus:border-slate-900 focus:outline-none"
              >
                <option value="3">Komoditas (Flag 3)</option>
                <option value="ALL">Semua Level (0–3)</option>
                <option value="0">Umum (Flag 0)</option>
                <option value="1">Kelompok (Flag 1)</option>
                <option value="2">Subkelompok (Flag 2)</option>
              </select>
            </div>
          </div>

          <div className="overflow-auto max-h-[64vh]">
            <table className="w-full min-w-[740px] text-left border-collapse text-[11px]">
              <thead className="sticky top-0 z-10 bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="py-2 px-2.5 font-semibold w-10">No</th>
                  <th className="py-2 px-2.5 font-semibold">
                    <button
                      type="button"
                      onClick={() => kalbarSort.toggleSort('KODE')}
                      className="inline-flex items-center gap-0.5 hover:text-slate-900"
                    >
                      <span>Kode</span>
                      {renderKalbarSortIcon('KODE')}
                    </button>
                  </th>
                  <th className="py-2 px-2.5 font-semibold">
                    <button
                      type="button"
                      onClick={() => kalbarSort.toggleSort('NAMA')}
                      className="inline-flex items-center gap-1 hover:text-slate-900"
                    >
                      <span>Nama Komoditas</span>
                      {renderKalbarSortIcon('NAMA')}
                    </button>
                  </th>
                  <th className="py-2 px-2.5 font-semibold text-right">
                    <button
                      type="button"
                      onClick={() => kalbarSort.toggleSort('IHK')}
                      className="inline-flex items-center gap-0.5 hover:text-slate-900"
                    >
                      <span>IHK</span>
                      {renderKalbarSortIcon('IHK')}
                    </button>
                  </th>
                  <th className="py-2 px-2.5 font-semibold text-right">
                    <button
                      type="button"
                      onClick={() => kalbarSort.toggleSort('INF_MOM')}
                      className="inline-flex items-center gap-0.5 hover:text-slate-900"
                    >
                      <span>INF(MoM)</span>
                      {renderKalbarSortIcon('INF_MOM')}
                    </button>
                  </th>
                  <th className="py-2 px-2.5 font-semibold text-right">
                    <button
                      type="button"
                      onClick={() => kalbarSort.toggleSort('RANK_NASIONAL')}
                      className="inline-flex items-center gap-0.5 hover:text-slate-900"
                    >
                      <span>Rank Nas.</span>
                      {renderKalbarSortIcon('RANK_NASIONAL')}
                    </button>
                  </th>
                  <th className="py-2 px-2.5 font-semibold text-right">
                    <button
                      type="button"
                      onClick={() => kalbarSort.toggleSort('ANDIL_MOM')}
                      className="inline-flex items-center gap-0.5 hover:text-slate-900"
                    >
                      <span>Andil</span>
                      {renderKalbarSortIcon('ANDIL_MOM')}
                    </button>
                  </th>
                  <th className="py-2 px-2.5 font-semibold text-right">
                    <button
                      type="button"
                      onClick={() => kalbarSort.toggleSort('INF_YTD')}
                      className="inline-flex items-center gap-0.5 hover:text-slate-900"
                    >
                      <span>INF(YtD)</span>
                      {renderKalbarSortIcon('INF_YTD')}
                    </button>
                  </th>
                  <th className="py-2 px-2.5 font-semibold text-right">
                    <button
                      type="button"
                      onClick={() => kalbarSort.toggleSort('INF_YOY')}
                      className="inline-flex items-center gap-0.5 hover:text-slate-900"
                    >
                      <span>INF(YoY)</span>
                      {renderKalbarSortIcon('INF_YOY')}
                    </button>
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {kalbarCommodityRows.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="py-8 text-center text-slate-500">
                      Tidak ada komoditas yang cocok dengan filter.
                    </td>
                  </tr>
                ) : (
                  kalbarCommodityRows.map(({ row, rankLevel }, idx) => (
                    <tr
                      key={`${row.flag}-${row.kode}`}
                      onClick={() => {
                        setSelectedCommodityKey(`${row.flag}|${row.kode}`);
                        setSearchQuery(row.nama);
                        setScopeFilter(row.regionLevel);
                        setActiveSubTab('CROSS_REGION');
                        setPage(1);
                      }}
                      className="cursor-pointer hover:bg-sky-50/50 transition-colors"
                      title="Klik untuk melihat posisi peringkat nasional komoditas ini"
                    >
                      <td className="py-2 px-2.5 font-mono text-slate-400 tabular-nums">
                        {idx + 1}
                      </td>
                      <td className="py-2 px-2.5 font-mono font-semibold text-slate-700">
                        {row.kode}
                      </td>
                      <td className="py-2 px-2.5 font-semibold text-slate-900">{row.nama}</td>
                      <td className="py-2 px-2.5 text-right font-mono tabular-nums text-slate-700">
                        {formatIndex(row.ihk, 2)}
                      </td>
                      <td
                        className={`py-2 px-2.5 text-right font-mono font-bold tabular-nums ${
                          row.infMom > 0
                            ? 'text-rose-700'
                            : row.infMom < 0
                              ? 'text-emerald-700'
                              : 'text-slate-700'
                        }`}
                      >
                        {formatSignedPct(row.infMom, 2)}
                      </td>
                      <td className="py-2 px-2.5 text-right font-mono font-bold text-sky-700 tabular-nums">
                        #{rankLevel.rank}
                        <span className="text-[10px] font-normal text-slate-400">
                          /{rankLevel.total}
                        </span>
                      </td>
                      <td className="py-2 px-2.5 text-right font-mono tabular-nums text-slate-800">
                        {formatAndil(row.andilMom, 4)}
                      </td>
                      <td className="py-2 px-2.5 text-right font-mono tabular-nums text-slate-700">
                        {formatSignedPct(row.infYtd, 2)}
                      </td>
                      <td className="py-2 px-2.5 text-right font-mono tabular-nums text-slate-700">
                        {formatSignedPct(row.infYoy, 2)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          <div className="border-t border-slate-200 px-4 py-2 flex items-center justify-between text-[11px] text-slate-500">
            <span>
              {activeKalbarRegionInfo?.kdKota} — {activeKalbarRegionInfo?.namaKota}
            </span>
            <span className="tabular-nums">{kalbarCommodityRows.length} item</span>
          </div>
        </section>
      )}
    </div>
  );
};
