import React, { useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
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
  RilisDatabaseState,
  RilisInflasiRecord,
  RilisUploadMode,
} from '../../types/rilisInflasi';
import type { SupabaseConnectionStatus } from '../../lib/supabase';
import {
  formatFullBulanTahun,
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
  onAutoImportPreviews: (previews: ParsedSheetPreview[]) => Promise<{
    totalRows: number;
    insertedCount: number;
    overwrittenCount: number;
    mode: RilisUploadMode;
    periodsCovered: string[];
  }>;
  onOpenManualMapper: (mode: RilisUploadMode, previews: ParsedSheetPreview[]) => void;
  onLoadSampleDataset: (kind: 'ALL_SAMPLES' | 'BPS_PUSAT_OKT2026') => Promise<void>;
  onDeletePeriod: (tahun: number, bulan: number) => Promise<void>;
  onRestoreBackupJson: (restored: RilisDatabaseState) => Promise<void>;
  onClearDatabase: () => Promise<void>;
}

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

export const KelolaDataModal: React.FC<KelolaDataModalProps> = ({
  isOpen,
  dbState,
  connectionStatus,
  isSyncing,
  syncError,
  onClose,
  onAutoImportPreviews,
  onOpenManualMapper,
  onLoadSampleDataset,
  onDeletePeriod,
  onRestoreBackupJson,
  onClearDatabase,
}) => {
  const [isDragging, setIsDragging] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [isLoadingSample, setIsLoadingSample] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
    unmappedPreviews?: ParsedSheetPreview[];
  } | null>(null);
  const [selectedPeriodKey, setSelectedPeriodKey] = useState<string | null>(null);
  const [confirmDeletePeriod, setConfirmDeletePeriod] = useState(false);
  const [confirmClearAll, setConfirmClearAll] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const restoreInputRef = useRef<HTMLInputElement | null>(null);

  // Build Year x Month matrix summary (Kalbar regions count per period)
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

  if (!isOpen) return null;

  const processFiles = async (fileList: FileList | File[]) => {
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
      if (hasCriticalMissing) {
        setFeedback({
          type: 'error',
          message:
            'Sebagian kolom wajib tidak terdeteksi otomatis. Anda dapat memeriksa pemetaan kolom manual jika format file kustom.',
          unmappedPreviews: previews,
        });
        return;
      }

      const result = await onAutoImportPreviews(previews);
      setFeedback({
        type: 'success',
        message: `${
          result.mode === 'BASELINE' ? 'LK Gabungan' : 'Rilis Bulanan'
        } berhasil diproses (${result.totalRows.toLocaleString(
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
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleDrop = async (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      await processFiles(e.dataTransfer.files);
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
            ? 'Data Rilis BPS Pusat Okt 2026 (Kalbar) berhasil dimuat ke database.'
            : 'Sampel LK Gabungan + Bulanan berhasil dimuat ke database.',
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
        throw new Error('Format file JSON tidak valid (tidak memiliki array records).');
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
        )} baris dipulihkan ke database.`,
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

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-[1px] p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="kelola-data-title"
    >
      <div className="w-full max-w-4xl max-h-[90vh] flex flex-col rounded-xl border border-slate-200 bg-white shadow-2xl overflow-hidden">
        {/* Modal Header */}
        <div className="flex items-center justify-between gap-4 border-b border-slate-200 px-6 py-4 bg-white">
          <div className="min-w-0">
            <h2 id="kelola-data-title" className="text-base font-bold text-slate-900">
              Kelola Database Inflasi Kalbar (6100)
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
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-900 transition-colors"
            aria-label="Tutup Kelola Data"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Modal Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6 bg-slate-50/50">
          {syncError && (
            <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs text-amber-900">
              Catatan Sinkronisasi: {syncError} (Data tetap tersimpan aman di IndexedDB lokal).
            </div>
          )}

          {feedback && (
            <div
              className={`rounded-xl border px-4 py-3 text-xs flex flex-wrap items-center justify-between gap-3 ${
                feedback.type === 'success'
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                  : 'border-rose-200 bg-rose-50 text-rose-900'
              }`}
            >
              <div className="flex items-start gap-2.5">
                {feedback.type === 'success' ? (
                  <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5" />
                ) : (
                  <AlertCircle className="h-4 w-4 text-rose-600 shrink-0 mt-0.5" />
                )}
                <span className="font-medium leading-relaxed">{feedback.message}</span>
              </div>
              {feedback.unmappedPreviews && (
                <button
                  type="button"
                  onClick={() => {
                    const previews = feedback.unmappedPreviews!;
                    onClose();
                    onOpenManualMapper('BASELINE', previews);
                  }}
                  className="rounded-lg bg-rose-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-800 whitespace-nowrap"
                >
                  Buka Pemetaan Kolom
                </button>
              )}
            </div>
          )}

          {/* Bagian 1: Smart Drag & Drop Upload */}
          <section className="rounded-xl border border-slate-200 bg-white p-5 space-y-4 shadow-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  1. Upload File Otomatis (Drag &amp; Drop Cerdas)
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Satu area unggah untuk <strong>File LK Gabungan</strong> (lintas bulan &amp; sheet) maupun{' '}
                  <strong>File Rilis Pusat Bulan Berjalan</strong> — otomatis mengenali kolom BPS &amp; auto-upsert tanpa konfigurasi manual.
                </p>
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
              onDrop={handleDrop}
              onClick={() => !isProcessing && fileInputRef.current?.click()}
              className={`cursor-pointer rounded-xl border-2 border-dashed px-6 py-8 text-center transition-colors ${
                isDragging
                  ? 'border-sky-500 bg-sky-50/70'
                  : 'border-slate-300 bg-slate-50/60 hover:border-slate-400 hover:bg-slate-50'
              }`}
            >
              <input
                ref={fileInputRef}
                type="file"
                multiple
                accept=".xlsx,.xls,.csv,.tsv"
                onChange={(e) => e.target.files && processFiles(e.target.files)}
                className="hidden"
              />
              <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-xl bg-white border border-slate-200 shadow-xs text-sky-700">
                {isProcessing ? (
                  <Loader2 className="h-5 w-5 animate-spin" />
                ) : (
                  <UploadCloud className="h-5 w-5" />
                )}
              </div>
              <div className="mt-3 text-sm font-bold text-slate-900">
                {isProcessing
                  ? 'Sedang membaca & menyinkronkan data...'
                  : 'Tarik & lepas file Excel/CSV di sini, atau klik untuk memilih'}
              </div>
              <p className="mt-1 text-xs text-slate-500 max-w-xl mx-auto">
                Mendukung <code>.xlsx</code>, <code>.xls</code>, <code>.csv</code> · Deteksi otomatis{' '}
                <span className="font-medium text-slate-700">
                  tahun, bulan, wilayah, kelompok, komoditas, bobot, inflasi, andil
                </span>{' '}
                (case-insensitive) · Khusus Prov. Kalimantan Barat (6100) &amp; 5 Kab/Kota IHK.
              </p>
            </div>

            {/* Quick Sample Data Bar */}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs">
              <span className="text-slate-500">Butuh data contoh cepat untuk melihat tampilan?</span>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={isLoadingSample || isProcessing}
                  onClick={() => handleLoadSample('BPS_PUSAT_OKT2026')}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-50 whitespace-nowrap"
                >
                  {isLoadingSample ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <FileSpreadsheet className="h-3.5 w-3.5 text-sky-700" />
                  )}
                  <span>Sampel Rilis BPS Okt 2026</span>
                </button>
                <button
                  type="button"
                  disabled={isLoadingSample || isProcessing}
                  onClick={() => handleLoadSample('ALL_SAMPLES')}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-50 whitespace-nowrap"
                >
                  <FolderPlus className="h-3.5 w-3.5 text-slate-600" />
                  <span>Sampel LK Gabungan</span>
                </button>
              </div>
            </div>
          </section>

          {/* Bagian 2: Matriks Kelengkapan Data Visual + Backup/Restore */}
          <section className="rounded-xl border border-slate-200 bg-white p-5 space-y-4 shadow-xs">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  2. Matriks Kelengkapan Data Visual (Tahun × Bulan)
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Klik kotak bulan yang terisi untuk memeriksa atau menghapus periode jika terjadi salah unggah.
                </p>
              </div>

              {/* Legend */}
              <div className="flex flex-wrap items-center gap-3 text-[11px] font-medium text-slate-600">
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-3 w-3 rounded-xs bg-emerald-500 inline-block" />
                  Lengkap (Prov + 5 Kab/Kota)
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-3 w-3 rounded-xs bg-amber-400 inline-block" />
                  Sebagian
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-3 w-3 rounded-xs bg-slate-200 inline-block" />
                  Kosong
                </span>
              </div>
            </div>

            {/* Year x Month Calendar Grid */}
            <div className="space-y-2.5 overflow-x-auto">
              {periodMatrixStats.years.map((year) => (
                <div key={`cal-${year}`} className="flex items-center gap-2 min-w-[660px]">
                  <div className="w-14 shrink-0 font-mono text-xs font-bold text-slate-800 tabular-nums">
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
                          title={
                            entry
                              ? `${formatFullBulanTahun(year, monthNum)}: ${regionCount} wilayah Kalbar (${entry.rowCount.toLocaleString(
                                  'id-ID'
                                )} baris)`
                              : `${formatFullBulanTahun(year, monthNum)}: Belum ada data`
                          }
                          className={`rounded-lg border px-1.5 py-2 text-center transition-all ${
                            isSelected ? 'ring-2 ring-slate-900 ring-offset-1' : ''
                          } ${
                            isComplete
                              ? 'border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                              : isPartial
                              ? 'border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100'
                              : 'border-slate-200 bg-slate-100/70 text-slate-400 cursor-default'
                          }`}
                        >
                          <div className="text-[11px] font-bold leading-none">{mLabel}</div>
                          <div className="mt-1 font-mono text-[10px] tabular-nums leading-none opacity-85">
                            {entry ? `${regionCount}/6` : '—'}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>

            {/* Selected Period Inspector & Delete Action */}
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
                    className="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 bg-white px-3 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-50 whitespace-nowrap"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span>Hapus Periode</span>
                  </button>
                ) : (
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-medium text-rose-700">Hapus {selectedPeriodMeta.label}?</span>
                    <button
                      type="button"
                      onClick={async () => {
                        await onDeletePeriod(selectedPeriodMeta.tahun, selectedPeriodMeta.bulan);
                        setSelectedPeriodKey(null);
                        setConfirmDeletePeriod(false);
                        setFeedback({
                          type: 'success',
                          message: `Periode ${selectedPeriodMeta.label} telah dihapus dari database.`,
                        });
                      }}
                      className="rounded-lg bg-rose-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-800"
                    >
                      Ya, Hapus
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDeletePeriod(false)}
                      className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                    >
                      Batal
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* Backup / Restore JSON & Clear DB Footer Bar */}
            <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-100">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleBackupJson}
                  disabled={dbState.records.length === 0}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap"
                >
                  <Download className="h-3.5 w-3.5 text-sky-700" />
                  <span>Backup JSON</span>
                </button>

                <input
                  ref={restoreInputRef}
                  type="file"
                  accept=".json,application/json"
                  onChange={(e) => handleRestoreJsonFile(e.target.files)}
                  className="hidden"
                />
                <button
                  type="button"
                  disabled={isProcessing}
                  onClick={() => restoreInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap"
                >
                  <Upload className="h-3.5 w-3.5 text-emerald-700" />
                  <span>Restore JSON</span>
                </button>

                <span className="inline-flex items-center gap-1 text-[11px] text-slate-500 ml-1">
                  <FileJson className="h-3.5 w-3.5 text-slate-400" />
                  <span>Cadangan portabel lintas perangkat</span>
                </span>
              </div>

              {dbState.records.length > 0 && (
                <div>
                  {!confirmClearAll ? (
                    <button
                      type="button"
                      onClick={() => setConfirmClearAll(true)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-50 whitespace-nowrap"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      <span>Kosongkan Database</span>
                    </button>
                  ) : (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={async () => {
                          await onClearDatabase();
                          setConfirmClearAll(false);
                          setSelectedPeriodKey(null);
                          setFeedback({
                            type: 'success',
                            message: 'Seluruh database Rilis Inflasi telah dikosongkan.',
                          });
                        }}
                        className="rounded-lg bg-rose-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-800"
                      >
                        Konfirmasi Hapus Semua
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmClearAll(false)}
                        className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                      >
                        Batal
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
};
