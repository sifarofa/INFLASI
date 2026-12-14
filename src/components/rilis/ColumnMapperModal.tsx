import React, { useState } from 'react';
import { AlertCircle, CheckCircle2, Columns3, CopyCheck, X } from 'lucide-react';
import type {
  ParsedSheetPreview,
  RilisColumnField,
  RilisUploadMode,
} from '../../types/rilisInflasi';
import { BULAN_OPTIONS } from '../../data/regions';
import { getMissingRequiredFields } from '../../utils/rilisInflasiParser';

interface ColumnMapperModalProps {
  mode: RilisUploadMode;
  previews: ParsedSheetPreview[];
  isProcessing: boolean;
  onUpdatePreviews: (next: ParsedSheetPreview[]) => void;
  onConfirmImport: () => void;
  onCancel: () => void;
}

const FIELD_DEFINITIONS: Array<{
  field: RilisColumnField;
  label: string;
  required?: boolean;
}> = [
  { field: 'tahun', label: 'Tahun', required: true },
  { field: 'bulan', label: 'Bulan', required: true },
  { field: 'kodeKota', label: 'Kode Kota / Wilayah', required: true },
  { field: 'namaKota', label: 'Nama Kota / Wilayah' },
  { field: 'provinsiNama', label: 'Provinsi' },
  { field: 'kodeKomoditas', label: 'Kode Komoditas', required: true },
  { field: 'namaKomoditas', label: 'Nama Komoditas' },
  { field: 'flag', label: 'Flag / Level Hierarki' },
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

export const ColumnMapperModal: React.FC<ColumnMapperModalProps> = ({
  mode,
  previews,
  isProcessing,
  onUpdatePreviews,
  onConfirmImport,
  onCancel,
}) => {
  const [activeIdx, setActiveIdx] = useState(0);
  const current = previews[activeIdx] ?? previews[0];

  if (!current) return null;

  const updateCurrent = (updater: (sheet: ParsedSheetPreview) => ParsedSheetPreview) => {
    const next = previews.map((s, idx) => {
      if (idx !== activeIdx) return s;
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
    });
    onUpdatePreviews(next);
  };

  const applyMappingToAllSheets = () => {
    const template = current.mapping;
    const next = previews.map((s) => {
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
    });
    onUpdatePreviews(next);
  };

  const totalRows = previews.reduce((acc, p) => acc + p.totalDataRows, 0);
  const anyMissing = previews.some((p) => p.missingRequiredFields.length > 0);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
      <div className="w-full max-w-5xl max-h-[90vh] flex flex-col rounded-lg border border-slate-200 bg-white shadow-xl">
        {/* Modal Header */}
        <div className="flex items-center justify-between gap-4 border-b border-slate-200 px-5 py-3.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <Columns3 className="h-4 w-4 text-sky-700 shrink-0" />
            <div className="min-w-0">
              <h3 className="text-sm font-bold text-slate-900 truncate">
                Pemetaan Kolom & Pratinjau Impor ({mode === 'BASELINE' ? 'Mode A: Baseline LK Gabungan' : 'Mode B: Update Bulanan'})
              </h3>
              <p className="text-xs text-slate-500">
                {previews.length} sheet terbaca · {totalRows.toLocaleString('id-ID')} baris siap diproses
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onCancel}
            className="rounded-md p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            aria-label="Tutup modal pemetaan kolom"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Sheet Selector Tabs if multiple sheets/files */}
        {previews.length > 1 && (
          <div className="border-b border-slate-200 bg-slate-50 px-5 py-2 flex items-center gap-2 overflow-x-auto">
            {previews.map((sheet, idx) => {
              const isSelected = idx === activeIdx;
              const hasIssue = sheet.missingRequiredFields.length > 0;
              return (
                <button
                  key={sheet.sheetId}
                  type="button"
                  onClick={() => setActiveIdx(idx)}
                  className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                    isSelected
                      ? 'bg-slate-900 text-white'
                      : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  {hasIssue ? (
                    <AlertCircle className="h-3.5 w-3.5 text-amber-500 shrink-0" />
                  ) : (
                    <CheckCircle2 className={`h-3.5 w-3.5 shrink-0 ${isSelected ? 'text-emerald-300' : 'text-emerald-600'}`} />
                  )}
                  <span>
                    {sheet.fileName} [{sheet.sheetName}] ({sheet.totalDataRows.toLocaleString('id-ID')})
                  </span>
                </button>
              );
            })}
          </div>
        )}

        {/* Modal Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {/* Missing Warning or Ready Status */}
          {current.missingRequiredFields.length > 0 ? (
            <div className="rounded-md border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900 flex items-start gap-2">
              <AlertCircle className="h-4 w-4 text-amber-700 shrink-0 mt-0.5" />
              <div>
                <span className="font-bold">Kolom wajib belum lengkap: </span>
                <span>
                  {current.missingRequiredFields.join(', ')}. Pilih kolom yang sesuai di bawah atau isi nilai Fallback Wilayah/Periode.
                </span>
              </div>
            </div>
          ) : (
            <div className="rounded-md border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-900 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 text-emerald-700 shrink-0" />
                <span>
                  Struktur sheet <strong>{current.sheetName}</strong> cocok otomatis dengan skema database terpadu.
                </span>
              </div>
              {previews.length > 1 && (
                <button
                  type="button"
                  onClick={applyMappingToAllSheets}
                  className="inline-flex items-center gap-1.5 rounded border border-emerald-300 bg-white px-2.5 py-1 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 whitespace-nowrap shrink-0"
                >
                  <CopyCheck className="h-3.5 w-3.5" />
                  <span>Terapkan ke Semua Sheet</span>
                </button>
              )}
            </div>
          )}

          {/* Fallback defaults when sheet omits Tahun / Bulan / Kota */}
          <div className="rounded-md border border-slate-200 bg-slate-50/70 p-3.5">
            <div className="text-xs font-bold text-slate-800 mb-2.5">
              Nilai Default Sheet (Digunakan jika file/sheet tidak memiliki kolom Tahun, Bulan, atau Kode Kota)
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Fallback Tahun
                </label>
                <input
                  type="number"
                  min={2020}
                  max={2035}
                  placeholder="cth: 2026"
                  value={current.fallbackTahun ?? ''}
                  onChange={(e) =>
                    updateCurrent((s) => ({
                      ...s,
                      fallbackTahun: e.target.value ? Number(e.target.value) : null,
                    }))
                  }
                  className="w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-mono text-slate-900"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Fallback Bulan
                </label>
                <select
                  value={current.fallbackBulan ?? ''}
                  onChange={(e) =>
                    updateCurrent((s) => ({
                      ...s,
                      fallbackBulan: e.target.value ? Number(e.target.value) : null,
                    }))
                  }
                  className="w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900"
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
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Fallback Kode Kota/Prov
                </label>
                <input
                  type="text"
                  placeholder="cth: 6100 / 6171"
                  value={current.fallbackKodeKota}
                  onChange={(e) =>
                    updateCurrent((s) => ({
                      ...s,
                      fallbackKodeKota: e.target.value,
                    }))
                  }
                  className="w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-mono text-slate-900"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Fallback Nama Wilayah
                </label>
                <input
                  type="text"
                  placeholder="cth: KOTA PONTIANAK"
                  value={current.fallbackNamaKota}
                  onChange={(e) =>
                    updateCurrent((s) => ({
                      ...s,
                      fallbackNamaKota: e.target.value,
                    }))
                  }
                  className="w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900"
                />
              </div>
            </div>
          </div>

          {/* Column Mapping Grid */}
          <div>
            <div className="text-xs font-bold text-slate-800 mb-2">
              Pemetaan Header Kolom (Baris Header #{current.headerRowIndex + 1})
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
              {FIELD_DEFINITIONS.map((def) => {
                const mappedIdx = current.mapping[def.field];
                return (
                  <div
                    key={def.field}
                    className="flex items-center justify-between gap-2 rounded border border-slate-200 bg-white px-2.5 py-2"
                  >
                    <label
                      htmlFor={`map-${def.field}`}
                      className="text-xs font-semibold text-slate-700 truncate"
                    >
                      {def.label}
                      {def.required && <span className="text-rose-600 ml-0.5">*</span>}
                    </label>
                    <select
                      id={`map-${def.field}`}
                      value={mappedIdx === null ? '' : String(mappedIdx)}
                      onChange={(e) => {
                        const val = e.target.value === '' ? null : Number(e.target.value);
                        updateCurrent((s) => ({
                          ...s,
                          mapping: { ...s.mapping, [def.field]: val },
                        }));
                      }}
                      className={`w-40 rounded border px-2 py-1 text-xs focus:outline-none ${
                        mappedIdx !== null
                          ? 'border-sky-300 bg-sky-50/50 text-slate-900 font-medium'
                          : 'border-slate-300 bg-white text-slate-500'
                      }`}
                    >
                      <option value="">(Tidak Dipetakan)</option>
                      {current.headers.map((h, idx) => (
                        <option key={`${def.field}-opt-${idx}`} value={idx}>
                          [{idx + 1}] {h || `Kolom ${idx + 1}`}
                        </option>
                      ))}
                    </select>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Sample Rows Table */}
          <div>
            <div className="text-xs font-bold text-slate-800 mb-2">
              Pratinjau 4 Baris Pertama Data
            </div>
            <div className="overflow-x-auto rounded border border-slate-200">
              <table className="min-w-full text-xs border-collapse">
                <thead className="bg-slate-100 text-slate-700">
                  <tr>
                    {current.headers.map((h, idx) => (
                      <th
                        key={`hdr-${idx}`}
                        className="border-b border-r border-slate-200 px-2.5 py-1.5 text-left font-semibold whitespace-nowrap last:border-r-0"
                      >
                        <span className="text-slate-400 font-mono mr-1">[{idx + 1}]</span>
                        {h || `Col ${idx + 1}`}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {current.sampleRows.map((row, rIdx) => (
                    <tr key={`sample-${rIdx}`} className="hover:bg-slate-50">
                      {current.headers.map((_, cIdx) => (
                        <td
                          key={`cell-${rIdx}-${cIdx}`}
                          className="border-r border-slate-100 px-2.5 py-1.5 text-slate-700 whitespace-nowrap max-w-[200px] truncate last:border-r-0"
                        >
                          {row[cIdx] ?? ''}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>

        {/* Footer Actions */}
        <div className="border-t border-slate-200 bg-slate-50 px-5 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs text-slate-500">
            {mode === 'BULANAN'
              ? 'Mode Upsert aktif: hanya data Prov. Kalimantan Barat & Kab/Kota Kalbar yang diimpor; periode & wilayah sama akan ditimpa.'
              : 'Mode Baseline: otomatis menyaring & menggabungkan data Prov. Kalimantan Barat dan Kab/Kota di Kalbar ke database.'}
          </div>
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={onCancel}
              disabled={isProcessing}
              className="rounded-md border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-50"
            >
              Batal
            </button>
            <button
              type="button"
              onClick={onConfirmImport}
              disabled={isProcessing || anyMissing}
              className="rounded-md bg-sky-700 px-4 py-2 text-xs font-bold text-white hover:bg-sky-800 disabled:opacity-50"
            >
              {isProcessing
                ? 'Menyimpan...'
                : `Impor ${totalRows.toLocaleString('id-ID')} Baris ke Database`}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
