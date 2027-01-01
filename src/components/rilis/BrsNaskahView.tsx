import React, { useEffect, useMemo, useState } from 'react';
import { Check, Copy, Download, FileText } from 'lucide-react';
import type { RilisInflasiRecord } from '../../types/rilisInflasi';
import {
  buildPlainTextNaskah,
  buildWordDocHtml,
  formatIdAndilTable,
  formatIdDecimal,
  generateBrsNaskah,
  getDefaultNomorBrs,
} from '../../utils/brsNaskahGenerator';
import { CompactToolbar } from '../ui/CompactToolbar';
import { getBrsGambar1YoyMonthlyComparison } from '../../utils/rilisInflasiAnalytics';
import { buildBrsWordChartImages } from '../../utils/brsNaskahChartImages';
import { BrsGambar1YoyChart } from './BrsNaskahCharts';
import { splitItalicSegments } from '../../utils/brsItalicize';

const ItalicText: React.FC<{ text: string }> = ({ text }) => (
  <>
    {splitItalicSegments(text).map((seg, idx) =>
      seg.italic ? (
        <em key={idx} className="italic">
          {seg.text}
        </em>
      ) : (
        <React.Fragment key={idx}>{seg.text}</React.Fragment>
      )
    )}
  </>
);

interface BrsNaskahViewProps {
  records: RilisInflasiRecord[];
  tahun: number;
  bulan: number;
  activeRegion: string;
  activeRegionLabel: string;
  nomorBrs?: string;
  onNomorBrsChange?: (value: string) => void;
  tanggalRilis?: string;
  onTanggalRilisChange?: (value: string) => void;
  judulBrs?: string;
  customQrDataUrl?: string | null;
}

