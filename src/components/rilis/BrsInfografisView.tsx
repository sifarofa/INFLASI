import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Copy, Download, FileDown, QrCode, Upload, X } from 'lucide-react';
import type { RilisInflasiRecord } from '../../types/rilisInflasi';
import { generateBrsNaskah, getDefaultNomorBrs } from '../../utils/brsNaskahGenerator';
import {
  type InfografisFormat,
  type InfografisMetric,
  renderBrsInfografisCanvas,
} from '../../utils/brsInfografisCanvas';
import {
  type BrsInfografisAssets,
  loadBrsInfografisAssets,
} from '../../utils/brsInfografisAssets';
import { downloadCanvasAsPdf } from '../../utils/canvasToPdf';
import { CompactToolbar } from '../ui/CompactToolbar';

interface BrsInfografisViewProps {
  records: RilisInflasiRecord[];
  tahun: number;
  bulan: number;
  activeRegion: string;
  activeRegionLabel: string;
  nomorBrs?: string;
  onNomorBrsChange?: (value: string) => void;
  tanggalRilis?: string;
  onTanggalRilisChange?: (value: string) => void;
  customQrDataUrl?: string | null;
  onCustomQrChange?: (dataUrl: string | null) => void;
}

const EMPTY_ASSETS: BrsInfografisAssets = {
  kalbarMap: null,
  bpsLogoMark: null,
  moneyIllus: null,
  rpTruck: null,
  skyline: null,
  qrCode: null,
};

