import React, { useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Columns3,
  CopyCheck,
  Database,
  Download,
  FileJson,
  FileSpreadsheet,
  FolderPlus,
  HardDrive,
  Loader2,
  Trash2,
  Upload,
  UploadCloud,
  X,
} from 'lucide-react';
import type {
  ParsedSheetPreview,
  RilisColumnField,
  RilisDatabaseState,
  RilisInflasiRecord,
  RilisUploadMode,
} from '../../types/rilisInflasi';
import { BULAN_OPTIONS } from '../../data/regions';
import type { SupabaseConnectionStatus } from '../../lib/supabase';
import {
  computeCoverageMatrix,
  formatFullBulanTahun,
  getMissingRequiredFields,
  inspectRilisFiles,
  isKalbarOrNasionalBenchmark,
  isKalbarRilisRegion,
  KALBAR_PROVINCE_CODE,
} from '../../utils/rilisInflasiParser';

interface KelolaDataModalProps {
  isOpen: boolean;
  dbState: RilisDatabaseState;
  connectionStatus: SupabaseConnectionStatus;
  isSyncing: boolean;
  syncError: string | null;
  onClose: () => void;
  onImportWithMode: (
    previews: ParsedSheetPreview[],
    mode: RilisUploadMode
  ) => Promise<{
    totalRows: number;
    insertedCount: number;
    overwrittenCount: number;
    mode: RilisUploadMode;
    periodsCovered: string[];
  }>;
  onLoadSampleDataset: (kind: 'ALL_SAMPLES' | 'BPS_PUSAT_OKT2026') => Promise<void>;
  onDeletePeriod: (tahun: number, bulan: number) => Promise<void>;
  onRestoreBackupJson: (restored: RilisDatabaseState) => Promise<void>;
  onClearDatabase: () => Promise<void>;
  embedded?: boolean;
}

type DrawerTab = 'import' | 'kelengkapan';

const MONTH_SHORT = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'Mei',
  'Jun',
  'Jul',
  'Agu',
  'Sep',
  'Okt',
  'Nov',
  'Des',
];

const FIELD_DEFINITIONS: Array<{
  field: RilisColumnField;
  label: string;
  required?: boolean;
}> = [
  { field: 'tahun', label: 'Tahun', required: true },
  { field: 'bulan', label: 'Bulan', required: true },
  { field: 'kodeKota', label: 'Kode Wilayah', required: true },
  { field: 'namaKota', label: 'Nama Wilayah' },
  { field: 'provinsiNama', label: 'Provinsi' },
  { field: 'kodeKomoditas', label: 'Kode Komoditas', required: true },
  { field: 'namaKomoditas', label: 'Nama Komoditas' },
  { field: 'flag', label: 'Flag / Level' },
  { field: 'kelompokNama', label: 'Kelompok Pengeluaran' },
  { field: 'nk', label: 'NK (Nilai Konsumsi)' },
  { field: 'bobotSbh', label: 'Bobot SBH (%)' },
  { field: 'ihk', label: 'IHK' },
  { field: 'infMom', label: 'Inflasi MtM (%)', required: true },
  { field: 'infYtd', label: 'Inflasi YtD (%)' },
  { field: 'infYoy', label: 'Inflasi YoY (%)' },
  { field: 'andilMom', label: 'Andil MtM' },
  { field: 'andilYtd', label: 'Andil YtD' },
  { field: 'andilYoy', label: 'Andil YoY' },
];