function downloadBlob(content: string, fileName: string, mimeType: string) {
  const blob = new Blob(['\ufeff', content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export const BrsNaskahView: React.FC<BrsNaskahViewProps> = ({
  records,
  tahun,
  bulan,
  activeRegion,
  activeRegionLabel,
  nomorBrs: controlledNomor,
  onNomorBrsChange,
  tanggalRilis: controlledTanggal,
  onTanggalRilisChange,
  judulBrs,
  customQrDataUrl,
}) => {
  const [localNomor, setLocalNomor] = useState<string>(() => getDefaultNomorBrs(tahun, bulan));
  const [localTanggal, setLocalTanggal] = useState<string>('');
  const [includeSubKelompok, setIncludeSubKelompok] = useState(true);
  const [includeCharts, setIncludeCharts] = useState(true);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const nomorBrs = controlledNomor !== undefined ? controlledNomor : localNomor;
  const setNomorBrs = onNomorBrsChange ?? setLocalNomor;
  const tanggalRilis = controlledTanggal !== undefined ? controlledTanggal : localTanggal;
  const setTanggalRilis = onTanggalRilisChange ?? setLocalTanggal;

  useEffect(() => {
    if (controlledNomor === undefined) setLocalNomor(getDefaultNomorBrs(tahun, bulan));
    if (controlledTanggal === undefined) setLocalTanggal('');
  }, [tahun, bulan, controlledNomor, controlledTanggal]);

  const doc = useMemo(
    () =>
      generateBrsNaskah(records, tahun, bulan, activeRegion, activeRegionLabel, {
        nomorBrs,
        tanggalRilis,
        judul: judulBrs,
      }),
    [records, tahun, bulan, activeRegion, activeRegionLabel, nomorBrs, tanggalRilis, judulBrs]
  );

  const yoyMonthlySeries = useMemo(
    () => getBrsGambar1YoyMonthlyComparison(records, tahun, bulan, activeRegion),
    [records, tahun, bulan, activeRegion]
  );

  const handleCopyText = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      window.setTimeout(() => {
        setCopiedId((prev) => (prev === id ? null : prev));
      }, 1800);
    } catch {
      const textarea = document.createElement('textarea');
      textarea.value = text;
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      try {
        document.execCommand('copy');
        setCopiedId(id);
        window.setTimeout(() => {
          setCopiedId((prev) => (prev === id ? null : prev));
        }, 1800);
      } finally {
        document.body.removeChild(textarea);
      }
    }
  };

  const handleDownloadDoc = () => {
    const baseCharts = includeCharts
      ? buildBrsWordChartImages(doc, yoyMonthlySeries)
      : {};
    const chartImages =
      includeCharts || customQrDataUrl
        ? { ...baseCharts, qrCodeDataUrl: customQrDataUrl ?? undefined }
        : undefined;
    const html = buildWordDocHtml(doc, includeSubKelompok, chartImages);
    downloadBlob(
      html,
      `Naskah_BRS_IHK_${activeRegion}_${tahun}_${String(bulan).padStart(2, '0')}.doc`,
      'application/msword;charset=utf-8'
    );
  };

  const handleDownloadTxt = () => {
    const text = buildPlainTextNaskah(doc, includeSubKelompok);
    downloadBlob(
      text,
      `Naskah_BRS_IHK_${activeRegion}_${tahun}_${String(bulan).padStart(2, '0')}.txt`,
      'text/plain;charset=utf-8'
    );
  };

  const scrollToSection = (id: string) => {
    const el = document.getElementById(id);
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const renderSectionCopyButton = (id: string, text: string, label = 'Salin') => {
    const isCopied = copiedId === id;
    return (
      <button
        type="button"
        onClick={() => handleCopyText(id, text)}
        className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 text-[11px] font-semibold transition-colors whitespace-nowrap shrink-0 ${
          isCopied
            ? 'border-emerald-300 bg-emerald-50 text-emerald-700'
            : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:text-slate-900'
        }`}
      >
        {isCopied ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
        <span>{isCopied ? 'Tersalin' : label}</span>
      </button>
    );
  };

  return (
    <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
      <CompactToolbar
        title={`Template Naskah BRS — ${doc.regionDisplayName}`}
        subtitle={`${doc.periodLabel} · Format otomatis sesuai naskah resmi BRS BPS`}
        tooltip="Seluruh angka, peringkat komoditas, subkelompok, perbandingan antar tahun, dan antarwilayah otomatis ditarik dari data bulan berjalan. Anda dapat menyalin per bagian atau mengunduh versi .DOC (Word) siap edit."
        filters={
          <div className="flex flex-wrap items-center gap-2">
            <label className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 cursor-pointer select-none whitespace-nowrap">
              <input
                type="checkbox"
                checked={includeSubKelompok}
                onChange={(e) => setIncludeSubKelompok(e.target.checked)}
                className="h-3.5 w-3.5 rounded border-slate-300 text-orange-600 focus:ring-orange-500"
              />
              <span>Sertakan 1.1–1.11</span>
            </label>
            <label className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 cursor-pointer select-none whitespace-nowrap">
              <input
                type="checkbox"
                checked={includeCharts}
                onChange={(e) => setIncludeCharts(e.target.checked)}
                className="h-3.5 w-3.5 rounded border-slate-300 text-orange-600 focus:ring-orange-500"
              />
              <span>Sertakan Grafik</span>
            </label>
            <button
              type="button"
              onClick={() =>
                handleCopyText('all', buildPlainTextNaskah(doc, includeSubKelompok))
              }
              className={`inline-flex h-8 items-center gap-1.5 rounded-md border px-2.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                copiedId === 'all'
                  ? 'border-emerald-300 bg-emerald-50 text-emerald-700'
                  : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50 hover:text-slate-900'
              }`}
            >
              {copiedId === 'all' ? (
                <Check className="h-3.5 w-3.5" />
              ) : (
                <Copy className="h-3.5 w-3.5" />
              )}
              <span>{copiedId === 'all' ? 'Tersalin!' : 'Salin Semua'}</span>
            </button>
            <button
              type="button"
              onClick={handleDownloadTxt}
              className="inline-flex h-8 items-center gap-1.5 rounded-md border border-slate-300 bg-white px-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 hover:text-slate-900 whitespace-nowrap"
            >
              <FileText className="h-3.5 w-3.5" />
              <span>.TXT</span>
            </button>
          </div>
        }
        primaryAction={{
          label: 'Download .DOC',
          icon: <Download className="h-3.5 w-3.5" />,
          tone: 'secondary',
          onClick: handleDownloadDoc,
        }}
      />

      {/* Editable release metadata & section jump links */}
      <div className="bg-slate-50 border-b border-slate-200 px-4 py-2.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-1.5">
            <label htmlFor="brs-nomor-input" className="text-[11px] font-semibold text-slate-600">
              No. BRS
            </label>
            <input
              id="brs-nomor-input"
              type="text"
              value={nomorBrs}
              onChange={(e) => setNomorBrs(e.target.value)}
              placeholder={getDefaultNomorBrs(tahun, bulan)}
              className="h-7 w-44 rounded border border-slate-300 bg-white px-2 text-xs text-slate-800 focus:border-orange-500 focus:outline-none"
            />
          </div>
          <div className="flex items-center gap-1.5">
            <label htmlFor="brs-tanggal-input" className="text-[11px] font-semibold text-slate-600">
              Tgl. Rilis
            </label>
            <input
              id="brs-tanggal-input"
              type="text"
              value={tanggalRilis}
              onChange={(e) => setTanggalRilis(e.target.value)}
              placeholder={doc.tanggalRilis}
              className="h-7 w-36 rounded border border-slate-300 bg-white px-2 text-xs text-slate-800 focus:border-orange-500 focus:outline-none"
            />
          </div>
        </div>

        <nav
          aria-label="Lompat ke bagian naskah"
          className="flex flex-wrap items-center gap-1.5 text-[11px] font-semibold"
        >
          {[
            { id: 'naskah-ringkasan', label: 'Ringkasan' },
            { id: 'naskah-bag1', label: '1. Kelompok' },
            ...(includeSubKelompok ? [{ id: 'naskah-subkelompok', label: '1.1–1.11' }] : []),
            { id: 'naskah-bag2', label: '2. Antar Tahun' },
            ...(doc.bagian3 ? [{ id: 'naskah-bag3', label: '3. Antarwilayah' }] : []),
          ].map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => scrollToSection(item.id)}
              className="rounded border border-slate-200 bg-white px-2 py-0.5 text-slate-600 hover:border-orange-300 hover:text-orange-700 transition-colors"
            >
              {item.label}
            </button>
          ))}
        </nav>
      </div>

      {!doc.hasData ? (
        <div className="px-6 py-12 text-center text-sm text-slate-500">
          Belum ada data IHK/inflasi umum untuk <strong>{doc.regionDisplayName}</strong> pada{' '}
          <strong>{doc.periodLabel}</strong>. Silakan unggah LK BRS terlebih dahulu di Pusat Upload.
        </div>
      ) : (
        <div className="bg-slate-100/70 p-4 sm:p-6">
          <article className="brs-naskah-paper mx-auto max-w-4xl bg-white border border-slate-200 rounded-md shadow-xs px-6 sm:px-10 py-8 space-y-6 text-[#111827]">
            {/* Document Masthead */}
            <header className="border-b-2 border-amber-400 pb-4 space-y-1.5">
              <div className="flex items-start justify-between gap-4">
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <span className="text-[12pt] font-black tracking-wide text-[#f48238] uppercase">
                      Berita Resmi Statistik
                    </span>
                    <span className="text-[10pt] font-normal text-slate-700">
                      {doc.nomorBrs}, {doc.tanggalRilis}
                    </span>
                  </div>
                  <h2 className="text-[20pt] sm:text-[22pt] font-black text-[#f48238] leading-[1.18]">
                    <ItalicText text={doc.judul} />
                  </h2>
                </div>
                {customQrDataUrl && (
                  <img
                    src={customQrDataUrl}
                    alt="QR Code BRS"
                    className="h-16 w-16 shrink-0 rounded border border-slate-200 bg-white p-0.5 object-contain"
                  />
                )}
              </div>
              <p className="text-[14pt] font-bold text-[#111827] bg-orange-50/80 border-l-4 border-[#f48238] px-3 py-2 mt-2 leading-[1.28]">
                <ItalicText text={doc.coverHighlight} />
              </p>
            </header>

            {/* Ringkasan Eksekutif */}
            <section id="naskah-ringkasan" className="scroll-mt-4 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-[10pt] font-bold uppercase tracking-wider text-slate-500">
                  Ringkasan Utama
                </h3>
                {renderSectionCopyButton(
                  'ringkasan',
                  doc.ringkasanBullets.map((b) => `• ${b}`).join('\n')
                )}
              </div>
              <ul className="space-y-2.5 text-[13pt] font-normal leading-[1.35] text-justify list-disc pl-5 marker:text-[#f48238]">
                {doc.ringkasanBullets.map((b, i) => (
                  <li key={`ring-${i}`}>
                    <ItalicText text={b} />
                  </li>
                ))}
              </ul>
            </section>

            {/* Bagian 1: Indeks Harga Konsumen/Inflasi Menurut Kelompok */}
            <section id="naskah-bag1" className="scroll-mt-4 space-y-4 pt-2 border-t border-slate-100">
              <div className="flex items-start justify-between gap-2">
                <h3 className="text-[14pt] font-bold text-[#f48238] leading-[1.25]">
                  1. Indeks Harga Konsumen/Inflasi Menurut Kelompok
                </h3>
                {renderSectionCopyButton(
                  'bag1',
                  [
                    '1. Indeks Harga Konsumen/Inflasi Menurut Kelompok',
                    doc.bagian1Intro,
                    '',
                    ...doc.bagian1AfterTabel,
                  ].join('\n\n')
                )}
              </div>

              <p className="text-[12pt] font-normal leading-[1.32] text-justify">
                <ItalicText text={doc.bagian1Intro} />
              </p>

              {/* Tabel 1 */}
              <div className="space-y-1.5">
                <div className="text-[12pt] font-bold text-[#f48238] leading-[1.25]">
                  Tabel 1 &nbsp; IHK dan Tingkat Inflasi <em className="italic">Month to Month</em> (
                  <em className="italic">m-to-m</em>), <em className="italic">Year to Date</em> (
                  <em className="italic">y-to-d</em>), dan <em className="italic">Year on Year</em> (
                  <em className="italic">y-on-y</em>) {doc.regionDisplayName} Menurut Kelompok
                  Pengeluaran (2022=100), {doc.periodLabel}
                </div>
                <div className="overflow-x-auto border border-orange-200 rounded-sm">
                  <table className="w-full min-w-[700px] text-[8.5pt] border-collapse">
                    <thead>
                      <tr className="bg-[#f48238] text-white text-[8pt]">
                        <th className="px-2.5 py-2 text-left font-bold border-r border-white/25 min-w-[200px]">
                          Kelompok Pengeluaran
                        </th>
                        <th className="px-2 py-2 text-center font-bold border-r border-white/25 leading-tight">
                          <div>IHK</div>
                          <div>{doc.prevYearPeriodLabel}</div>
                        </th>
                        <th className="px-2 py-2 text-center font-bold border-r border-white/25 leading-tight">
                          <div>IHK</div>
                          <div>{doc.periodLabel}</div>
                        </th>
                        <th className="px-2 py-2 text-center font-bold border-r border-white/25 leading-tight">
                          <div>
                            Inflasi <em className="italic">m-to-m</em>
                          </div>
                          <div>{doc.periodLabel}¹⁾ (%)</div>
                        </th>
                        <th className="px-2 py-2 text-center font-bold border-r border-white/25 leading-tight">
                          <div>
                            Inflasi <em className="italic">y-to-d</em>
                          </div>
                          <div>{doc.periodLabel}²⁾ (%)</div>
                        </th>
                        <th className="px-2 py-2 text-center font-bold border-r border-white/25 leading-tight">
                          <div>
                            Inflasi <em className="italic">y-on-y</em>
                          </div>
                          <div>{doc.periodLabel}³⁾ (%)</div>
                        </th>
                        <th className="px-2 py-2 text-center font-bold border-r border-white/25 leading-tight">
                          <div>
                            Andil <em className="italic">m-to-m</em>
                          </div>
                          <div>{doc.periodLabel} (%)</div>
                        </th>
                        <th className="px-2 py-2 text-center font-bold leading-tight">
                          <div>
                            Andil <em className="italic">y-on-y</em>
                          </div>
                          <div>{doc.periodLabel} (%)</div>
                        </th>
                      </tr>
                      <tr className="bg-[#f7c96b] text-[#1f2937] text-[8pt] font-bold">
                        <th className="px-2 py-0.5 text-center">(1)</th>
                        <th className="px-2 py-0.5 text-center">(2)</th>
                        <th className="px-2 py-0.5 text-center">(3)</th>
                        <th className="px-2 py-0.5 text-center">(4)</th>
                        <th className="px-2 py-0.5 text-center">(5)</th>
                        <th className="px-2 py-0.5 text-center">(6)</th>
                        <th className="px-2 py-0.5 text-center">(7)</th>
                        <th className="px-2 py-0.5 text-center">(8)</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-amber-200/70">
                      {doc.tabel1.umum && (
                        <tr className="bg-white font-bold text-slate-900 border-b border-amber-300/80">
                          <td className="px-2.5 py-1.5">
                            <ItalicText text={doc.tabel1.umum.kelompokNama} />
                          </td>
                          <td className="px-2 py-1.5 text-right font-mono tabular-nums">
                            {formatIdDecimal(doc.tabel1.umum.ihkPrevYear, 2)}
                          </td>
                          <td className="px-2 py-1.5 text-right font-mono tabular-nums">
                            {formatIdDecimal(doc.tabel1.umum.ihkCurr, 2)}
                          </td>
                          <td className="px-2 py-1.5 text-right font-mono tabular-nums">
                            {formatIdDecimal(doc.tabel1.umum.infMom, 2)}
                          </td>
                          <td className="px-2 py-1.5 text-right font-mono tabular-nums">
                            {formatIdDecimal(doc.tabel1.umum.infYtd, 2)}
                          </td>
                          <td className="px-2 py-1.5 text-right font-mono tabular-nums">
                            {formatIdDecimal(doc.tabel1.umum.infYoy, 2)}
                          </td>
                          <td className="px-2 py-1.5 text-right font-mono tabular-nums">
                            {formatIdAndilTable(doc.tabel1.umum.andilMom)}
                          </td>
                          <td className="px-2 py-1.5 text-right font-mono tabular-nums">
                            {formatIdAndilTable(doc.tabel1.umum.andilYoy)}
                          </td>
                        </tr>
                      )}
                      {doc.tabel1.rows.map((r, idx) => (
                        <tr
                          key={`nt1-${r.kelompokKode}`}
                          className={idx % 2 === 0 ? 'bg-amber-50/75' : 'bg-white'}
                        >
                          <td className="px-2.5 py-1.5 leading-snug">{r.kelompokNama}</td>
                          <td className="px-2 py-1.5 text-right font-mono tabular-nums">
                            {formatIdDecimal(r.ihkPrevYear, 2)}
                          </td>
                          <td className="px-2 py-1.5 text-right font-mono tabular-nums">
                            {formatIdDecimal(r.ihkCurr, 2)}
                          </td>
                          <td className="px-2 py-1.5 text-right font-mono tabular-nums">
                            {formatIdDecimal(r.infMom, 2)}
                          </td>
                          <td className="px-2 py-1.5 text-right font-mono tabular-nums">
                            {formatIdDecimal(r.infYtd, 2)}
                          </td>
                          <td className="px-2 py-1.5 text-right font-mono tabular-nums">
                            {formatIdDecimal(r.infYoy, 2)}
                          </td>
                          <td className="px-2 py-1.5 text-right font-mono tabular-nums">
                            {formatIdAndilTable(r.andilMom)}
                          </td>
                          <td className="px-2 py-1.5 text-right font-mono tabular-nums">
                            {formatIdAndilTable(r.andilYoy)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <div className="text-[8pt] leading-[1.3] text-[#111827] space-y-0.5 pt-1">
                  <div>Keterangan:</div>
                  <div className="font-bold">
                    ¹⁾ Persentase perubahan IHK {doc.periodLabel} terhadap IHK{' '}
                    {doc.prevMonthPeriodLabel}
                  </div>
                  <div className="font-bold">
                    ²⁾ Persentase perubahan IHK {doc.periodLabel} terhadap IHK Desember{' '}
                    {doc.prevYear}
                  </div>
                  <div className="font-bold">
                    ³⁾ Persentase perubahan IHK {doc.periodLabel} terhadap IHK{' '}
                    {doc.prevYearPeriodLabel}
                  </div>
                  <div className="font-bold">~0 = Data sangat kecil mendekati nol</div>
                </div>
              </div>

              <div className="space-y-3 text-[12pt] font-normal leading-[1.32] text-justify">
                {doc.bagian1AfterTabel.map((p, idx) => (
                  <p key={`b1a-${idx}`}>
                    <ItalicText text={p} />
                  </p>
                ))}
              </div>
            </section>

            {/* Sub-bagian 1.1 – 1.11 */}
            {includeSubKelompok && doc.subBagianKelompok.length > 0 && (
              <section id="naskah-subkelompok" className="scroll-mt-4 space-y-5 pt-2 border-t border-slate-100">
                {doc.subBagianKelompok.map((sub) => (
                  <div key={`sub-${sub.kode}`} className="space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <h4 className="text-[12pt] font-bold text-[#f48238] leading-[1.25]">
                        {sub.nomor}. <ItalicText text={sub.judul} />
                      </h4>
                      {renderSectionCopyButton(
                        `sub-${sub.kode}`,
                        [`${sub.nomor}. ${sub.judul}`, ...sub.paragraphs].join('\n')
                      )}
                    </div>
                    <div className="space-y-2 text-[12pt] font-normal leading-[1.32] text-justify">
                      {sub.paragraphs.map((p, i) => (
                        <p key={`sub-${sub.kode}-p${i}`}>
                          <ItalicText text={p} />
                        </p>
                      ))}
                    </div>
                  </div>
                ))}
              </section>
            )}

            {/* Bagian 2: Perbandingan Inflasi Antar Tahun */}
            <section id="naskah-bag2" className="scroll-mt-4 space-y-3 pt-2 border-t border-slate-100">
              <div className="flex items-start justify-between gap-2">
                <h3 className="text-[14pt] font-bold text-[#f48238] leading-[1.25]">
                  2. Perbandingan Inflasi Antar Tahun
                </h3>
                {renderSectionCopyButton(
                  'bag2',
                  ['2. Perbandingan Inflasi Antar Tahun', doc.bagian2.intro].join('\n')
                )}
              </div>
              <p className="text-[12pt] font-normal leading-[1.32] text-justify">
                <ItalicText text={doc.bagian2.intro} />
              </p>

              <div className="space-y-1.5">
                <div className="text-[12pt] font-bold text-[#f48238] leading-[1.25]">
                  Tabel 2 &nbsp; Tingkat Inflasi <em className="italic">Month to Month</em> (
                  <em className="italic">m-to-m</em>), <em className="italic">Year to Date</em> (
                  <em className="italic">y-to-d</em>), dan <em className="italic">Year on Year</em> (
                  <em className="italic">y-on-y</em>) {doc.regionDisplayName}, {doc.bagian2.years[0]}–
                  {doc.bagian2.years[2]} (Persen)
                </div>
                <div className="overflow-x-auto border border-orange-200 rounded-sm">
                  <table className="w-full min-w-[420px] text-[8.5pt] border-collapse">
                    <thead>
                      <tr className="bg-[#f48238] text-white text-[8pt]">
                        <th className="px-3 py-2 text-left font-bold border-r border-white/25">
                          Tingkat Inflasi
                        </th>
                        {doc.bagian2.years.map((y, idx) => (
                          <th
                            key={`t2y-${y}`}
                            className={`px-3 py-2 text-right font-bold w-28 ${
                              idx < 2 ? 'border-r border-white/25' : ''
                            }`}
                          >
                            {y}
                          </th>
                        ))}
                      </tr>
                      <tr className="bg-[#f7c96b] text-[#1f2937] text-[8pt] font-bold">
                        <th className="px-3 py-0.5 text-center">(1)</th>
                        <th className="px-3 py-0.5 text-center">(2)</th>
                        <th className="px-3 py-0.5 text-center">(3)</th>
                        <th className="px-3 py-0.5 text-center">(4)</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-amber-200/70">
                      {doc.bagian2.rows.map((row, idx) => (
                        <tr
                          key={`t2r-${row.label}`}
                          className={idx % 2 === 0 ? 'bg-amber-50/75' : 'bg-white'}
                        >
                          <td className="px-3 py-1.5 text-[9pt] font-normal">
                            <ItalicText text={row.label} />
                          </td>
                          {row.values.map((v, vi) => (
                            <td
                              key={`t2v-${row.label}-${vi}`}
                              className="px-3 py-1.5 text-right font-mono tabular-nums"
                            >
                              {formatIdDecimal(v, 2)}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {includeCharts && (
                <div className="pt-2">
                  <BrsGambar1YoyChart doc={doc} series={yoyMonthlySeries} />
                </div>
              )}
            </section>

            {/* Bagian 3: Antarwilayah Cakupan IHK */}
            {doc.bagian3 && (
              <section id="naskah-bag3" className="scroll-mt-4 space-y-3 pt-2 border-t border-slate-100">
                <div className="flex items-start justify-between gap-2">
                  <h3 className="text-[14pt] font-bold text-[#f48238] leading-[1.25]">
                    3. Indeks Harga Konsumen dan Inflasi Antarwilayah Cakupan IHK
                  </h3>
                  {renderSectionCopyButton(
                    'bag3',
                    [
                      '3. Indeks Harga Konsumen dan Inflasi Antarwilayah Cakupan IHK',
                      doc.bagian3.intro,
                    ].join('\n')
                  )}
                </div>
                <p className="text-[12pt] font-normal leading-[1.32] text-justify">
                  <ItalicText text={doc.bagian3.intro} />
                </p>

                <div className="space-y-1.5">
                  <div className="text-[12pt] font-bold text-[#f48238] leading-[1.25]">
                    Tabel 3 &nbsp; Perbandingan IHK dan Tingkat Inflasi Kabupaten/Kota Cakupan IHK
                    di Provinsi Kalimantan Barat (2022=100), {doc.periodLabel}
                  </div>
                  <div className="overflow-x-auto border border-orange-200 rounded-sm">
                    <table className="w-full min-w-[540px] text-[8.5pt] border-collapse">
                      <thead>
                        <tr className="bg-[#f48238] text-white text-[8.5pt]">
                          <th
                            rowSpan={2}
                            className="px-3 py-2 text-left font-bold align-middle border-r border-white/25"
                          >
                            KABUPATEN/KOTA
                          </th>
                          <th
                            colSpan={4}
                            className="px-3 py-1.5 text-center font-bold border-b border-white/25"
                          >
                            {doc.periodLabel}
                          </th>
                        </tr>
                        <tr className="bg-[#f48238] text-white text-[8.5pt]">
                          <th className="px-2.5 py-1.5 text-center font-bold border-r border-white/25">
                            IHK
                          </th>
                          <th className="px-2.5 py-1.5 text-center font-bold border-r border-white/25">
                            Inflasi <em className="italic">m-to-m</em> (%)
                          </th>
                          <th className="px-2.5 py-1.5 text-center font-bold border-r border-white/25">
                            Inflasi <em className="italic">y-on-y</em> (%)
                          </th>
                          <th className="px-2.5 py-1.5 text-center font-bold">
                            Inflasi <em className="italic">y-to-d</em> (%)
                          </th>
                        </tr>
                        <tr className="bg-[#f7c96b] text-[#1f2937] text-[8.5pt] font-bold">
                          <th className="px-3 py-0.5 text-center">(1)</th>
                          <th className="px-2.5 py-0.5 text-center">(2)</th>
                          <th className="px-2.5 py-0.5 text-center">(3)</th>
                          <th className="px-2.5 py-0.5 text-center">(4)</th>
                          <th className="px-2.5 py-0.5 text-center">(5)</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-amber-200/70">
                        {doc.bagian3.rows.map((r, idx) => (
                          <tr
                            key={`t3-${r.kodeKota}`}
                            className={idx % 2 === 0 ? 'bg-amber-50/75' : 'bg-white'}
                          >
                            <td className="px-3 py-1.5 font-medium">
                              {r.no}. {r.namaTabel} {r.footnote}
                            </td>
                            <td className="px-2.5 py-1.5 text-right font-mono tabular-nums">
                              {formatIdDecimal(r.ihk, 2)}
                            </td>
                            <td className="px-2.5 py-1.5 text-right font-mono tabular-nums">
                              {formatIdDecimal(r.infMom, 2)}
                            </td>
                            <td className="px-2.5 py-1.5 text-right font-mono tabular-nums">
                              {formatIdDecimal(r.infYoy, 2)}
                            </td>
                            <td className="px-2.5 py-1.5 text-right font-mono tabular-nums">
                              {formatIdDecimal(r.infYtd, 2)}
                            </td>
                          </tr>
                        ))}
                        {doc.bagian3.provRow && (
                          <tr className="bg-orange-200/70 font-bold text-slate-900">
                            <td className="px-3 py-2">{doc.bagian3.provRow.namaTabel}</td>
                            <td className="px-2.5 py-2 text-right font-mono tabular-nums">
                              {formatIdDecimal(doc.bagian3.provRow.ihk, 2)}
                            </td>
                            <td className="px-2.5 py-2 text-right font-mono tabular-nums">
                              {formatIdDecimal(doc.bagian3.provRow.infMom, 2)}
                            </td>
                            <td className="px-2.5 py-2 text-right font-mono tabular-nums">
                              {formatIdDecimal(doc.bagian3.provRow.infYoy, 2)}
                            </td>
                            <td className="px-2.5 py-2 text-right font-mono tabular-nums">
                              {formatIdDecimal(doc.bagian3.provRow.infYtd, 2)}
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                  <div className="text-[8pt] leading-[1.3] text-[#111827] space-y-0.5 pt-1">
                    <div>Keterangan:</div>
                    {doc.bagian3.footnotes.map((fn, i) => (
                      <div key={`t3fn-${i}`}>{fn}</div>
                    ))}
                  </div>
                </div>
              </section>
            )}
          </article>
        </div>
      )}
    </section>
  );
};
