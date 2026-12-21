import React, { useEffect, useState } from 'react';
import { Palette, RotateCcw, Type, X } from 'lucide-react';
import { KELOMPOK_HIGHLIGHT_LIST, type RilisColumnFitMode } from '../../utils/rilisExcelAndChartExport';
import {
  NUM_FONT_OPTIONS,
  type NumFontId,
  UI_FONT_OPTIONS,
  type UiFontId,
  useRilisAppearance,
} from './RilisAppearanceContext';

export const RilisAppearanceModal: React.FC = () => {
  const {
    config,
    isCustomizerOpen,
    customizerTab,
    closeCustomizer,
    updateConfig,
    updateKelompokColor,
    applyHighlightPreset,
    resetAll,
  } = useRilisAppearance();

  const [activeTab, setActiveTab] = useState<'font' | 'highlight'>(customizerTab);

  useEffect(() => {
    if (isCustomizerOpen) {
      setActiveTab(customizerTab);
    }
  }, [isCustomizerOpen, customizerTab]);

  if (!isCustomizerOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Kustomisasi Tampilan Rilis & Paparan"
    >
      <div className="w-full max-w-2xl rounded-xl border border-slate-200 bg-white shadow-xl overflow-hidden flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
          <div>
            <h3 className="text-sm font-bold text-slate-900">
              Kustomisasi Tampilan Rilis &amp; Paparan
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Atur jenis huruf, ukuran font, lebar kolom tabel, dan warna highlight kelompok pengeluaran.
            </p>
          </div>
          <button
            type="button"
            onClick={closeCustomizer}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            aria-label="Tutup pengaturan tampilan"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Sub-tab switcher */}
        <div className="border-b border-slate-200 bg-slate-50 px-5 py-2 flex items-center justify-between gap-3">
          <div className="inline-flex items-center rounded-lg border border-slate-200 bg-white p-0.5">
            <button
              type="button"
              onClick={() => setActiveTab('font')}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-bold transition-colors ${
                activeTab === 'font'
                  ? 'bg-slate-900 text-white'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Type className="h-3.5 w-3.5" />
              <span>Font, Ukuran &amp; Kolom</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('highlight')}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-bold transition-colors ${
                activeTab === 'highlight'
                  ? 'bg-slate-900 text-white'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Palette className="h-3.5 w-3.5" />
              <span>Warna Highlight Kelompok</span>
            </button>
          </div>

          <button
            type="button"
            onClick={resetAll}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>Reset Default</span>
          </button>
        </div>

        {/* Body */}
        <div className="overflow-y-auto p-5 space-y-5 flex-1">
          {activeTab === 'font' ? (
            <>
              {/* Font Families */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label
                    htmlFor="rilis-ui-font"
                    className="block text-xs font-bold text-slate-800 mb-1.5"
                  >
                    Font Utama (Teks, Judul &amp; Grafik)
                  </label>
                  <select
                    id="rilis-ui-font"
                    value={config.uiFontId}
                    onChange={(e) => updateConfig({ uiFontId: e.target.value as UiFontId })}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-900 focus:border-slate-900 focus:outline-none"
                  >
                    {UI_FONT_OPTIONS.map((f) => (
                      <option key={f.id} value={f.id}>
                        {f.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="rilis-num-font"
                    className="block text-xs font-bold text-slate-800 mb-1.5"
                  >
                    Font Angka &amp; Kode Tabel
                  </label>
                  <select
                    id="rilis-num-font"
                    value={config.numFontId}
                    onChange={(e) => updateConfig({ numFontId: e.target.value as NumFontId })}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-900 focus:border-slate-900 focus:outline-none"
                  >
                    {NUM_FONT_OPTIONS.map((f) => (
                      <option key={f.id} value={f.id}>
                        {f.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Quick Size Presets */}
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-bold text-slate-800">
                    Ukuran Font (Berlaku ke Tabel, Grafik &amp; PNG)
                  </span>
                  <div className="inline-flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        updateConfig({ headingSizePx: 12, bodySizePx: 10, smallSizePx: 9 })
                      }
                      className="rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100"
                    >
                      Padat (12 / 10 / 9)
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        updateConfig({ headingSizePx: 14, bodySizePx: 12, smallSizePx: 11 })
                      }
                      className="rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100"
                    >
                      Standar (14 / 12 / 11)
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        updateConfig({ headingSizePx: 16, bodySizePx: 14, smallSizePx: 12 })
                      }
                      className="rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100"
                    >
                      Besar Paparan (16 / 14 / 12)
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 rounded-lg border border-slate-200 bg-slate-50/70 p-3.5">
                  <div>
                    <div className="flex items-center justify-between text-xs mb-1">
                      <label htmlFor="fs-heading" className="font-semibold text-slate-700">
                        Judul &amp; Header
                      </label>
                      <span className="font-mono font-bold text-slate-900">
                        {config.headingSizePx}px
                      </span>
                    </div>
                    <input
                      id="fs-heading"
                      type="range"
                      min={11}
                      max={22}
                      step={0.5}
                      value={config.headingSizePx}
                      onChange={(e) =>
                        updateConfig({ headingSizePx: Number(e.target.value) })
                      }
                      className="w-full accent-slate-900"
                    />
                  </div>

                  <div>
                    <div className="flex items-center justify-between text-xs mb-1">
                      <label htmlFor="fs-body" className="font-semibold text-slate-700">
                        Isi Tabel &amp; Kontrol
                      </label>
                      <span className="font-mono font-bold text-slate-900">
                        {config.bodySizePx}px
                      </span>
                    </div>
                    <input
                      id="fs-body"
                      type="range"
                      min={9}
                      max={17}
                      step={0.5}
                      value={config.bodySizePx}
                      onChange={(e) =>
                        updateConfig({ bodySizePx: Number(e.target.value) })
                      }
                      className="w-full accent-slate-900"
                    />
                  </div>

                  <div>
                    <div className="flex items-center justify-between text-xs mb-1">
                      <label htmlFor="fs-small" className="font-semibold text-slate-700">
                        Label Grafik &amp; Catatan
                      </label>
                      <span className="font-mono font-bold text-slate-900">
                        {config.smallSizePx}px
                      </span>
                    </div>
                    <input
                      id="fs-small"
                      type="range"
                      min={8}
                      max={15}
                      step={0.5}
                      value={config.smallSizePx}
                      onChange={(e) =>
                        updateConfig({ smallSizePx: Number(e.target.value) })
                      }
                      className="w-full accent-slate-900"
                    />
                  </div>
                </div>
              </div>

              {/* Column Width Fit */}
              <div>
                <label
                  htmlFor="rilis-col-fit"
                  className="block text-xs font-bold text-slate-800 mb-1.5"
                >
                  Kepadatan Padding Tabel (Layar Fit to Window · PNG Fit to Content)
                </label>
                <select
                  id="rilis-col-fit"
                  value={config.columnFitMode}
                  onChange={(e) =>
                    updateConfig({ columnFitMode: e.target.value as RilisColumnFitMode })
                  }
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-900 focus:border-slate-900 focus:outline-none"
                >
                  <option value="auto">Otomatis (Layar penuh seimbang, export PNG pas isi)</option>
                  <option value="compact">Rapat / Hemat Ruang (Cocok untuk banyak indikator sekaligus)</option>
                  <option value="relaxed">Lega (Padding lebih luas)</option>
                </select>
              </div>
            </>
          ) : (
            <div className="space-y-4">
              {/* Highlight presets */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-bold text-slate-800">
                  Palet Highlight 11 Kelompok Pengeluaran
                </span>
                <div className="inline-flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => applyHighlightPreset('pastel')}
                    className="rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100"
                  >
                    Pastel Lembut
                  </button>
                  <button
                    type="button"
                    onClick={() => applyHighlightPreset('vivid')}
                    className="rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100"
                  >
                    Cerah &amp; Kontras
                  </button>
                  <button
                    type="button"
                    onClick={() => applyHighlightPreset('minimal')}
                    className="rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100"
                  >
                    Minimalis (Garis Kiri)
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {KELOMPOK_HIGHLIGHT_LIST.map((k) => {
                  const cur = config.kelompokColors[k.kode] ?? {
                    bgColor: k.bgColor,
                    accentColor: k.accentColor,
                  };
                  return (
                    <div
                      key={`cfg-hl-${k.kode}`}
                      className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2"
                    >
                      <div className="min-w-0 flex-1">
                        <div
                          className={`rounded px-2 py-1 text-xs font-semibold truncate rilis-hl-cell-${k.kode}`}
                        >
                          {k.shortLabel}
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <label
                          className="flex flex-col items-center text-[10px] font-medium text-slate-500 cursor-pointer"
                          title="Warna Latar Sel"
                        >
                          <span>Latar</span>
                          <input
                            type="color"
                            value={cur.bgColor}
                            onChange={(e) =>
                              updateKelompokColor(k.kode, { bgColor: e.target.value })
                            }
                            className="h-6 w-8 cursor-pointer rounded border border-slate-200 bg-transparent p-0"
                          />
                        </label>
                        <label
                          className="flex flex-col items-center text-[10px] font-medium text-slate-500 cursor-pointer"
                          title="Warna Garis Samping"
                        >
                          <span>Garis</span>
                          <input
                            type="color"
                            value={cur.accentColor}
                            onChange={(e) =>
                              updateKelompokColor(k.kode, { accentColor: e.target.value })
                            }
                            className="h-6 w-8 cursor-pointer rounded border border-slate-200 bg-transparent p-0"
                          />
                        </label>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="border-t border-slate-200 bg-slate-50 px-5 py-3 flex items-center justify-between gap-3">
          <span className="text-[11px] text-slate-500">
            Pengaturan tersimpan otomatis di peramban dan diterapkan ke hasil Download PNG.
          </span>
          <button
            type="button"
            onClick={closeCustomizer}
            className="rounded-lg bg-slate-900 px-4 py-1.5 text-xs font-bold text-white hover:bg-slate-800"
          >
            Selesai
          </button>
        </div>
      </div>
    </div>
  );
};
