import React, { useMemo, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Database,
  FileSpreadsheet,
  FolderPlus,
  HardDrive,
  History,
  Loader2,
  RefreshCw,
  Trash2,
  UploadCloud,
} from 'lucide-react';
import type {
  ParsedSheetPreview,
  RegionCoverageSummary,
  RilisDatabaseState,
  RilisUploadMode,
} from '../../types/rilisInflasi';
import type { SupabaseConnectionStatus } from '../../lib/supabase';
import { inspectRilisFiles } from '../../utils/rilisInflasiParser';

interface DatabaseManagerPanelProps {
  dbState: RilisDatabaseState;
  coverage: RegionCoverageSummary[];
  connectionStatus: SupabaseConnectionStatus;
  isSyncing: boolean;
  syncError: string | null;
  onStartMapping: (mode: RilisUploadMode, previews: ParsedSheetPreview[]) => void;
  onLoadSampleDataset: (kind: 'ALL_SAMPLES' | 'BPS_PUSAT_OKT2026') => Promise<void>;
  onDeletePeriod: (tahun: number, bulan: number) => Promise<void>;
  onClearDatabase: () => Promise<void>;
}

export const DatabaseManagerPanel: React.FC<DatabaseManagerPanelProps> = ({
  dbState,
  coverage,
  connectionStatus,
  isSyncing,
  syncError,
  onStartMapping,
  onLoadSampleDataset,
  onDeletePeriod,
  onClearDatabase,
}) => {
  const [expanded, setExpanded] = useState<boolean>(dbState.records.length === 0);
  const [activeMode, setActiveMode] = useState<RilisUploadMode>('BASELINE');
  const [isReadingFiles, setIsReadingFiles] = useState(false);
  const [isLoadingSample, setIsLoadingSample] = useState(false);
  const [readError, setReadError] = useState<string | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);
  const [showAllCoverage, setShowAllCoverage] = useState(false);
  const [showLogs, setShowLogs] = useState(false);

  const baselineInputRef = useRef<HTMLInputElement | null>(null);
  const bulananInputRef = useRef<HTMLInputElement | null>(null);

  const uniquePeriods = useMemo(() => {
    const map = new Map<string, { tahun: number; bulan: number }>();
    for (const r of dbState.records) {
      map.set(`${r.tahun}-${r.bulan}`, { tahun: r.tahun, bulan: r.bulan });
    }
    return Array.from(map.values()).sort((a, b) =>
      b.tahun !== a.tahun ? b.tahun - a.tahun : b.bulan - a.bulan
    );
  }, [dbState.records]);

  const handleFilesSelected = async (files: FileList | null, mode: RilisUploadMode) => {
    if (!files || files.length === 0) return;
    setReadError(null);
    setIsReadingFiles(true);
    try {
      const items = Array.from(files).map((file) => ({ file, fileName: file.name }));
      const previews = await inspectRilisFiles(items);
      if (previews.length === 0) {
        throw new Error('Tidak ditemukan sheet atau baris data yang valid pada file yang dipilih.');
      }
      onStartMapping(mode, previews);
    } catch (err) {
      setReadError(err instanceof Error ? err.message : 'Gagal membaca file Excel/CSV.');
    } finally {
      setIsReadingFiles(false);
      if (baselineInputRef.current) baselineInputRef.current.value = '';
      if (bulananInputRef.current) bulananInputRef.current.value = '';
    }
  };

  const handleLoadSample = async (kind: 'ALL_SAMPLES' | 'BPS_PUSAT_OKT2026') => {
    setReadError(null);
    setIsLoadingSample(true);
    try {
      await onLoadSampleDataset(kind);
    } catch (err) {
      setReadError(err instanceof Error ? err.message : 'Gagal memuat sampel data.');
    } finally {
      setIsLoadingSample(false);
    }
  };

  const displayedCoverage = showAllCoverage ? coverage : coverage.slice(0, 8);

  return (
    <section className="rounded-lg border border-slate-200 bg-white">
      {/* Panel Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 border-b border-slate-200">
        <div className="flex items-center gap-3 min-w-0">
          <Database className="h-4 w-4 text-sky-700 shrink-0" />
          <div className="min-w-0">
            <h2 className="text-sm font-bold text-slate-900">
              Kelola Database Inflasi
            </h2>
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 mt-0.5">
              <span className="tabular-nums font-semibold text-slate-700">
                {dbState.records.length.toLocaleString('id-ID')} baris tersimpan
              </span>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">{coverage.length} wilayah</span>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">{uniquePeriods.length} periode</span>
              <span aria-hidden="true">·</span>
              <span className="inline-flex items-center gap-1 text-slate-600">
                {isSyncing ? (
                  <>
                    <Loader2 className="h-3 w-3 animate-spin text-sky-700" />
                    <span>Menyinkronkan...</span>
                  </>
                ) : connectionStatus === 'connected' ? (
                  <>
                    <Database className="h-3 w-3 text-emerald-700" />
                    <span>IndexedDB + Supabase Permanen</span>
                  </>
                ) : (
                  <>
                    <HardDrive className="h-3 w-3 text-slate-600" />
                    <span>IndexedDB Permanen (Mode Lokal)</span>
                  </>
                )}
              </span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {dbState.records.length > 0 && (
            <button
              type="button"
              onClick={() => setShowLogs((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap"
            >
              <History className="h-3.5 w-3.5" />
              <span>Riwayat ({dbState.uploadLogs.length})</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-100 whitespace-nowrap"
          >
            <span>{expanded ? 'Tutup Panel Impor' : 'Unggah / Kelola Data'}</span>
            {expanded ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
          </button>
        </div>
      </div>

      {syncError && (
        <div className="border-b border-amber-200 bg-amber-50 px-4 py-2 text-xs text-amber-900">
          Catatan Sinkronisasi: {syncError} (Data tetap tersimpan aman di penyimpanan lokal IndexedDB).
        </div>
      )}

      {expanded && (
        <div className="p-4 space-y-4">
          {/* Mode Switch + Quick Sample */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="inline-flex items-center gap-1 rounded-lg bg-slate-100 p-1">
              <button
                type="button"
                onClick={() => setActiveMode('BASELINE')}
                className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                  activeMode === 'BASELINE'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Mode A — Import Baseline (LK Gabungan Jan 2024 – Okt 2026)
              </button>
              <button
                type="button"
                onClick={() => setActiveMode('BULANAN')}
                className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                  activeMode === 'BULANAN'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Mode B — Update Rutin (Rilis Bulanan Nov 2026 dst.)
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={isLoadingSample}
                onClick={() => handleLoadSample('BPS_PUSAT_OKT2026')}
                className="inline-flex items-center gap-1.5 rounded-md border border-sky-300 bg-sky-50 px-3 py-1.5 text-xs font-semibold text-sky-900 hover:bg-sky-100 disabled:opacity-50 whitespace-nowrap"
              >
                {isLoadingSample ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <FileSpreadsheet className="h-3.5 w-3.5 text-sky-700" />
                )}
                <span>Muat Rilis BPS Pusat Okt 2026 (Filter Kalbar)</span>
              </button>
              <button
                type="button"
                disabled={isLoadingSample}
                onClick={() => handleLoadSample('ALL_SAMPLES')}
                className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap"
              >
                <FolderPlus className="h-3.5 w-3.5 text-slate-600" />
                <span>Muat Sampel LK Gabungan + Bulanan</span>
              </button>
            </div>
          </div>

          {readError && (
            <div className="rounded-md border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs font-medium text-rose-800">
              {readError}
            </div>
          )}

          {/* Upload Dropzone */}
          {activeMode === 'BASELINE' ? (
            <div className="rounded-lg border border-dashed border-slate-300 bg-slate-50/70 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="space-y-1">
                <div className="text-xs font-bold text-slate-900">
                  Mode A: Unggah File LK Gabungan Historis (Januari 2024 – Oktober 2026)
                </div>
                <p className="text-xs text-slate-600 max-w-2xl leading-relaxed">
                  Mendukung unggah <strong>1 file Excel dengan banyak sheet per Kab/Kota</strong> maupun{' '}
                  <strong>banyak file CSV/XLSX per wilayah sekaligus</strong>. Sistem membaca otomatis deret waktu,
                  Provinsi & Kab/Kota, Kelompok Pengeluaran, Komoditas, Bobot SBH/NK, Inflasi (MtM, YtD, YoY), dan Andil (MtM, YtD, YoY)
                  serta membuka <strong>Column Mapper</strong> untuk penyesuaian header.
                </p>
              </div>
              <div className="shrink-0">
                <input
                  ref={baselineInputRef}
                  type="file"
                  multiple
                  accept=".xlsx,.xls,.csv,.tsv"
                  onChange={(e) => handleFilesSelected(e.target.files, 'BASELINE')}
                  className="hidden"
                />
                <button
                  type="button"
                  disabled={isReadingFiles}
                  onClick={() => baselineInputRef.current?.click()}
                  className="inline-flex items-center gap-2 rounded-md bg-sky-700 px-4 py-2 text-xs font-bold text-white hover:bg-sky-800 disabled:opacity-50 whitespace-nowrap"
                >
                  {isReadingFiles ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <UploadCloud className="h-4 w-4" />
                  )}
                  <span>Pilih File LK Gabungan (Multi-File / Multi-Sheet)</span>
                </button>
              </div>
            </div>
          ) : (
            <div className="rounded-lg border border-dashed border-sky-300 bg-sky-50/40 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="space-y-1">
                <div className="text-xs font-bold text-slate-900">
                  Mode B: Unggah File Rilis Bulanan BPS Pusat (November 2026 dan Seterusnya)
                </div>
                <p className="text-xs text-slate-600 max-w-2xl leading-relaxed">
                  Unggah 1 file rilis bulan berjalan dari BPS Pusat (CSV/XLSX). Sistem otomatis menyaring hanya{' '}
                  <strong>Provinsi Kalimantan Barat & Kab/Kota di Kalbar</strong>, memetakan header ke skema LK Gabungan,
                  dan menjalankan <strong>Auto-Append & Upsert (Anti-Duplikat)</strong> untuk bulan baru maupun revisi angka.
                </p>
              </div>
              <div className="shrink-0">
                <input
                  ref={bulananInputRef}
                  type="file"
                  accept=".xlsx,.xls,.csv,.tsv"
                  onChange={(e) => handleFilesSelected(e.target.files, 'BULANAN')}
                  className="hidden"
                />
                <button
                  type="button"
                  disabled={isReadingFiles}
                  onClick={() => bulananInputRef.current?.click()}
                  className="inline-flex items-center gap-2 rounded-md bg-slate-900 px-4 py-2 text-xs font-bold text-white hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap"
                >
                  {isReadingFiles ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <RefreshCw className="h-4 w-4" />
                  )}
                  <span>Pilih 1 File Rilis Bulan Berjalan</span>
                </button>
              </div>
            </div>
          )}

          {/* Coverage Matrix */}
          {coverage.length > 0 && (
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs font-bold text-slate-800">
                  Status Ketersediaan Data per Wilayah (Matriks Kelengkapan Bulan)
                </div>
                <div className="flex items-center gap-2">
                  {coverage.length > 8 && (
                    <button
                      type="button"
                      onClick={() => setShowAllCoverage((v) => !v)}
                      className="text-xs font-semibold text-sky-700 hover:text-sky-900"
                    >
                      {showAllCoverage
                        ? 'Tampilkan Ringkas (8 Wilayah)'
                        : `Lihat Semua (${coverage.length} Wilayah)`}
                    </button>
                  )}
                  {!confirmClear ? (
                    <button
                      type="button"
                      onClick={() => setConfirmClear(true)}
                      className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold text-rose-700 hover:bg-rose-50"
                    >
                      <Trash2 className="h-3 w-3" />
                      <span>Kosongkan DB</span>
                    </button>
                  ) : (
                    <div className="inline-flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={async () => {
                          await onClearDatabase();
                          setConfirmClear(false);
                        }}
                        className="rounded bg-rose-700 px-2.5 py-1 text-xs font-bold text-white hover:bg-rose-800"
                      >
                        Konfirmasi Hapus Semua
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmClear(false)}
                        className="rounded border border-slate-300 px-2 py-1 text-xs font-semibold text-slate-700"
                      >
                        Batal
                      </button>
                    </div>
                  )}
                </div>
              </div>

              <div className="overflow-x-auto rounded-md border border-slate-200">
                <table className="min-w-full text-xs border-collapse">
                  <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                    <tr>
                      <th className="px-3 py-2 text-left font-semibold">Kode</th>
                      <th className="px-3 py-2 text-left font-semibold">Wilayah</th>
                      <th className="px-3 py-2 text-left font-semibold">Provinsi</th>
                      <th className="px-3 py-2 text-right font-semibold">Jml Bulan</th>
                      <th className="px-3 py-2 text-left font-semibold">Status Ketersediaan Periode</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {displayedCoverage.map((row) => (
                      <tr
                        key={row.kodeKota}
                        className={row.isKalbar ? 'bg-sky-50/40 hover:bg-sky-50/70' : 'hover:bg-slate-50'}
                      >
                        <td className="px-3 py-1.5 font-mono font-semibold text-slate-800 whitespace-nowrap">
                          {row.kodeKota}
                        </td>
                        <td className="px-3 py-1.5 font-semibold text-slate-900 whitespace-nowrap">
                          {row.namaKota}
                          {row.isKalbar && (
                            <span className="ml-2 text-[11px] font-semibold text-sky-700">
                              · Kalbar
                            </span>
                          )}
                        </td>
                        <td className="px-3 py-1.5 text-slate-600 whitespace-nowrap">
                          {row.provinsiNama}
                        </td>
                        <td className="px-3 py-1.5 text-right font-mono tabular-nums font-semibold text-slate-800">
                          {row.monthCount}
                        </td>
                        <td className="px-3 py-1.5 whitespace-nowrap">
                          <span
                            className={
                              row.hasBaselineRange
                                ? 'font-semibold text-emerald-700'
                                : 'font-medium text-slate-700'
                            }
                          >
                            {row.statusLabel}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Periode Management Pills/Actions */}
          {uniquePeriods.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 pt-1 text-xs text-slate-600">
              <span className="font-semibold text-slate-700">Periode Tersimpan:</span>
              {uniquePeriods.slice(0, 12).map((p) => (
                <span
                  key={`per-${p.tahun}-${p.bulan}`}
                  className="inline-flex items-center gap-1.5 rounded border border-slate-200 bg-slate-50 px-2 py-0.5 font-mono text-[11px] text-slate-800"
                >
                  <span>
                    {String(p.bulan).padStart(2, '0')}/{p.tahun}
                  </span>
                  <button
                    type="button"
                    onClick={() => onDeletePeriod(p.tahun, p.bulan)}
                    title={`Hapus periode ${String(p.bulan).padStart(2, '0')}/${p.tahun}`}
                    className="text-slate-400 hover:text-rose-700"
                  >
                    ×
                  </button>
                </span>
              ))}
              {uniquePeriods.length > 12 && (
                <span className="text-slate-500">+{uniquePeriods.length - 12} periode lainnya</span>
              )}
            </div>
          )}

          {/* Upload History Log Drawer */}
          {showLogs && dbState.uploadLogs.length > 0 && (
            <div className="rounded-md border border-slate-200 bg-slate-50 p-3 space-y-2">
              <div className="text-xs font-bold text-slate-800">Riwayat Unggahan Database</div>
              <div className="space-y-1.5 max-h-40 overflow-y-auto">
                {dbState.uploadLogs.map((log) => (
                  <div
                    key={log.id}
                    className="flex flex-wrap items-center justify-between gap-2 text-xs bg-white border border-slate-200 rounded px-3 py-1.5"
                  >
                    <div className="min-w-0">
                      <span className="font-semibold text-slate-900">
                        {log.mode === 'BASELINE' ? 'Import Baseline' : 'Update Bulanan'}
                      </span>
                      <span className="text-slate-400 mx-1.5">·</span>
                      <span className="text-slate-700 truncate">{log.fileNames.join(', ')}</span>
                    </div>
                    <div className="text-[11px] font-mono text-slate-600 tabular-nums whitespace-nowrap">
                      +{log.insertedCount.toLocaleString('id-ID')} baru /{' '}
                      {log.overwrittenCount.toLocaleString('id-ID')} ditimpa ·{' '}
                      {new Date(log.uploadedAt).toLocaleString('id-ID')}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
};