export const KelolaDataModal: React.FC<KelolaDataModalProps> = ({
  isOpen,
  dbState,
  connectionStatus,
  isSyncing,
  syncError,
  onClose,
  onImportWithMode,
  onLoadSampleDataset,
  onDeletePeriod,
  onRestoreBackupJson,
  onClearDatabase,
  embedded = false,
}) => {
  const [activeTab, setActiveTab] = useState<DrawerTab>('import');
  const [uploadMode, setUploadMode] = useState<RilisUploadMode>('BASELINE');
  const [showMapper, setShowMapper] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [isLoadingSample, setIsLoadingSample] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  // Column Mapper state inside Drawer
  const [mapperMode, setMapperMode] = useState<RilisUploadMode>('BASELINE');
  const [mapperPreviews, setMapperPreviews] = useState<ParsedSheetPreview[]>([]);
  const [activeSheetIdx, setActiveSheetIdx] = useState(0);

  // Ringkasan Kelengkapan state
  const [selectedPeriodKey, setSelectedPeriodKey] = useState<string | null>(null);
  const [confirmDeletePeriod, setConfirmDeletePeriod] = useState(false);
  const [confirmClearAll, setConfirmClearAll] = useState(false);

  const uploadInputRef = useRef<HTMLInputElement | null>(null);
  const mapperInputRef = useRef<HTMLInputElement | null>(null);
  const restoreInputRef = useRef<HTMLInputElement | null>(null);

  const periodMatrixStats = useMemo(() => {
    const map = new Map<
      string,
      {
        tahun: number;
        bulan: number;
        regions: Set<string>;
        rowCount: number;
      }
    >();
    const yearsSet = new Set<number>([2024, 2025, 2026]);

    for (const r of dbState.records) {
      if (!isKalbarRilisRegion(r)) continue;
      yearsSet.add(r.tahun);
      const key = `${r.tahun}-${String(r.bulan).padStart(2, '0')}`;
      let entry = map.get(key);
      if (!entry) {
        entry = { tahun: r.tahun, bulan: r.bulan, regions: new Set(), rowCount: 0 };
        map.set(key, entry);
      }
      entry.regions.add(r.kodeKota === '6100' ? KALBAR_PROVINCE_CODE : r.kodeKota);
      entry.rowCount++;
    }

    const years = Array.from(yearsSet).sort((a, b) => a - b);
    return { map, years };
  }, [dbState.records]);

  const regionCoverages = useMemo(
    () => computeCoverageMatrix(dbState.records).filter((r) => r.isKalbar),
    [dbState.records]
  );

  const selectedPeriodMeta = useMemo(() => {
    if (!selectedPeriodKey) return null;
    const entry = periodMatrixStats.map.get(selectedPeriodKey);
    if (!entry) return null;
    return {
      ...entry,
      key: selectedPeriodKey,
      label: formatFullBulanTahun(entry.tahun, entry.bulan),
    };
  }, [selectedPeriodKey, periodMatrixStats]);

  if (!isOpen && !embedded) return null;

  const processUpload = async (
    fileList: FileList | File[],
    mode: RilisUploadMode,
    openMapperDirectly = false
  ) => {
    const files = Array.from(fileList);
    if (files.length === 0) return;

    setFeedback(null);
    setIsProcessing(true);
    try {
      const items = files.map((file) => ({ file, fileName: file.name }));
      const previews = await inspectRilisFiles(items);
      if (previews.length === 0) {
        throw new Error(
          'Tidak ditemukan sheet atau baris tabel yang valid pada file yang diunggah.'
        );
      }

      const hasCriticalMissing = previews.some((p) => p.missingRequiredFields.length > 0);
      if (openMapperDirectly || hasCriticalMissing) {
        setMapperMode(mode);
        setMapperPreviews(previews);
        setActiveSheetIdx(0);
        setActiveTab('import');
        setShowMapper(true);
        if (hasCriticalMissing) {
          setFeedback({
            type: 'error',
            message:
              'Sebagian kolom wajib tidak terdeteksi otomatis. Sesuaikan pemetaan kolom di bawah ini lalu klik Impor.',
          });
        }
        return;
      }

      const result = await onImportWithMode(previews, mode);
      setMapperPreviews(previews);
      setMapperMode(mode);
      setActiveSheetIdx(0);
      setShowMapper(false);
      setFeedback({
        type: 'success',
        message: `${
          mode === 'BASELINE' ? 'LK Gabungan (Baseline)' : 'Rilis Bulan Berjalan'
        } berhasil disimpan (${result.totalRows.toLocaleString(
          'id-ID'
        )} baris: ${result.insertedCount.toLocaleString(
          'id-ID'
        )} baru, ${result.overwrittenCount.toLocaleString('id-ID')} diperbarui).`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        message:
          err instanceof Error
            ? err.message
            : 'Gagal memproses file Excel/CSV. Pastikan format kolom sesuai standar BPS atau LK Gabungan.',
      });
    } finally {
      setIsProcessing(false);
      if (uploadInputRef.current) uploadInputRef.current.value = '';
      if (mapperInputRef.current) mapperInputRef.current.value = '';
    }
  };

  const handleLoadSample = async (kind: 'ALL_SAMPLES' | 'BPS_PUSAT_OKT2026') => {
    setFeedback(null);
    setIsLoadingSample(true);
    try {
      await onLoadSampleDataset(kind);
      setFeedback({
        type: 'success',
        message:
          kind === 'BPS_PUSAT_OKT2026'
            ? 'Sampel Rilis BPS Pusat Okt 2026 (Kalbar) berhasil dimuat ke database.'
            : 'Sampel LK Gabungan (Baseline) berhasil dimuat ke database.',
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Gagal memuat dataset sampel.',
      });
    } finally {
      setIsLoadingSample(false);
    }
  };

  const handleBackupJson = () => {
    const payload: RilisDatabaseState = {
      ...dbState,
      updatedAt: new Date().toISOString(),
    };
    const json = JSON.stringify(payload, null, 2);
    const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const dateStamp = new Date().toISOString().slice(0, 10);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Backup_Rilis_IHK_Kalbar_${dateStamp}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleRestoreJsonFile = async (files: FileList | null) => {
    const file = files?.[0];
    if (!file) return;
    setFeedback(null);
    setIsProcessing(true);
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as Partial<RilisDatabaseState>;
      if (!parsed || !Array.isArray(parsed.records)) {
        throw new Error('Format file JSON tidak valid.');
      }
      const validRecords = (parsed.records as RilisInflasiRecord[]).filter(
        (r) =>
          r &&
          typeof r.tahun === 'number' &&
          typeof r.bulan === 'number' &&
          typeof r.kodeKota === 'string' &&
          isKalbarOrNasionalBenchmark(r)
      );
      if (validRecords.length === 0) {
        throw new Error('Tidak ada baris data IHK Kalimantan Barat pada file backup JSON.');
      }

      const restoredState: RilisDatabaseState = {
        version: typeof parsed.version === 'number' ? parsed.version : 1,
        updatedAt: new Date().toISOString(),
        records: validRecords,
        uploadLogs: Array.isArray(parsed.uploadLogs) ? parsed.uploadLogs : [],
        lockedSbhCodes: Array.isArray(parsed.lockedSbhCodes) ? parsed.lockedSbhCodes : [],
      };
      await onRestoreBackupJson(restoredState);
      setFeedback({
        type: 'success',
        message: `Restore JSON berhasil: ${validRecords.length.toLocaleString(
          'id-ID'
        )} baris dipulihkan.`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Gagal membaca file backup JSON.',
      });
    } finally {
      setIsProcessing(false);
      if (restoreInputRef.current) restoreInputRef.current.value = '';
    }
  };

  const currentMapperSheet = mapperPreviews[activeSheetIdx] ?? mapperPreviews[0];
  const anyMapperMissing = mapperPreviews.some((p) => p.missingRequiredFields.length > 0);
  const totalMapperRows = mapperPreviews.reduce((acc, p) => acc + p.totalDataRows, 0);

  const updateCurrentMapperSheet = (
    updater: (sheet: ParsedSheetPreview) => ParsedSheetPreview
  ) => {
    setMapperPreviews((prev) =>
      prev.map((s, idx) => {
        if (idx !== activeSheetIdx) return s;
        const updated = updater(s);
        return {
          ...updated,
          missingRequiredFields: getMissingRequiredFields(
            updated.mapping,
            updated.fallbackTahun,
            updated.fallbackBulan,
            updated.fallbackKodeKota
          ),
        };
      })
    );
  };

  const applyMappingToAllSheets = () => {
    if (!currentMapperSheet) return;
    const template = currentMapperSheet.mapping;
    setMapperPreviews((prev) =>
      prev.map((s) => {
        const cloned = { ...template };
        return {
          ...s,
          mapping: cloned,
          missingRequiredFields: getMissingRequiredFields(
            cloned,
            s.fallbackTahun,
            s.fallbackBulan,
            s.fallbackKodeKota
          ),
        };
      })
    );
  };

  const handleConfirmMapperImport = async () => {
    if (mapperPreviews.length === 0 || anyMapperMissing) return;
    setFeedback(null);
    setIsProcessing(true);
    try {
      const result = await onImportWithMode(mapperPreviews, mapperMode);
      setFeedback({
        type: 'success',
        message: `Impor berhasil (${result.totalRows.toLocaleString(
          'id-ID'
        )} baris: ${result.insertedCount.toLocaleString(
          'id-ID'
        )} baru, ${result.overwrittenCount.toLocaleString('id-ID')} diperbarui).`,
      });
      setShowMapper(false);
      setActiveTab('kelengkapan');
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Gagal mengimpor data.',
      });
    } finally {
      setIsProcessing(false);
    }
  };

  const renderUploadPanel = () => {
    const isBaseline = uploadMode === 'BASELINE';
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-slate-900">
              {isBaseline
                ? 'LK Gabungan (Baseline Multi-Tahun & Multi-Sheet)'
                : 'Rilis Bulan Berjalan (BPS Pusat / Daerah)'}
            </h3>
            <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">
              {isBaseline
                ? 'Membaca seluruh sheet historis lintas bulan & Kab/Kota Kalbar secara otomatis.'
                : 'Mencocokkan kolom standar BPS dan melakukan upsert (menambah atau menimpa revisi).'}
            </p>
          </div>

          <div className="inline-flex rounded-lg border border-slate-200 bg-slate-100 p-0.5 shrink-0">
            <button
              type="button"
              onClick={() => setUploadMode('BASELINE')}
              className={`rounded-md px-3 py-1 text-xs font-semibold transition-colors ${
                isBaseline
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              LK Gabungan
            </button>
            <button
              type="button"
              onClick={() => setUploadMode('BULANAN')}
              className={`rounded-md px-3 py-1 text-xs font-semibold transition-colors ${
                !isBaseline
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Rilis Bulanan
            </button>
          </div>
        </div>

        <div
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={(e) => {
            e.preventDefault();
            setIsDragging(false);
          }}
          onDrop={(e) => {
            e.preventDefault();
            e.stopPropagation();
            setIsDragging(false);
            if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
              void processUpload(e.dataTransfer.files, uploadMode, false);
            }
          }}
          onClick={() => !isProcessing && uploadInputRef.current?.click()}
          className={`cursor-pointer rounded-xl border-2 border-dashed px-6 py-8 text-center transition-colors ${
            isDragging
              ? 'border-sky-500 bg-sky-50/50'
              : 'border-slate-300 bg-slate-50/60 hover:border-slate-400 hover:bg-slate-50'
          }`}
        >
          <input
            ref={uploadInputRef}
            type="file"
            multiple
            accept=".xlsx,.xls,.csv,.tsv"
            onChange={(e) =>
              e.target.files && void processUpload(e.target.files, uploadMode, false)
            }
            className="hidden"
          />
          <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-lg bg-white border border-slate-200 text-slate-700">
            {isProcessing ? (
              <Loader2 className="h-5 w-5 animate-spin text-sky-700" />
            ) : (
              <UploadCloud className="h-5 w-5" />
            )}
          </div>
          <div className="mt-2.5 text-sm font-bold text-slate-900">
            {isProcessing
              ? 'Memproses dan menyimpan ke database...'
              : 'Tarik & lepas file Excel/CSV di sini, atau klik untuk memilih'}
          </div>
          <p className="mt-1 text-xs text-slate-500">
            Mendukung <code>.xlsx</code>, <code>.xls</code>, <code>.csv</code> · Deteksi otomatis kolom standar BPS
          </p>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100 text-xs">
          <button
            type="button"
            onClick={() => {
              setMapperMode(uploadMode);
              setShowMapper((prev) => !prev);
            }}
            className="inline-flex items-center gap-1.5 font-semibold text-slate-600 hover:text-slate-900"
          >
            <Columns3 className="h-3.5 w-3.5" />
            <span>{showMapper ? 'Sembunyikan Pemetaan Kolom' : 'Periksa Pemetaan Kolom Manual'}</span>
          </button>

          <button
            type="button"
            disabled={isLoadingSample || isProcessing}
            onClick={() =>
              void handleLoadSample(isBaseline ? 'ALL_SAMPLES' : 'BPS_PUSAT_OKT2026')
            }
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            {isLoadingSample ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : isBaseline ? (
              <FolderPlus className="h-3.5 w-3.5 text-slate-600" />
            ) : (
              <FileSpreadsheet className="h-3.5 w-3.5 text-slate-600" />
            )}
            <span>
              {isBaseline ? 'Muat Sampel LK Gabungan' : 'Muat Sampel BPS Okt 2026'}
            </span>
          </button>
        </div>
      </div>
    );
  };

  return (
    <div
      className={
        embedded
          ? 'rounded-lg border border-slate-200 bg-slate-50 overflow-hidden flex flex-col'
          : 'fixed inset-0 z-50 flex justify-end bg-slate-900/40 backdrop-blur-[1px]'
      }
      role={embedded ? undefined : 'dialog'}
      aria-modal={embedded ? undefined : 'true'}
      aria-labelledby="kelola-database-title"
    >
      {/* Backdrop click to close */}
      {!embedded && <div className="flex-1" onClick={onClose} aria-hidden="true" />}

      {/* Slide-Over Drawer or Embedded Panel */}
      <div
        className={
          embedded
            ? 'w-full flex flex-col bg-slate-50'
            : 'w-full max-w-4xl h-full flex flex-col bg-slate-50 border-l border-slate-200 shadow-2xl'
        }
      >
        {/* Drawer Header */}
        <div
          className={`flex items-center justify-between gap-4 border-b border-slate-200 bg-white ${
            embedded ? 'px-4 py-3' : 'px-6 py-4'
          }`}
        >
          <div className="min-w-0">
            <h2
              id="kelola-database-title"
              className={`${embedded ? 'text-sm' : 'text-base'} font-bold text-slate-900`}
            >
              {embedded
                ? 'Database LK BRS & Rilis Inflasi Kalbar (6100)'
                : 'Kelola Database Inflasi Kalbar (6100)'}
            </h2>
            <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-slate-500">
              <span className="font-mono tabular-nums font-semibold text-slate-700">
                {dbState.records.length.toLocaleString('id-ID')} baris tersimpan
              </span>
              <span aria-hidden="true">·</span>
              <span className="inline-flex items-center gap-1">
                {isSyncing ? (
                  <>
                    <Loader2 className="h-3 w-3 animate-spin text-sky-700" />
                    <span>Menyinkronkan...</span>
                  </>
                ) : connectionStatus === 'connected' ? (
                  <>
                    <Database className="h-3 w-3 text-emerald-600" />
                    <span>IndexedDB + Supabase Aktif</span>
                  </>
                ) : (
                  <>
                    <HardDrive className="h-3 w-3 text-slate-500" />
                    <span>Penyimpanan Lokal Permanen</span>
                  </>
                )}
              </span>
            </div>
          </div>

          {!embedded && (
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-200 bg-white p-2 text-slate-500 hover:bg-slate-50 hover:text-slate-900 transition-colors"
              aria-label="Tutup Kelola Database"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        {/* Drawer 2-Tab Bar */}
        <div className="bg-white border-b border-slate-200 px-6 flex items-center gap-5 overflow-x-auto">
          {(
            [
              { id: 'import', label: 'Import & Update Data' },
              { id: 'kelengkapan', label: 'Matriks Kelengkapan & Kelola Periode' },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setActiveTab(t.id)}
              className={`border-b-2 py-2.5 text-xs font-bold transition-colors whitespace-nowrap shrink-0 ${
                activeTab === t.id
                  ? 'border-slate-900 text-slate-900'
                  : 'border-transparent text-slate-500 hover:text-slate-900'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {/* Drawer Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-5">
          {syncError && (
            <div className="rounded-xl border border-amber-200 bg-amber-50/70 px-4 py-3 text-xs text-amber-900">
              Catatan Sinkronisasi: {syncError} (Data tetap tersimpan aman di IndexedDB lokal).
            </div>
          )}

          {feedback && (
            <div
              className={`rounded-xl border px-4 py-3 text-xs flex items-start gap-2.5 ${
                feedback.type === 'success'
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                  : 'border-rose-200 bg-rose-50 text-rose-800'
              }`}
            >
              {feedback.type === 'success' ? (
                <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5" />
              ) : (
                <AlertCircle className="h-4 w-4 text-rose-600 shrink-0 mt-0.5" />
              )}
              <span className="font-medium leading-relaxed">{feedback.message}</span>
            </div>
          )}

          {activeTab === 'import' && (
            <div className="space-y-4">
              {renderUploadPanel()}

              {showMapper && (
                <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h3 className="text-sm font-bold text-slate-900">
                        Column Mapper &amp; Pratinjau Impor
                      </h3>
                      <p className="text-xs text-slate-500 mt-0.5">
                        Sesuaikan pemetaan header kolom atau nilai default sheet jika format file berbeda dari standar BPS.
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <div className="inline-flex rounded-lg bg-slate-100 p-0.5">
                        {(['BASELINE', 'BULANAN'] as RilisUploadMode[]).map((m) => (
                          <button
                            key={`mm-${m}`}
                            type="button"
                            onClick={() => setMapperMode(m)}
                            className={`rounded-md px-2.5 py-1 text-xs font-semibold ${
                              mapperMode === m
                                ? 'bg-white text-slate-900 shadow-xs'
                                : 'text-slate-600'
                            }`}
                          >
                            {m === 'BASELINE' ? 'Baseline' : 'Bulanan'}
                          </button>
                        ))}
                      </div>
                      <input
                        ref={mapperInputRef}
                        type="file"
                        multiple
                        accept=".xlsx,.xls,.csv,.tsv"
                        onChange={(e) =>
                          e.target.files && void processUpload(e.target.files, mapperMode, true)
                        }
                        className="hidden"
                      />
                      <button
                        type="button"
                        onClick={() => mapperInputRef.current?.click()}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                      >
                        <Upload className="h-3.5 w-3.5" />
                        <span>Pilih File ke Mapper</span>
                      </button>
                    </div>
                  </div>

                  {!currentMapperSheet ? (
                    <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50/60 p-6 text-center space-y-1.5">
                      <Columns3 className="h-5 w-5 text-slate-400 mx-auto" />
                      <div className="text-xs font-semibold text-slate-700">
                        Belum ada sheet yang dimuat di Column Mapper
                      </div>
                      <p className="text-xs text-slate-500">
                        Klik <strong>Pilih File ke Mapper</strong> di atas untuk memeriksa pemetaan kolom sebelum impor.
                      </p>
                    </div>
                  ) : (
                    <div className="space-y-4">
                      {mapperPreviews.length > 1 && (
                        <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
                          {mapperPreviews.map((sheet, idx) => (
                            <button
                              key={sheet.sheetId}
                              type="button"
                              onClick={() => setActiveSheetIdx(idx)}
                              className={`rounded-lg px-2.5 py-1 text-xs font-semibold whitespace-nowrap ${
                                idx === activeSheetIdx
                                  ? 'bg-slate-900 text-white'
                                  : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                              }`}
                            >
                              {sheet.fileName} [{sheet.sheetName}] ({sheet.totalDataRows})
                            </button>
                          ))}
                        </div>
                      )}

                      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs">
                        <span className="text-slate-700">
                          Sheet aktif: <strong>{currentMapperSheet.sheetName}</strong> (
                          {currentMapperSheet.totalDataRows.toLocaleString('id-ID')} baris)
                          {currentMapperSheet.missingRequiredFields.length > 0 && (
                            <span className="ml-2 text-rose-600 font-semibold">
                              · Wajib dilengkapi: {currentMapperSheet.missingRequiredFields.join(', ')}
                            </span>
                          )}
                        </span>
                        {mapperPreviews.length > 1 && (
                          <button
                            type="button"
                            onClick={applyMappingToAllSheets}
                            className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                          >
                            <CopyCheck className="h-3.5 w-3.5" />
                            <span>Terapkan ke Semua Sheet</span>
                          </button>
                        )}
                      </div>

                      {/* Fallback values */}
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                            Default Tahun
                          </label>
                          <input
                            type="number"
                            placeholder="cth: 2026"
                            value={currentMapperSheet.fallbackTahun ?? ''}
                            onChange={(e) =>
                              updateCurrentMapperSheet((s) => ({
                                ...s,
                                fallbackTahun: e.target.value ? Number(e.target.value) : null,
                              }))
                            }
                            className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-mono"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                            Default Bulan
                          </label>
                          <select
                            value={currentMapperSheet.fallbackBulan ?? ''}
                            onChange={(e) =>
                              updateCurrentMapperSheet((s) => ({
                                ...s,
                                fallbackBulan: e.target.value ? Number(e.target.value) : null,
                              }))
                            }
                            className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
                          >
                            <option value="">-- Dari Kolom --</option>
                            {BULAN_OPTIONS.map((b) => (
                              <option key={b.value} value={b.value}>
                                {b.value} - {b.label}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                            Default Kode Wilayah
                          </label>
                          <input
                            type="text"
                            placeholder="cth: 6100"
                            value={currentMapperSheet.fallbackKodeKota}
                            onChange={(e) =>
                              updateCurrentMapperSheet((s) => ({
                                ...s,
                                fallbackKodeKota: e.target.value,
                              }))
                            }
                            className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-mono"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                            Default Nama Wilayah
                          </label>
                          <input
                            type="text"
                            placeholder="cth: PROV KALBAR"
                            value={currentMapperSheet.fallbackNamaKota}
                            onChange={(e) =>
                              updateCurrentMapperSheet((s) => ({
                                ...s,
                                fallbackNamaKota: e.target.value,
                              }))
                            }
                            className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
                          />
                        </div>
                      </div>

                      {/* Dense 2-column field mapping grid */}
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {FIELD_DEFINITIONS.map((def) => {
                          const mappedIdx = currentMapperSheet.mapping[def.field];
                          const isMapped = mappedIdx !== null;
                          return (
                            <div
                              key={def.field}
                              className={`flex items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 ${
                                isMapped
                                  ? 'border-emerald-200 bg-emerald-50/20'
                                  : 'border-slate-200 bg-white'
                              }`}
                            >
                              <label
                                htmlFor={`drawer-map-${def.field}`}
                                className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 truncate"
                              >
                                <span
                                  className={`h-1.5 w-1.5 rounded-full shrink-0 ${
                                    isMapped ? 'bg-emerald-500' : 'bg-slate-300'
                                  }`}
                                />
                                <span className="truncate">
                                  {def.label}
                                  {def.required && <span className="text-rose-600 ml-0.5">*</span>}
                                </span>
                              </label>
                              <select
                                id={`drawer-map-${def.field}`}
                                value={mappedIdx === null ? '' : String(mappedIdx)}
                                onChange={(e) => {
                                  const val =
                                    e.target.value === '' ? null : Number(e.target.value);
                                  updateCurrentMapperSheet((s) => ({
                                    ...s,
                                    mapping: { ...s.mapping, [def.field]: val },
                                  }));
                                }}
                                className="w-40 rounded-md border border-slate-200 bg-white px-2 py-1 text-xs text-slate-900"
                              >
                                <option value="">(Kosong)</option>
                                {currentMapperSheet.headers.map((h, idx) => (
                                  <option key={`${def.field}-${idx}`} value={idx}>
                                    [{idx + 1}] {h || `Kolom ${idx + 1}`}
                                  </option>
                                ))}
                              </select>
                            </div>
                          );
                        })}
                      </div>

                      {/* Capped Sample preview */}
                      <div className="max-h-56 overflow-auto rounded-lg border border-slate-200">
                        <table className="min-w-full text-xs border-collapse">
                          <thead className="sticky top-0 bg-slate-50 text-slate-700 border-b border-slate-200">
                            <tr>
                              {currentMapperSheet.headers.map((h, idx) => (
                                <th
                                  key={`mh-${idx}`}
                                  className="px-2.5 py-1.5 text-left font-semibold whitespace-nowrap border-r border-slate-200 last:border-r-0"
                                >
                                  {h || `Col ${idx + 1}`}
                                </th>
                              ))}
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {currentMapperSheet.sampleRows.map((row, rIdx) => (
                              <tr key={`mr-${rIdx}`}>
                                {currentMapperSheet.headers.map((_, cIdx) => (
                                  <td
                                    key={`mc-${rIdx}-${cIdx}`}
                                    className="px-2.5 py-1.5 text-slate-600 whitespace-nowrap max-w-[180px] truncate border-r border-slate-100 last:border-r-0"
                                  >
                                    {row[cIdx] ?? ''}
                                  </td>
                                ))}
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>

                      <div className="flex justify-end pt-2">
                        <button
                          type="button"
                          onClick={handleConfirmMapperImport}
                          disabled={isProcessing || anyMapperMissing}
                          className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-bold text-white hover:bg-slate-800 disabled:opacity-50"
                        >
                          {isProcessing
                            ? 'Menyimpan...'
                            : `Impor ${totalMapperRows.toLocaleString('id-ID')} Baris ke Database`}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Tab 2: Matriks Kelengkapan & Kelola Periode */}
          {activeTab === 'kelengkapan' && (
            <div className="space-y-5">
              {/* Visual Year x Month Matrix */}
              <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h3 className="text-sm font-bold text-slate-900">
                      Matriks Kelengkapan Data (Tahun × Bulan)
                    </h3>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Klik kotak bulan untuk memeriksa atau menghapus periode jika terjadi salah unggah.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-3 text-[11px] font-medium text-slate-600">
                    <span className="inline-flex items-center gap-1.5">
                      <span className="h-2 w-2 rounded-full bg-emerald-500 inline-block" />
                      Lengkap (6/6)
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="h-2 w-2 rounded-full bg-amber-400 inline-block" />
                      Sebagian
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="h-2 w-2 rounded-full bg-slate-300 inline-block" />
                      Kosong
                    </span>
                  </div>
                </div>

                <div className="space-y-2 overflow-x-auto">
                  {periodMatrixStats.years.map((year) => (
                    <div key={`cal-${year}`} className="flex items-center gap-2 min-w-[640px]">
                      <div className="w-12 shrink-0 font-mono text-xs font-bold text-slate-800 tabular-nums">
                        {year}
                      </div>
                      <div className="grid grid-cols-12 gap-1.5 flex-1">
                        {MONTH_SHORT.map((mLabel, idx) => {
                          const monthNum = idx + 1;
                          const key = `${year}-${String(monthNum).padStart(2, '0')}`;
                          const entry = periodMatrixStats.map.get(key);
                          const regionCount = entry?.regions.size ?? 0;
                          const isComplete = regionCount >= 6;
                          const isPartial = regionCount > 0 && regionCount < 6;
                          const isSelected = selectedPeriodKey === key;

                          return (
                            <button
                              key={key}
                              type="button"
                              disabled={!entry}
                              onClick={() => {
                                setSelectedPeriodKey(isSelected ? null : key);
                                setConfirmDeletePeriod(false);
                              }}
                              className={`rounded-lg border px-1.5 py-2 text-center transition-all ${
                                isSelected ? 'ring-2 ring-slate-900 ring-offset-1' : ''
                              } ${
                                entry
                                  ? 'border-slate-200 bg-white text-slate-800 hover:bg-slate-50'
                                  : 'border-slate-200/70 bg-slate-50/50 text-slate-400 cursor-default'
                              }`}
                            >
                              <div className="inline-flex items-center justify-center gap-1 text-[11px] font-bold leading-none">
                                <span
                                  className={`h-1.5 w-1.5 rounded-full ${
                                    isComplete
                                      ? 'bg-emerald-500'
                                      : isPartial
                                      ? 'bg-amber-400'
                                      : 'bg-slate-300'
                                  }`}
                                />
                                <span>{mLabel}</span>
                              </div>
                              <div className="mt-1 font-mono text-[10px] tabular-nums leading-none text-slate-500">
                                {entry ? `${regionCount}/6` : '—'}
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>

                {selectedPeriodMeta && (
                  <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
                    <div className="text-xs text-slate-700">
                      <span className="font-bold text-slate-900">{selectedPeriodMeta.label}</span>
                      <span className="mx-2 text-slate-300">·</span>
                      <span className="font-mono tabular-nums">
                        {selectedPeriodMeta.regions.size} wilayah Kalbar ({selectedPeriodMeta.rowCount.toLocaleString('id-ID')} baris)
                      </span>
                    </div>

                    {!confirmDeletePeriod ? (
                      <button
                        type="button"
                        onClick={() => setConfirmDeletePeriod(true)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-rose-600 hover:bg-rose-50 whitespace-nowrap"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        <span>Hapus Periode</span>
                      </button>
                    ) : (
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-medium text-rose-600">
                          Hapus {selectedPeriodMeta.label}?
                        </span>
                        <button
                          type="button"
                          onClick={async () => {
                            await onDeletePeriod(
                              selectedPeriodMeta.tahun,
                              selectedPeriodMeta.bulan
                            );
                            setSelectedPeriodKey(null);
                            setConfirmDeletePeriod(false);
                            setFeedback({
                              type: 'success',
                              message: `Periode ${selectedPeriodMeta.label} telah dihapus.`,
                            });
                          }}
                          className="rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-700"
                        >
                          Ya, Hapus
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeletePeriod(false)}
                          className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700"
                        >
                          Batal
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </section>

              {/* Coverage Table per Kalbar Region + Backup/Restore */}
              <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h3 className="text-sm font-bold text-slate-900">
                    Cakupan Wilayah Kalbar &amp; Cadangan Data
                  </h3>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={handleBackupJson}
                      disabled={dbState.records.length === 0}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                    >
                      <Download className="h-3.5 w-3.5" />
                      <span>Backup JSON</span>
                    </button>

                    <input
                      ref={restoreInputRef}
                      type="file"
                      accept=".json,application/json"
                      onChange={(e) => void handleRestoreJsonFile(e.target.files)}
                      className="hidden"
                    />
                    <button
                      type="button"
                      disabled={isProcessing}
                      onClick={() => restoreInputRef.current?.click()}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                    >
                      <Upload className="h-3.5 w-3.5" />
                      <span>Restore JSON</span>
                    </button>

                    {dbState.records.length > 0 &&
                      (!confirmClearAll ? (
                        <button
                          type="button"
                          onClick={() => setConfirmClearAll(true)}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-rose-600 hover:bg-rose-50"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          <span>Kosongkan</span>
                        </button>
                      ) : (
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={async () => {
                              await onClearDatabase();
                              setConfirmClearAll(false);
                              setSelectedPeriodKey(null);
                              setFeedback({
                                type: 'success',
                                message: 'Database telah dikosongkan.',
                              });
                            }}
                            className="rounded-lg bg-rose-600 px-2.5 py-1.5 text-xs font-semibold text-white"
                          >
                            Konfirmasi Hapus
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmClearAll(false)}
                            className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700"
                          >
                            Batal
                          </button>
                        </div>
                      ))}
                  </div>
                </div>

                {regionCoverages.length === 0 ? (
                  <div className="py-6 text-center text-xs text-slate-500">
                    <FileJson className="h-5 w-5 text-slate-300 mx-auto mb-1.5" />
                    Belum ada data wilayah Kalimantan Barat di database.
                  </div>
                ) : (
                  <div className="overflow-x-auto rounded-lg border border-slate-200">
                    <table className="min-w-full text-xs border-collapse">
                      <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                        <tr>
                          <th className="px-3 py-2 text-left font-semibold">Kode</th>
                          <th className="px-3 py-2 text-left font-semibold">Wilayah</th>
                          <th className="px-3 py-2 text-left font-semibold">Rentang Periode</th>
                          <th className="px-3 py-2 text-right font-semibold">Jumlah Bulan</th>
                          <th className="px-3 py-2 text-right font-semibold">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {regionCoverages.map((cov) => (
                          <tr key={cov.kodeKota} className="hover:bg-slate-50/70">
                            <td className="px-3 py-2 font-mono text-slate-600">
                              {cov.kodeKota === KALBAR_PROVINCE_CODE ? '6100' : cov.kodeKota}
                            </td>
                            <td className="px-3 py-2 font-semibold text-slate-900">
                              {cov.namaKota}
                            </td>
                            <td className="px-3 py-2 font-mono tabular-nums text-slate-600">
                              {cov.minPeriodLabel} – {cov.maxPeriodLabel}
                            </td>
                            <td className="px-3 py-2 text-right font-mono tabular-nums font-semibold text-slate-800">
                              {cov.monthCount} bln
                            </td>
                            <td className="px-3 py-2 text-right">
                              <span
                                className={`inline-flex items-center gap-1.5 text-[11px] font-semibold ${
                                  cov.hasBaselineRange ? 'text-emerald-700' : 'text-slate-600'
                                }`}
                              >
                                <span
                                  className={`h-1.5 w-1.5 rounded-full ${
                                    cov.hasBaselineRange ? 'bg-emerald-500' : 'bg-slate-400'
                                  }`}
                                />
                                <span>{cov.statusLabel}</span>
                              </span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
