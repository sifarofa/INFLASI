import React, { useMemo, useState } from 'react';
import { Check, Lock, RotateCcw, Search, X } from 'lucide-react';
import type { CommodityCatalogEntry } from '../../utils/rilisInflasiAnalytics';
import { formatNumber } from '../../utils/formatters';

interface SbhTop20ModalProps {
  catalog: CommodityCatalogEntry[];
  lockedCodes: string[];
  onSaveLockedCodes: (codes: string[]) => Promise<void>;
  onClose: () => void;
}

export const SbhTop20Modal: React.FC<SbhTop20ModalProps> = ({
  catalog,
  lockedCodes,
  onSaveLockedCodes,
  onClose,
}) => {
  const initialSelected = useMemo(() => {
    if (lockedCodes.length > 0) return lockedCodes;
    return catalog.slice(0, 20).map((c) => c.kodeKomoditas);
  }, [catalog, lockedCodes]);

  const [selected, setSelected] = useState<string[]>(initialSelected);
  const [search, setSearch] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  const selectedSet = useMemo(() => new Set(selected), [selected]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return catalog.slice(0, 120);
    return catalog
      .filter(
        (c) =>
          c.namaKomoditas.toLowerCase().includes(q) ||
          c.kodeKomoditas.toLowerCase().includes(q) ||
          c.kelompokNama.toLowerCase().includes(q)
      )
      .slice(0, 120);
  }, [catalog, search]);

  const toggleCode = (kode: string) => {
    setSelected((prev) => {
      if (prev.includes(kode)) {
        return prev.filter((k) => k !== kode);
      }
      if (prev.length >= 20) return prev;
      return [...prev, kode];
    });
  };

  const handleSave = async () => {
    setIsSaving(true);
    try {
      await onSaveLockedCodes(selected);
      onClose();
    } finally {
      setIsSaving(false);
    }
  };

  const handleResetAuto = async () => {
    setIsSaving(true);
    try {
      await onSaveLockedCodes([]);
      onClose();
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
      <div className="w-full max-w-3xl max-h-[88vh] flex flex-col rounded-lg border border-slate-200 bg-white shadow-xl">
        <div className="flex items-center justify-between gap-3 border-b border-slate-200 px-5 py-3.5">
          <div className="flex items-center gap-2">
            <Lock className="h-4 w-4 text-sky-700" />
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                Pengaturan & Kunci Daftar 20 Komoditas Andil Terbesar SBH
              </h3>
              <p className="text-xs text-slate-500">
                Terpilih {selected.length} / 20 komoditas untuk Tabel Jejer SBH Lintas Kab/Kota.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="border-b border-slate-200 bg-slate-50 px-5 py-2.5 flex flex-wrap items-center justify-between gap-2">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="h-3.5 w-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari kode atau nama komoditas SBH..."
              className="w-full rounded-md border border-slate-300 bg-white pl-8 pr-3 py-1.5 text-xs text-slate-900 focus:border-slate-900 focus:outline-none"
            />
          </div>
          <button
            type="button"
            onClick={() => setSelected(catalog.slice(0, 20).map((c) => c.kodeKomoditas))}
            className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 whitespace-nowrap"
          >
            Pilih Top 20 Otomatis
          </button>
        </div>

        <div className="flex-1 overflow-y-auto divide-y divide-slate-100 px-5">
          {filtered.map((item) => {
            const checked = selectedSet.has(item.kodeKomoditas);
            const disabled = !checked && selected.length >= 20;
            return (
              <label
                key={item.kodeKomoditas}
                className={`flex items-center justify-between gap-3 py-2.5 cursor-pointer ${
                  disabled ? 'opacity-45 cursor-not-allowed' : 'hover:bg-slate-50'
                }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <input
                    type="checkbox"
                    checked={checked}
                    disabled={disabled}
                    onChange={() => toggleCode(item.kodeKomoditas)}
                    className="h-4 w-4 rounded border-slate-300 text-sky-700 focus:ring-sky-600"
                  />
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-slate-900 truncate">
                      <span className="font-mono text-slate-500 mr-2">{item.kodeKomoditas}</span>
                      {item.namaKomoditas}
                    </div>
                    <div className="text-[11px] text-slate-500 truncate">{item.kelompokNama}</div>
                  </div>
                </div>
                <div className="text-right text-[11px] font-mono tabular-nums text-slate-600 shrink-0">
                  {item.avgBobotSbh !== null
                    ? `Bobot: ${formatNumber(item.avgBobotSbh, 2)}%`
                    : `Avg |Andil|: ${formatNumber(item.avgAbsAndil, 4)}`}
                </div>
              </label>
            );
          })}
        </div>

        <div className="border-t border-slate-200 bg-slate-50 px-5 py-3 flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            disabled={isSaving}
            onClick={handleResetAuto}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>Reset ke Deteksi Otomatis</span>
          </button>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-md border border-slate-300 bg-white px-4 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
            >
              Batal
            </button>
            <button
              type="button"
              disabled={isSaving || selected.length === 0}
              onClick={handleSave}
              className="inline-flex items-center gap-1.5 rounded-md bg-sky-700 px-4 py-1.5 text-xs font-bold text-white hover:bg-sky-800 disabled:opacity-50"
            >
              <Check className="h-3.5 w-3.5" />
              <span>Kunci {selected.length} Komoditas SBH</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