export const BrsInfografisView: React.FC<BrsInfografisViewProps> = ({
  records,
  tahun,
  bulan,
  activeRegion,
  activeRegionLabel,
  nomorBrs: controlledNomor,
  onNomorBrsChange,
  tanggalRilis: controlledTanggal,
  onTanggalRilisChange,
  customQrDataUrl: controlledQr,
  onCustomQrChange,
}) => {
  const [format, setFormat] = useState<InfografisFormat>('pdf');
  const [metric, setMetric] = useState<InfografisMetric>('YOY');
  const [showQr, setShowQr] = useState<boolean>(true);
  const [localNomor, setLocalNomor] = useState<string>(() => getDefaultNomorBrs(tahun, bulan));
  const [localTanggal, setLocalTanggal] = useState<string>('');
  const [localQr, setLocalQr] = useState<string | null>(null);
  const [websiteUrl, setWebsiteUrl] = useState<string>('https://kalbar.bps.go.id');
  const [assets, setAssets] = useState<BrsInfografisAssets>(EMPTY_ASSETS);
  const [customQrImg, setCustomQrImg] = useState<HTMLImageElement | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [copiedImg, setCopiedImg] = useState(false);
  const qrInputRef = useRef<HTMLInputElement | null>(null);

  const nomorBrs = controlledNomor !== undefined ? controlledNomor : localNomor;
  const setNomorBrs = onNomorBrsChange ?? setLocalNomor;
  const tanggalRilis = controlledTanggal !== undefined ? controlledTanggal : localTanggal;
  const setTanggalRilis = onTanggalRilisChange ?? setLocalTanggal;
  const customQrDataUrl = controlledQr !== undefined ? controlledQr : localQr;
  const setCustomQrDataUrl = onCustomQrChange ?? setLocalQr;

  useEffect(() => {
    if (controlledNomor === undefined) setLocalNomor(getDefaultNomorBrs(tahun, bulan));
    if (controlledTanggal === undefined) setLocalTanggal('');
  }, [tahun, bulan, controlledNomor, controlledTanggal]);

  useEffect(() => {
    let active = true;
    loadBrsInfografisAssets().then((loaded) => {
      if (active) setAssets(loaded);
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!customQrDataUrl) {
      setCustomQrImg(null);
      return;
    }
    let active = true;
    const img = new Image();
    img.onload = () => {
      if (active) setCustomQrImg(img);
    };
    img.onerror = () => {
      if (active) setCustomQrImg(null);
    };
    img.src = customQrDataUrl;
    return () => {
      active = false;
    };
  }, [customQrDataUrl]);

  const effectiveAssets = useMemo<BrsInfografisAssets>(
    () => ({
      ...assets,
      qrCode: customQrImg ?? assets.qrCode,
    }),
    [assets, customQrImg]
  );

  const doc = useMemo(
    () =>
      generateBrsNaskah(records, tahun, bulan, activeRegion, activeRegionLabel, {
        nomorBrs,
        tanggalRilis,
      }),
    [records, tahun, bulan, activeRegion, activeRegionLabel, nomorBrs, tanggalRilis]
  );

  useEffect(() => {
    if (!doc.hasData) {
      setPreviewUrl(null);
      return;
    }
    const draw = () => {
      const canvas = renderBrsInfografisCanvas(doc, records, effectiveAssets, {
        format,
        metric,
        showQr,
        websiteUrl,
      });
      setPreviewUrl(canvas ? canvas.toDataURL('image/png') : null);
    };
    draw();
    let cancelled = false;
    if (document.fonts?.ready) {
      document.fonts.ready.then(() => {
        if (!cancelled) draw();
      });
    }
    return () => {
      cancelled = true;
    };
  }, [doc, records, effectiveAssets, format, metric, showQr, websiteUrl]);

  const handleQrUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !file.type.startsWith('image/')) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setCustomQrDataUrl(reader.result);
        setShowQr(true);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleDownloadPng = () => {
    const canvas = renderBrsInfografisCanvas(doc, records, effectiveAssets, {
      format,
      metric,
      showQr,
      websiteUrl,
    });
    if (!canvas) return;
    const url = canvas.toDataURL('image/png');
    const a = document.createElement('a');
    a.href = url;
    const tag = format === 'pdf' ? 'A4_PDF' : format === 'portrait' ? '4x5' : '16x9';
    a.download = `Infografis_BRS_${activeRegion}_${tahun}_${String(bulan).padStart(2, '0')}_${tag}.png`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  const handleDownloadPdf = () => {
    const canvas = renderBrsInfografisCanvas(doc, records, effectiveAssets, {
      format,
      metric,
      showQr,
      websiteUrl,
    });
    if (!canvas) return;
    const tag = format === 'pdf' ? 'A4' : format === 'portrait' ? '4x5' : '16x9';
    const pageDims =
      format === 'pdf'
        ? { pageWidthPt: 595.28, pageHeightPt: 841.89 }
        : format === 'portrait'
          ? { pageWidthPt: 540, pageHeightPt: 675 }
          : { pageWidthPt: 841.89, pageHeightPt: 473.56 };
    downloadCanvasAsPdf(
      canvas,
      `Infografis_BRS_${activeRegion}_${tahun}_${String(bulan).padStart(2, '0')}_${tag}.pdf`,
      {
        ...pageDims,
        title: `Infografis BRS ${doc.regionDisplayName} ${doc.periodLabel}`,
        jpegQuality: 0.96,
        upscaleFactor: 1.5,
      }
    );
  };

  const handleCopyImage = async () => {
    const canvas = renderBrsInfografisCanvas(doc, records, effectiveAssets, {
      format,
      metric,
      showQr,
      websiteUrl,
    });
    if (!canvas) return;
    try {
      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob((b) => resolve(b), 'image/png')
      );
      if (!blob || typeof ClipboardItem === 'undefined') return;
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
      setCopiedImg(true);
      window.setTimeout(() => setCopiedImg(false), 1800);
    } catch {
      // Clipboard API may be blocked by browser permissions
    }
  };

  const sizeLabel =
    format === 'pdf'
      ? 'Sesuai PDF A4 (1200×1702)'
      : format === 'portrait'
        ? 'Feed 4:5 (1080×1350)'
        : 'Slide 16:9 (1600×900)';

  return (
    <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
      <CompactToolbar
        title={`Infografis BRS — ${doc.regionDisplayName}`}
        subtitle={`${doc.periodLabel} · ${sizeLabel} · Siap unduh PNG & PDF`}
        tooltip="Template mengikuti tata letak Gambar 2 PDF BRS resmi BPS Provinsi Kalimantan Barat. No. BRS, tanggal rilis, dan QR Code tersinkron otomatis dengan Naskah BRS."
        filters={
          <div className="flex flex-wrap items-center gap-2">
            <div
              className="inline-flex h-8 items-center rounded-md border border-slate-300 bg-slate-100 p-0.5"
              role="group"
              aria-label="Format rasio infografis"
            >
              {(
                [
                  { id: 'pdf', label: 'Sesuai PDF' },
                  { id: 'portrait', label: 'Feed 4:5' },
                  { id: 'landscape', label: 'Slide 16:9' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  aria-pressed={format === opt.id}
                  onClick={() => setFormat(opt.id)}
                  className={`h-full rounded px-2.5 text-xs font-bold transition-colors whitespace-nowrap ${
                    format === opt.id
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <div
              className="inline-flex h-8 items-center rounded-md border border-slate-300 bg-slate-100 p-0.5"
              role="group"
              aria-label="Indikator infografis"
            >
              {(
                [
                  { id: 'YOY', label: 'YoY' },
                  { id: 'MOM', label: 'MtM' },
                  { id: 'YTD', label: 'YtD' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  aria-pressed={metric === opt.id}
                  onClick={() => setMetric(opt.id)}
                  className={`h-full rounded px-2 text-xs font-bold transition-colors whitespace-nowrap ${
                    metric === opt.id
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              aria-pressed={showQr}
              onClick={() => setShowQr((prev) => !prev)}
              className={`inline-flex h-8 items-center gap-1.5 rounded-md border px-2.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                showQr
                  ? 'border-purple-300 bg-purple-50 text-purple-800'
                  : 'border-slate-300 bg-white text-slate-600 hover:bg-slate-50 hover:text-slate-900'
              }`}
            >
              <QrCode className="h-3.5 w-3.5" />
              <span>QR Code</span>
            </button>

            <input
              ref={qrInputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp,image/svg+xml"
              className="hidden"
              onChange={handleQrUpload}
            />
            <button
              type="button"
              onClick={() => qrInputRef.current?.click()}
              className="inline-flex h-8 items-center gap-1.5 rounded-md border border-slate-300 bg-white px-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 hover:text-slate-900 whitespace-nowrap"
            >
              <Upload className="h-3.5 w-3.5" />
              <span>{customQrDataUrl ? 'Ganti QR' : 'Upload QR'}</span>
            </button>
            {customQrDataUrl && (
              <button
                type="button"
                onClick={() => setCustomQrDataUrl(null)}
                title="Kembalikan ke QR Code bawaan"
                className="inline-flex h-8 items-center gap-1 rounded-md border border-slate-300 bg-white px-2 text-xs font-semibold text-slate-600 hover:bg-rose-50 hover:border-rose-200 hover:text-rose-700 whitespace-nowrap"
              >
                <X className="h-3.5 w-3.5" />
                <span>Reset QR</span>
              </button>
            )}

            <button
              type="button"
              onClick={handleCopyImage}
              disabled={!previewUrl}
              className={`inline-flex h-8 items-center gap-1.5 rounded-md border px-2.5 text-xs font-semibold transition-colors whitespace-nowrap disabled:opacity-50 ${
                copiedImg
                  ? 'border-emerald-300 bg-emerald-50 text-emerald-700'
                  : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50 hover:text-slate-900'
              }`}
            >
              {copiedImg ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
              <span>{copiedImg ? 'Tersalin!' : 'Salin Gambar'}</span>
            </button>

            <button
              type="button"
              onClick={handleDownloadPng}
              disabled={!previewUrl}
              className="inline-flex h-8 items-center gap-1.5 rounded-md border border-slate-300 bg-white px-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 hover:text-slate-900 whitespace-nowrap disabled:opacity-50"
            >
              <Download className="h-3.5 w-3.5" />
              <span>PNG</span>
            </button>
          </div>
        }
        primaryAction={{
          label: 'Download PDF',
          icon: <FileDown className="h-3.5 w-3.5" />,
          tone: 'secondary',
          onClick: handleDownloadPdf,
        }}
      />

      {/* Editable release metadata strip (synced with top BRS bar) */}
      <div className="bg-slate-50 border-b border-slate-200 px-4 py-2 flex flex-wrap items-center gap-4">
        <div className="flex items-center gap-1.5">
          <label htmlFor="info-nomor-input" className="text-[11px] font-semibold text-slate-600">
            No. BRS
          </label>
          <input
            id="info-nomor-input"
            type="text"
            value={nomorBrs}
            onChange={(e) => setNomorBrs(e.target.value)}
            placeholder={`Contoh: 73 atau ${getDefaultNomorBrs(tahun, bulan)}`}
            className="h-7 w-48 rounded border border-slate-300 bg-white px-2 text-xs text-slate-800 focus:border-purple-600 focus:outline-none"
          />
        </div>
        <div className="flex items-center gap-1.5">
          <label htmlFor="info-tanggal-input" className="text-[11px] font-semibold text-slate-600">
            Tgl. Rilis
          </label>
          <input
            id="info-tanggal-input"
            type="text"
            value={tanggalRilis}
            onChange={(e) => setTanggalRilis(e.target.value)}
            placeholder={doc.tanggalRilis}
            className="h-7 w-36 rounded border border-slate-300 bg-white px-2 text-xs text-slate-800 focus:border-purple-600 focus:outline-none"
          />
        </div>
        <div className="flex items-center gap-1.5">
          <label htmlFor="info-website-input" className="text-[11px] font-semibold text-slate-600">
            Website
          </label>
          <input
            id="info-website-input"
            type="text"
            value={websiteUrl}
            onChange={(e) => setWebsiteUrl(e.target.value)}
            placeholder="https://kalbar.bps.go.id"
            className="h-7 w-48 rounded border border-slate-300 bg-white px-2 text-xs text-slate-800 focus:border-purple-600 focus:outline-none"
          />
        </div>
        {customQrDataUrl && (
          <div className="flex items-center gap-1.5 text-[11px] font-semibold text-emerald-700">
            <img
              src={customQrDataUrl}
              alt="QR Kustom"
              className="h-6 w-6 rounded border border-emerald-200 bg-white object-contain"
            />
            <span>QR kustom aktif</span>
          </div>
        )}
      </div>

      {!doc.hasData || !previewUrl ? (
        <div className="px-6 py-12 text-center text-sm text-slate-500">
          Belum ada data IHK/inflasi umum untuk <strong>{doc.regionDisplayName}</strong> pada{' '}
          <strong>{doc.periodLabel}</strong>. Silakan unggah LK BRS terlebih dahulu di Pusat Upload.
        </div>
      ) : (
        <div className="bg-slate-100/80 p-4 sm:p-6 flex justify-center">
          <img
            src={previewUrl}
            alt={`Infografis BRS ${doc.regionDisplayName} ${doc.periodLabel}`}
            className={`rounded-md shadow-md border border-slate-200 bg-white h-auto ${
              format === 'landscape' ? 'w-full max-w-[980px]' : 'w-full max-w-[680px]'
            }`}
          />
        </div>
      )}
    </section>
  );
};
