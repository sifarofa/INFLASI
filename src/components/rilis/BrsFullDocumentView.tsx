import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { FileDown, Mail, Phone, Printer, RotateCcw, Settings2, Upload, X } from 'lucide-react';
import type { RilisInflasiRecord } from '../../types/rilisInflasi';
import {
  buildWordDocHtml,
  type BrsNaskahDocument,
  formatIdAndilTable,
  formatIdDecimal,
  generateBrsNaskah,
} from '../../utils/brsNaskahGenerator';
import { getBrsGambar1YoyMonthlyComparison } from '../../utils/rilisInflasiAnalytics';
import { renderBrsGambar1Png } from '../../utils/brsNaskahChartImages';
import {
  type BrsInfografisAssets,
  loadBrsInfografisAssets,
} from '../../utils/brsInfografisAssets';
import { renderBrsInfografisCanvas } from '../../utils/brsInfografisCanvas';
import { splitItalicSegments } from '../../utils/brsItalicize';
import { CompactToolbar } from '../ui/CompactToolbar';

interface BrsFullDocumentViewProps {
  records: RilisInflasiRecord[];
  tahun: number;
  bulan: number;
  activeRegion: string;
  activeRegionLabel: string;
  nomorBrs: string;
  tanggalRilis: string;
  judulBrs?: string;
  customQrDataUrl: string | null;
}

interface BackCoverContact {
  namaKepala: string;
  jabatanBaris1: string;
  jabatanBaris2: string;
  telepon: string;
  fax: string;
  email: string;
  alamat: string;
  website: string;
  fotoDataUrl: string | null;
}

const DEFAULT_CONTACT: BackCoverContact = {
  namaKepala: 'Muh Saichudin, S.Si., M.Si',
  jabatanBaris1: 'Kepala Badan Pusat Statistik',
  jabatanBaris2: 'Provinsi Kalimantan Barat',
  telepon: '(0561) 735345',
  fax: '(0561) 732184',
  email: 'bps6100@bps.go.id',
  alamat: 'Jl. Sutan Syahrir No 24/42, Pontianak',
  website: 'https://www.kalbar.bps.go.id',
  fotoDataUrl: null,
};

const EMPTY_ASSETS: BrsInfografisAssets = {
  kalbarMap: null,
  bpsLogoMark: null,
  moneyIllus: null,
  rpTruck: null,
  skyline: null,
  qrCode: null,
};

// A4 geometry in px at 96dpi (210mm x 297mm)
const A4_WIDTH_PX = 793.7;
const A4_HEIGHT_PX = 1122.5;

const ItalicText: React.FC<{ text: string }> = ({ text }) => {
  const segments = splitItalicSegments(text);
  return (
    <>
      {segments.map((seg, i) =>
        seg.italic ? (
          <em key={i} className="italic">
            {seg.text}
          </em>
        ) : (
          <React.Fragment key={i}>{seg.text}</React.Fragment>
        )
      )}
    </>
  );
};

// Official alternating footer matching pages 2-11 of the BPS PDF (Lato-Regular 8pt caption aligned to 20mm + 24pt page number)
const BrsPageFooter: React.FC<{ pageNum: number; doc: BrsNaskahDocument }> = ({ pageNum, doc }) => {
  const isEven = pageNum % 2 === 0;
  return (
    <div
      className={`absolute bottom-[9.5mm] left-[8mm] right-[8mm] z-20 flex items-end text-[#f48238] font-['Lato','Plus_Jakarta_Sans','Calibri',sans-serif] ${
        isEven ? 'justify-start' : 'justify-end'
      }`}
    >
      {isEven ? (
        <>
          <span className="text-[24pt] font-normal leading-none tabular-nums w-[12mm] shrink-0">
            {pageNum}
          </span>
          <div className="text-[8pt] font-normal leading-[1.28] tracking-[0.005em] max-w-[168mm] break-words">
            <div>{doc.judul}</div>
            <div>
              {doc.nomorBrs}, {doc.tanggalRilis}
            </div>
          </div>
        </>
      ) : (
        <>
          <div className="text-[8pt] font-normal leading-[1.28] tracking-[0.005em] text-right max-w-[168mm] break-words">
            <div>{doc.judul}</div>
            <div>
              {doc.nomorBrs}, {doc.tanggalRilis}
            </div>
          </div>
          <span className="text-[24pt] font-normal leading-none tabular-nums text-right w-[12mm] shrink-0">
            {pageNum}
          </span>
        </>
      )}
    </div>
  );
};

// Official BPS logo mark + blue italic office title (Arial-BoldItalicMT in PDF)
const BpsBrandMark: React.FC<{ officeLine2: string; compact?: boolean }> = ({
  officeLine2,
  compact = false,
}) => (
  <div className="flex items-center gap-2.5">
    <img
      src="/assets/infografis/bps_logo_mark.png"
      alt="Logo BPS"
      className={`${compact ? 'w-[40px]' : 'w-[44px]'} h-auto object-contain shrink-0`}
    />
    <div
      className={`font-['Arial','Helvetica',sans-serif] italic font-bold uppercase tracking-[-0.01em] text-[#0093dd] leading-[1.15] ${
        compact ? 'text-[8.8pt]' : 'text-[9.5pt]'
      }`}
    >
      <div>BADAN PUSAT STATISTIK</div>
      <div>{officeLine2}</div>
    </div>
  </div>
);

// Official Table 1 (IHK & Inflasi Menurut Kelompok Pengeluaran)
const OfficialTabel1: React.FC<{ doc: BrsNaskahDocument }> = ({ doc }) => {
  const allRows = [...(doc.tabel1.umum ? [doc.tabel1.umum] : []), ...doc.tabel1.rows];
  return (
    <div>
      <div className="flex items-start gap-4 text-[12pt] font-bold text-[#f48238] leading-[1.22] mb-2">
        <span className="whitespace-nowrap shrink-0">Tabel 1</span>
        <div>
          <ItalicText
            text={`IHK dan Tingkat Inflasi Month to Month (m-to-m), Year to Date (y-to-d), dan Year on Year (y-on-y) ${doc.regionDisplayName} Menurut Kelompok Pengeluaran (2022=100), ${doc.periodLabel}`}
          />
        </div>
      </div>

      <table className="w-full border-collapse text-[8.5pt] leading-[1.22]">
        <thead>
          <tr className="bg-[#f48238] text-white text-[8pt] font-bold leading-[1.2]">
            <th className="px-2 py-2 text-center font-bold align-middle w-[28%]">
              Kelompok Pengeluaran
            </th>
            <th className="px-1 py-2 text-center font-bold align-middle w-[10.8%]">
              <div>IHK</div>
              <div>{doc.prevYearPeriodLabel}</div>
            </th>
            <th className="px-1 py-2 text-center font-bold align-middle w-[10.8%]">
              <div>IHK</div>
              <div>{doc.periodLabel}</div>
            </th>
            <th className="px-1 py-2 text-center font-bold align-middle w-[10.1%]">
              <div>Tingkat</div>
              <div>Inflasi</div>
              <div className="italic">m-to-m</div>
              <div>
                {doc.periodLabel}
                <sup className="text-[4.7pt] font-bold">1)</sup>
              </div>
              <div>(%)</div>
            </th>
            <th className="px-1 py-2 text-center font-bold align-middle w-[10.1%]">
              <div>Tingkat</div>
              <div>Inflasi</div>
              <div className="italic">y-to-d</div>
              <div>
                {doc.periodLabel}
                <sup className="text-[4.7pt] font-bold">2)</sup>
              </div>
              <div>(%)</div>
            </th>
            <th className="px-1 py-2 text-center font-bold align-middle w-[10.1%]">
              <div>Tingkat</div>
              <div>Inflasi</div>
              <div className="italic">y-on-y</div>
              <div>
                {doc.periodLabel}
                <sup className="text-[4.7pt] font-bold">3)</sup>
              </div>
              <div>(%)</div>
            </th>
            <th className="px-1 py-2 text-center font-bold align-middle w-[10.05%]">
              <div>Andil</div>
              <div>Inflasi</div>
              <div className="italic">m-to-m</div>
              <div>{doc.periodLabel}</div>
              <div>(%)</div>
            </th>
            <th className="px-1 py-2 text-center font-bold align-middle w-[10.05%]">
              <div>Andil</div>
              <div>Inflasi</div>
              <div className="italic">y-on-y</div>
              <div>{doc.periodLabel}</div>
              <div>(%)</div>
            </th>
          </tr>
          <tr className="bg-[#f7c96b] text-[#1f2937] text-[8pt] font-bold">
            <th className="py-[2.5px] text-center">(1)</th>
            <th className="py-[2.5px] text-center">(2)</th>
            <th className="py-[2.5px] text-center">(3)</th>
            <th className="py-[2.5px] text-center">(4)</th>
            <th className="py-[2.5px] text-center">(5)</th>
            <th className="py-[2.5px] text-center">(6)</th>
            <th className="py-[2.5px] text-center">(7)</th>
            <th className="py-[2.5px] text-center">(8)</th>
          </tr>
        </thead>
        <tbody>
          {allRows.map((r, idx) => {
            const isUmum = r.kelompokKode === '0';
            // Umum (Headline) is white & bold; subsequent rows alternate warm cream #fef0cf / #fffaf0
            const bg = isUmum
              ? 'bg-white font-bold'
              : idx % 2 === 1
                ? 'bg-[#fef0cf]'
                : 'bg-[#fffaf0]';
            return (
              <tr key={`${r.kelompokKode}-${idx}`} className={`${bg} text-[#111827] text-[8.5pt]`}>
                <td className="px-2 py-[5.4px] align-middle">
                  <ItalicText text={r.kelompokNama} />
                </td>
                <td className="px-1 py-[5.4px] text-center tabular-nums align-middle whitespace-nowrap">
                  {formatIdDecimal(r.ihkPrevYear, 2)}
                </td>
                <td className="px-1 py-[5.4px] text-center tabular-nums align-middle whitespace-nowrap">
                  {formatIdDecimal(r.ihkCurr, 2)}
                </td>
                <td className="px-1 py-[5.4px] text-center tabular-nums align-middle whitespace-nowrap">
                  {formatIdDecimal(r.infMom, 2)}
                </td>
                <td className="px-1 py-[5.4px] text-center tabular-nums align-middle whitespace-nowrap">
                  {formatIdDecimal(r.infYtd, 2)}
                </td>
                <td className="px-1 py-[5.4px] text-center tabular-nums align-middle whitespace-nowrap">
                  {formatIdDecimal(r.infYoy, 2)}
                </td>
                <td className="px-1 py-[5.4px] text-center tabular-nums align-middle whitespace-nowrap">
                  {formatIdAndilTable(r.andilMom)}
                </td>
                <td className="px-1 py-[5.4px] text-center tabular-nums align-middle whitespace-nowrap">
                  {formatIdAndilTable(r.andilYoy)}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>

      <div className="mt-2.5 text-[8pt] leading-[1.28] text-[#111827]">
        <div>Keterangan:</div>
        <div className="font-bold">
          <sup className="text-[4.7pt]">1)</sup> Persentase perubahan IHK {doc.periodLabel} terhadap IHK {doc.prevMonthPeriodLabel}
        </div>
        <div className="font-bold">
          <sup className="text-[4.7pt]">2)</sup> Persentase perubahan IHK {doc.periodLabel} terhadap IHK Desember {doc.prevYear}
        </div>
        <div className="font-bold">
          <sup className="text-[4.7pt]">3)</sup> Persentase perubahan IHK {doc.periodLabel} terhadap IHK {doc.prevYearPeriodLabel}
        </div>
        <div className="font-bold">~0 = Data sangat kecil mendekati nol</div>
      </div>
    </div>
  );
};

// Official Table 2 (Perbandingan Inflasi Antar Tahun)
const OfficialTabel2: React.FC<{ doc: BrsNaskahDocument }> = ({ doc }) => (
  <div>
    <div className="flex items-start gap-4 text-[12pt] font-bold text-[#f48238] leading-[1.22] mb-2">
      <span className="whitespace-nowrap shrink-0">Tabel 2</span>
      <div>
        <ItalicText
          text={`Tingkat Inflasi Month to Month (m-to-m), Year to Date (y-to-d), dan Year on Year (y-on-y) ${doc.regionDisplayName}, ${doc.bagian2.years[0]}–${doc.bagian2.years[2]} (Persen)`}
        />
      </div>
    </div>

    <table className="w-full border-collapse leading-[1.22]">
      <thead>
        <tr className="bg-[#f48238] text-white text-[8pt] font-bold">
          <th className="px-3 py-1.5 text-center font-bold w-[38%]">Tingkat Inflasi</th>
          {doc.bagian2.years.map((y) => (
            <th key={y} className="px-2 py-1.5 text-center font-bold w-[20.6%]">
              {y}
            </th>
          ))}
        </tr>
        <tr className="bg-[#f7c96b] text-[#1f2937] text-[8pt] font-bold">
          <th className="py-[2.5px] text-center">(1)</th>
          <th className="py-[2.5px] text-center">(2)</th>
          <th className="py-[2.5px] text-center">(3)</th>
          <th className="py-[2.5px] text-center">(4)</th>
        </tr>
      </thead>
      <tbody>
        {doc.bagian2.rows.map((r, idx) => (
          <tr
            key={r.label}
            className={`${idx % 2 === 0 ? 'bg-[#fffaf0]' : 'bg-[#fef0cf]'} text-[#111827]`}
          >
            <td className="px-3 py-[5px] text-[9pt]">
              <ItalicText text={r.label} />
            </td>
            {r.values.map((v, vi) => (
              <td key={vi} className="px-3 py-[5px] text-[8.5pt] text-center tabular-nums whitespace-nowrap">
                {formatIdDecimal(v, 2)}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  </div>
);

// Official Table 3 (Antarwilayah Cakupan IHK)
const OfficialTabel3: React.FC<{ doc: BrsNaskahDocument }> = ({ doc }) => {
  if (!doc.bagian3) return null;
  return (
    <div>
      <div className="flex items-start gap-4 text-[12pt] font-bold text-[#f48238] leading-[1.22] mb-2">
        <span className="whitespace-nowrap shrink-0">Tabel 3</span>
        <div>
          <ItalicText
            text={`Perbandingan IHK dan Tingkat Inflasi Kabupaten/Kota di Provinsi Kalimantan Barat (2022=100), ${doc.periodLabel}`}
          />
        </div>
      </div>

      <table className="w-full border-collapse text-[8.5pt] leading-[1.24]">
        <thead>
          <tr className="bg-[#f48238] text-white text-[8.5pt] font-bold">
            <th
              rowSpan={2}
              className="px-3 py-2 text-center font-bold align-middle w-[28%]"
            >
              KABUPATEN/KOTA
            </th>
            <th
              colSpan={4}
              className="px-2 py-1.5 text-center font-bold border-b border-white/40"
            >
              {doc.periodLabel}
            </th>
          </tr>
          <tr className="bg-[#f48238] text-white text-[8.5pt] font-bold">
            <th className="px-2 py-1.5 text-center font-bold w-[17%]">IHK</th>
            <th className="px-2 py-1.5 text-center font-bold w-[18.3%]">
              Inflasi <em className="italic">m-to-m</em> (%)
            </th>
            <th className="px-2 py-1.5 text-center font-bold w-[18.3%]">
              Inflasi <em className="italic">y-on-y</em> (%)
            </th>
            <th className="px-2 py-1.5 text-center font-bold w-[18.3%]">
              Inflasi <em className="italic">y-to-d</em> (%)
            </th>
          </tr>
          <tr className="bg-[#f7c96b] text-[#1f2937] text-[8.5pt] font-bold">
            <th className="py-[2.5px] text-center">(1)</th>
            <th className="py-[2.5px] text-center">(2)</th>
            <th className="py-[2.5px] text-center">(3)</th>
            <th className="py-[2.5px] text-center">(4)</th>
            <th className="py-[2.5px] text-center">(5)</th>
          </tr>
        </thead>
        <tbody>
          {doc.bagian3.rows.map((r, idx) => (
            <tr
              key={r.kodeKota}
              className={`${idx % 2 === 0 ? 'bg-[#fffaf0]' : 'bg-[#fef0cf]'} text-[#111827] text-[8.5pt]`}
            >
              <td className="px-3 py-[5.5px]">
                {r.no}. {r.namaTabel} <sup className="text-[4.7pt]">{r.footnote}</sup>
              </td>
              <td className="px-2 py-[5.5px] text-center tabular-nums">
                {formatIdDecimal(r.ihk, 2)}
              </td>
              <td className="px-2 py-[5.5px] text-center tabular-nums">
                {formatIdDecimal(r.infMom, 2)}
              </td>
              <td className="px-2 py-[5.5px] text-center tabular-nums">
                {formatIdDecimal(r.infYoy, 2)}
              </td>
              <td className="px-2 py-[5.5px] text-center tabular-nums">
                {formatIdDecimal(r.infYtd, 2)}
              </td>
            </tr>
          ))}
          {doc.bagian3.provRow && (
            <tr className="bg-[#fce09b] text-[#111827] text-[8.5pt] font-bold">
              <td className="px-3 py-[5.5px] text-center">{doc.bagian3.provRow.namaTabel}</td>
              <td className="px-2 py-[5.5px] text-center tabular-nums">
                {formatIdDecimal(doc.bagian3.provRow.ihk, 2)}
              </td>
              <td className="px-2 py-[5.5px] text-center tabular-nums">
                {formatIdDecimal(doc.bagian3.provRow.infMom, 2)}
              </td>
              <td className="px-2 py-[5.5px] text-center tabular-nums">
                {formatIdDecimal(doc.bagian3.provRow.infYoy, 2)}
              </td>
              <td className="px-2 py-[5.5px] text-center tabular-nums">
                {formatIdDecimal(doc.bagian3.provRow.infYtd, 2)}
              </td>
            </tr>
          )}
        </tbody>
      </table>

      <div className="mt-2.5 text-[8pt] leading-[1.3] text-[#111827]">
        <div>Keterangan:</div>
        {doc.bagian3.footnotes.map((fn, i) => (
          <div key={i}>{fn}</div>
        ))}
      </div>
    </div>
  );
};

// Real DOM-measured flowing pagination matching exact BPS PDF geometry
// A4: 210x297mm | margins: left/right 20mm (56.7pt), top 19.2mm, bottom floor 24.5mm
// Usable body height: 253.3mm | Body font: Lato-Regular 12pt / leading 1.22 (14.64pt) | para gap: 6.2pt
type FlowItem =
  | {
      kind: 'para';
      text: string;
      continueAfter?: boolean;
      continuedFromPrev?: boolean;
    }
  | {
      kind: 'subhead';
      nomor: string;
      judul: string;
    }
  | {
      kind: 'bagian2';
    };

function buildFlowQueue(doc: BrsNaskahDocument): FlowItem[] {
  const queue: FlowItem[] = [];
  for (const p of doc.bagian1AfterTabel) {
    queue.push({ kind: 'para', text: p });
  }
  for (const sub of doc.subBagianKelompok) {
    queue.push({ kind: 'subhead', nomor: sub.nomor, judul: sub.judul });
    for (const p of sub.paragraphs) {
      queue.push({ kind: 'para', text: p });
    }
  }
  queue.push({ kind: 'bagian2' });
  return queue;
}

function collectWordBreakPoints(text: string): number[] {
  const pts: number[] = [];
  for (let i = 1; i < text.length; i++) {
    const prev = text[i - 1];
    const ch = text[i];
    if (ch === ' ' && prev !== ' ') {
      pts.push(i);
    } else if (prev === '/' && /[A-Za-zÀ-ÿ]/.test(ch) && i >= 2 && /[A-Za-zÀ-ÿ]/.test(text[i - 2])) {
      pts.push(i);
    }
  }
  return pts;
}

function renderItalicIntoNode(el: HTMLElement, text: string): void {
  el.textContent = '';
  const segs = splitItalicSegments(text);
  for (const seg of segs) {
    if (seg.italic) {
      const em = document.createElement('em');
      em.className = 'italic';
      em.textContent = seg.text;
      el.appendChild(em);
    } else {
      el.appendChild(document.createTextNode(seg.text));
    }
  }
}

function computeInitialFallbackFlow(doc: BrsNaskahDocument): {
  page3Items: FlowItem[];
  overflowPages: FlowItem[][];
} {
  const queue = buildFlowQueue(doc);
  const page3Items: FlowItem[] = [];
  const rest: FlowItem[] = [];
  if (queue.length > 0 && queue[0].kind === 'para') {
    page3Items.push(queue[0]);
    rest.push(...queue.slice(1));
  } else {
    rest.push(...queue);
  }
  const pages: FlowItem[][] = [];
  let cur: FlowItem[] = [];
  let estLines = 0;
  for (const item of rest) {
    const itemLines =
      item.kind === 'para'
        ? Math.max(1, Math.ceil(item.text.length / 80)) + 0.45
        : item.kind === 'subhead'
          ? 1.8
          : 15;
    if (cur.length > 0 && estLines + itemLines > 46) {
      pages.push(cur);
      cur = [item];
      estLines = itemLines;
    } else {
      cur.push(item);
      estLines += itemLines;
    }
  }
  if (cur.length > 0) pages.push(cur);
  return { page3Items, overflowPages: pages };
}

function measureAndFlowPages(
  doc: BrsNaskahDocument,
  probeTextEl: HTMLElement,
  probeSubheadEl: HTMLElement,
  usableHeightPx: number,
  page3HeaderPx: number,
  bagian2Px: number,
  gapPx: number,
  lineHeightPx: number,
  subheadGapPx: number
): {
  page3Items: FlowItem[];
  overflowPages: FlowItem[][];
} {
  const queue = buildFlowQueue(doc);
  const page3Items: FlowItem[] = [];
  const overflowPages: FlowItem[][] = [];

  let activePage: FlowItem[] = page3Items;
  let usedPx = page3HeaderPx;
  let isPage3 = true;

  const startNewPage = () => {
    const next: FlowItem[] = [];
    overflowPages.push(next);
    activePage = next;
    usedPx = 0;
    isPage3 = false;
  };

  const measurePara = (text: string): number => {
    renderItalicIntoNode(probeTextEl, text);
    return probeTextEl.getBoundingClientRect().height;
  };

  const measureSubhead = (nomor: string, judul: string): number => {
    renderItalicIntoNode(probeSubheadEl, `${nomor}. ${judul}`);
    return probeSubheadEl.getBoundingClientRect().height;
  };

  const splitParaToFit = (
    text: string,
    maxHeightPx: number
  ): { head: string; tail: string } | null => {
    const bps = collectWordBreakPoints(text);
    if (bps.length === 0) return null;
    let lo = 0;
    let hi = bps.length - 1;
    let best = -1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      const candidate = text.slice(0, bps[mid]).trimEnd();
      const h = measurePara(candidate);
      if (h <= maxHeightPx + 1) {
        best = mid;
        lo = mid + 1;
      } else {
        hi = mid - 1;
      }
    }
    if (best < 0) return null;
    const splitIdx = bps[best];
    const head = text.slice(0, splitIdx).trimEnd();
    const tail = text.slice(splitIdx).trimStart();
    if (!head || !tail) return null;
    return { head, tail };
  };

  for (let qi = 0; qi < queue.length; qi++) {
    const item = queue[qi];

    if (item.kind === 'bagian2') {
      const topGap = activePage.length > 0 ? gapPx * 1.4 : 0;
      if (activePage.length > 0 && usedPx + topGap + bagian2Px > usableHeightPx + 1) {
        startNewPage();
      }
      const finalGap = activePage.length > 0 ? gapPx * 1.4 : 0;
      activePage.push({ kind: 'bagian2' });
      usedPx += finalGap + bagian2Px;
      continue;
    }

    if (item.kind === 'subhead') {
      const h = measureSubhead(item.nomor, item.judul);
      const topGap = activePage.length > 0 ? gapPx * 1.35 : 0;
      const minKeepWithPara = lineHeightPx * 2 + subheadGapPx;
      if (activePage.length > 0 && usedPx + topGap + h + minKeepWithPara > usableHeightPx + 1) {
        startNewPage();
      }
      const finalGap = activePage.length > 0 ? gapPx * 1.35 : 0;
      activePage.push(item);
      usedPx += finalGap + h + subheadGapPx;
      continue;
    }

    // Paragraph item: flow seamlessly across pages, splitting mid-paragraph at exact word boundary
    let remaining = item.text;
    let continuedFromPrev = false;
    let safety = 0;

    while (remaining.length > 0 && safety < 25) {
      safety += 1;
      const prev = activePage[activePage.length - 1];
      const topGap =
        activePage.length === 0
          ? isPage3
            ? gapPx * 1.6
            : 0
          : prev?.kind === 'subhead'
            ? 0
            : gapPx;
      const availablePx = usableHeightPx - usedPx - topGap;
      const fullH = measurePara(remaining);

      if (fullH <= availablePx + 1) {
        activePage.push({
          kind: 'para',
          text: remaining,
          continuedFromPrev,
        });
        usedPx += topGap + fullH;
        break;
      }

      // Need at least 1 full line on current page to justify splitting
      if (availablePx >= lineHeightPx - 1) {
        const split = splitParaToFit(remaining, availablePx);
        if (split) {
          const headH = measurePara(split.head);
          activePage.push({
            kind: 'para',
            text: split.head,
            continueAfter: true,
            continuedFromPrev,
          });
          usedPx += topGap + headH;
          remaining = split.tail;
          continuedFromPrev = true;
          startNewPage();
          continue;
        }
      }

      // Nothing fits on current page — move whole paragraph to next page
      if (activePage.length > 0 || isPage3) {
        startNewPage();
      } else {
        // Failsafe if a single giant paragraph somehow exceeds an entire blank A4 page
        activePage.push({
          kind: 'para',
          text: remaining,
          continuedFromPrev,
        });
        usedPx += fullH;
        break;
      }
    }
  }

  return { page3Items, overflowPages };
}

export const BrsFullDocumentView: React.FC<BrsFullDocumentViewProps> = ({
  records,
  tahun,
  bulan,
  activeRegion,
  activeRegionLabel,
  nomorBrs,
  tanggalRilis,
  judulBrs,
  customQrDataUrl,
}) => {
  const contactStorageKey = `brs-backcover-contact-${activeRegion}`;
  const [contact, setContact] = useState<BackCoverContact>(() => ({
    ...DEFAULT_CONTACT,
    jabatanBaris2: activeRegion === '6100' ? 'Provinsi Kalimantan Barat' : activeRegionLabel,
  }));
  const [showContactEditor, setShowContactEditor] = useState(false);
  const [includeBlankPage10, setIncludeBlankPage10] = useState(true);
  const [zoomMode, setZoomMode] = useState<'fit' | '75' | '100'>('fit');
  const [containerWidth, setContainerWidth] = useState<number>(860);
  const previewContainerRef = useRef<HTMLDivElement | null>(null);
  const fotoInputRef = useRef<HTMLInputElement | null>(null);
  const loadedContactKeyRef = useRef<string>('');

  const [assets, setAssets] = useState<BrsInfografisAssets>(EMPTY_ASSETS);
  const [customQrImg, setCustomQrImg] = useState<HTMLImageElement | null>(null);
  const [infografisDataUrl, setInfografisDataUrl] = useState<string | null>(null);

  // Persist editable Back Cover contact details per region
  useEffect(() => {
    const defaultForRegion: BackCoverContact = {
      ...DEFAULT_CONTACT,
      jabatanBaris2: activeRegion === '6100' ? 'Provinsi Kalimantan Barat' : activeRegionLabel,
    };
    try {
      const saved = window.localStorage.getItem(contactStorageKey);
      if (saved) {
        const parsed = JSON.parse(saved) as Partial<BackCoverContact>;
        setContact({ ...defaultForRegion, ...parsed });
        loadedContactKeyRef.current = contactStorageKey;
        return;
      }
    } catch {
      // Ignore storage errors
    }
    setContact(defaultForRegion);
    loadedContactKeyRef.current = contactStorageKey;
  }, [contactStorageKey, activeRegion, activeRegionLabel]);

  useEffect(() => {
    if (loadedContactKeyRef.current !== contactStorageKey) return;
    try {
      const payload: BackCoverContact = {
        ...contact,
        fotoDataUrl:
          contact.fotoDataUrl && contact.fotoDataUrl.length < 1_500_000
            ? contact.fotoDataUrl
            : null,
      };
      window.localStorage.setItem(contactStorageKey, JSON.stringify(payload));
    } catch {
      // Ignore storage quota errors
    }
  }, [contactStorageKey, contact]);

  // Measure preview container width for responsive Fit-to-Screen scaling
  useEffect(() => {
    const el = previewContainerRef.current;
    if (!el) return;
    const updateWidth = () => setContainerWidth(el.clientWidth || 860);
    updateWidth();
    const ro = new ResizeObserver(updateWidth);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Load shared infographic artwork assets
  useEffect(() => {
    let active = true;
    loadBrsInfografisAssets().then((loaded) => {
      if (active) setAssets(loaded);
    });
    return () => {
      active = false;
    };
  }, []);

  // Decode custom QR code image for canvas rendering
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
        judul: judulBrs,
      }),
    [records, tahun, bulan, activeRegion, activeRegionLabel, nomorBrs, tanggalRilis, judulBrs]
  );

  const yoySeries = useMemo(
    () => getBrsGambar1YoyMonthlyComparison(records, tahun, bulan, activeRegion),
    [records, tahun, bulan, activeRegion]
  );

  const [gambar1DataUrl, setGambar1DataUrl] = useState<string | undefined>(undefined);

  useEffect(() => {
    if (!doc.hasData) {
      setGambar1DataUrl(undefined);
      return;
    }
    const draw = () => {
      setGambar1DataUrl(renderBrsGambar1Png(doc, yoySeries));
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
  }, [doc, yoySeries]);

  // Render live Gambar 2 Infografis (exact A4 PDF template)
  useEffect(() => {
    if (!doc.hasData) {
      setInfografisDataUrl(null);
      return;
    }
    const draw = () => {
      const canvas = renderBrsInfografisCanvas(doc, records, effectiveAssets, {
        format: 'pdf',
        metric: 'YOY',
        showQr: true,
        websiteUrl: contact.website || 'https://kalbar.bps.go.id',
      });
      setInfografisDataUrl(canvas ? canvas.toDataURL('image/png') : null);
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
  }, [doc, records, effectiveAssets, contact.website]);

  // Attach/clean print class even if user presses Ctrl+P directly
  useEffect(() => {
    const onBeforePrint = () => document.body.classList.add('printing-full-brs');
    const onAfterPrint = () => document.body.classList.remove('printing-full-brs');
    window.addEventListener('beforeprint', onBeforePrint);
    window.addEventListener('afterprint', onAfterPrint);
    return () => {
      window.removeEventListener('beforeprint', onBeforePrint);
      window.removeEventListener('afterprint', onAfterPrint);
      document.body.classList.remove('printing-full-brs');
    };
  }, []);

  // Offscreen DOM probe refs for pixel-exact Lato 12pt A4 pagination
  const probeUsableRef = useRef<HTMLDivElement | null>(null);
  const probePage3HeaderRef = useRef<HTMLDivElement | null>(null);
  const probeBagian2Ref = useRef<HTMLDivElement | null>(null);
  const probeTextRef = useRef<HTMLParagraphElement | null>(null);
  const probeSubheadRef = useRef<HTMLHeadingElement | null>(null);
  const probeGapRef = useRef<HTMLDivElement | null>(null);
  const probeLineRef = useRef<HTMLParagraphElement | null>(null);
  const [fontsVersion, setFontsVersion] = useState(0);

  useEffect(() => {
    let active = true;
    if (document.fonts?.ready) {
      document.fonts.ready.then(() => {
        if (active) setFontsVersion((v) => v + 1);
      });
    }
    return () => {
      active = false;
    };
  }, []);

  const [measuredFlow, setMeasuredFlow] = useState<{
    page3Items: FlowItem[];
    overflowPages: FlowItem[][];
  }>(() => computeInitialFallbackFlow(doc));

  useLayoutEffect(() => {
    if (!doc.hasData) return;
    const usableEl = probeUsableRef.current;
    const p3El = probePage3HeaderRef.current;
    const b2El = probeBagian2Ref.current;
    const txtEl = probeTextRef.current;
    const shEl = probeSubheadRef.current;
    const gapEl = probeGapRef.current;
    const lineEl = probeLineRef.current;
    if (!usableEl || !p3El || !b2El || !txtEl || !shEl || !gapEl || !lineEl) return;

    const usableHeightPx = usableEl.getBoundingClientRect().height;
    const page3HeaderPx = p3El.getBoundingClientRect().height;
    const bagian2Px = b2El.getBoundingClientRect().height;
    const gapPx = gapEl.getBoundingClientRect().height;
    const lineHeightPx = lineEl.getBoundingClientRect().height;
    const subheadGapPx = gapPx * 0.72;

    if (usableHeightPx < 200 || lineHeightPx < 8) return;

    const next = measureAndFlowPages(
      doc,
      txtEl,
      shEl,
      usableHeightPx,
      page3HeaderPx,
      bagian2Px,
      gapPx,
      lineHeightPx,
      subheadGapPx
    );
    setMeasuredFlow(next);
  }, [doc, fontsVersion]);

  const { page3Items, overflowPages } = measuredFlow;

  const officeLine2 = doc.regionDisplayName.toUpperCase();
  const qrSrc = customQrDataUrl ?? '/assets/infografis/qr_bps_kalbar.png';
  const fotoSrc = contact.fotoDataUrl ?? '/assets/fullbrs/kepala_bps.png';

  const hasSection3Page = Boolean(gambar1DataUrl || doc.bagian3);
  const totalPages =
    2 + // Cover (1) + Ringkasan (2)
    1 + // Page 3 (Section 1 + Tabel 1 + continuation)
    overflowPages.length + // Pages 4–8 (exact DOM-measured Lato 12pt flow)
    (hasSection3Page ? 1 : 0) + // Page 9 (Gambar 1 + Section 3 + Tabel 3)
    (includeBlankPage10 ? 1 : 0) + // Page 10 (Blank official spacer page with footer 10)
    1 + // Page 11 (Infografis Gambar 2)
    1; // Page 12 (Back Cover)

  const scale = useMemo(() => {
    if (zoomMode === '100') return 1;
    if (zoomMode === '75') return 0.75;
    const avail = Math.max(300, containerWidth - 36);
    return Math.min(1, avail / A4_WIDTH_PX);
  }, [zoomMode, containerWidth]);

  const handlePrintPdf = () => {
    const prevTitle = document.title;
    const safeRegion = doc.regionDisplayName.replace(/[^A-Za-z0-9]+/g, '_');
    const safePeriod = doc.periodLabel.replace(/[^A-Za-z0-9]+/g, '_');
    document.title = `BRS_Full_${safeRegion}_${safePeriod}`;
    document.body.classList.add('printing-full-brs');
    const cleanup = () => {
      document.body.classList.remove('printing-full-brs');
      document.title = prevTitle;
      window.removeEventListener('afterprint', cleanup);
    };
    window.addEventListener('afterprint', cleanup);
    // Flush print class synchronously so browser print snapshot keeps user activation
    void document.body.offsetHeight;
    window.print();
  };

  const handleDownloadDoc = () => {
    const html = buildWordDocHtml(doc, true, {
      gambar1YoyPng: gambar1DataUrl,
      qrCodeDataUrl: customQrDataUrl ?? undefined,
    });
    const blob = new Blob(['\ufeff', html], { type: 'application/msword;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `BRS_Naskah_${activeRegion}_${tahun}_${String(bulan).padStart(2, '0')}.doc`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const handleFotoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !file.type.startsWith('image/')) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setContact((prev) => ({ ...prev, fotoDataUrl: reader.result as string }));
      }
    };
    reader.readAsDataURL(file);
  };

  if (!doc.hasData) {
    return (
      <section className="bg-white border border-slate-200 rounded-lg p-8 text-center">
        <p className="text-sm font-semibold text-slate-700">
          Data untuk {doc.regionDisplayName} periode {doc.periodLabel} belum tersedia.
        </p>
        <p className="mt-1 text-xs text-slate-500">
          Pilih periode atau wilayah yang memiliki data IHK untuk menyusun dokumen Full BRS.
        </p>
      </section>
    );
  }

  // Build ordered array of React A4 pages (rendered identically in preview and print portal)
  const renderPages = (keyPrefix: string, isPreview: boolean): React.ReactNode[] => {
    const pageClass = isPreview
      ? 'full-brs-page shadow-lg border border-slate-200/80'
      : 'full-brs-page';

    const pages: React.ReactNode[] = [];
    let currentPageNum = 1;

    // ─── PAGE 1: FRONT COVER ────────────────────────────────────────────────
    pages.push(
      <div key={`${keyPrefix}-cover`} className={pageClass}>
        {/* Right-side official coin-rings artwork */}
        <img
          src="/assets/fullbrs/cover_art.png"
          alt=""
          className="absolute top-0 right-0 w-[66%] h-[63%] object-contain object-right-top pointer-events-none select-none"
        />

        {/* Delicate peach halftone dot grid behind left rings & QR (exact PDF cover touch) */}
        <svg
          className="absolute left-[7mm] top-[83mm] w-[62mm] h-[94mm] pointer-events-none select-none"
          viewBox="0 0 220 330"
          aria-hidden="true"
        >
          {Array.from({ length: 12 }).map((_, r) =>
            Array.from({ length: 8 }).map((__, c) => {
              const cx = 12 + c * 26;
              const cy = 14 + r * 26;
              const dist = Math.hypot(c - 3.2, r - 4.8);
              const radius = Math.max(1.8, 5.2 - dist * 0.45);
              return (
                <circle
                  key={`${r}-${c}`}
                  cx={cx}
                  cy={cy}
                  r={radius}
                  fill="#f8e1c8"
                  opacity={Math.max(0.18, 0.46 - dist * 0.04)}
                />
              );
            })
          )}
        </svg>

        {/* Subtle concentric rings on mid-left behind QR (exact PDF cover touch) */}
        <div
          className="absolute left-[14mm] top-[93mm] w-[42mm] h-[42mm] rounded-full border-[5px] border-[#fbf1e4] pointer-events-none"
          aria-hidden="true"
        />
        <div
          className="absolute left-[38mm] top-[112mm] w-[44mm] h-[44mm] rounded-full border-[6px] border-[#ececec] pointer-events-none"
          aria-hidden="true"
        />

        {/* Top-left BPS Brand Mark */}
        <div className="relative z-10 pt-[8.5mm] pl-[19.5mm]">
          <BpsBrandMark officeLine2={officeLine2} />
        </div>

        {/* Stacked Orange Title */}
        <div className="relative z-10 mt-[14mm] pl-[19.5mm]">
          <div className="text-[31pt] font-black text-[#f48238] leading-[0.94] tracking-[-0.02em] uppercase">
            <div>BERITA</div>
            <div>RESMI</div>
            <div>STATISTIK</div>
          </div>
          <div className="mt-3 text-[10pt] text-[#111827] font-normal">
            {doc.nomorBrs}, {doc.tanggalRilis}
          </div>
          <div className="mt-1.5 w-[63mm] h-[2.5px] bg-[#f7b733]" />
        </div>

        {/* Mid-left QR Code */}
        <div className="relative z-10 mt-[80mm] pl-[15mm]">
          <div className="inline-block bg-white p-1.5">
            <img
              src={qrSrc}
              alt="QR Code BRS"
              className="w-[34mm] h-[34mm] object-contain block"
            />
          </div>
        </div>

        {/* Bottom-left Title & Key Highlight (Lato-Black 28pt orange title + Lato-Bold 14pt highlight bullet matching PDF) */}
        <div className="absolute left-[38mm] right-[16mm] bottom-[23mm] z-10">
          <div className="text-[28pt] font-black text-[#f48238] leading-[1.16] tracking-[-0.015em]">
            <div>Perkembangan</div>
            <div>Indeks Harga Konsumen</div>
            <div>{doc.regionDisplayName}</div>
            <div>{doc.periodLabel}</div>
          </div>

          <div className="mt-3 flex items-start gap-2.5">
            <span className="inline-block w-[8.5px] h-[8.5px] bg-[#f48238] mt-[7px] shrink-0" />
            <p className="text-[14pt] font-bold text-[#111827] leading-[1.24] text-justify max-w-[146mm]">
              <ItalicText text={doc.coverHighlight} />
            </p>
          </div>

          <div className="mt-2.5 ml-[18px] w-[54mm] h-[3px] bg-[#f7b733]" />
        </div>
      </div>
    );
    currentPageNum += 1;

    // ─── PAGE 2: EXECUTIVE SUMMARY (RINGKASAN) ──────────────────────────────
    pages.push(
      <div key={`${keyPrefix}-p2`} className={pageClass}>
        <img
          src="/assets/fullbrs/page2_art.png"
          alt=""
          className="absolute top-0 left-0 w-[78%] h-auto object-contain object-left-top pointer-events-none select-none"
        />

        <div className="relative z-10 pt-[131mm] px-[20mm]">
          <div className="ml-[5mm] w-[55mm] h-[2px] bg-[#f7b733] mb-4" />
          <div className="space-y-[5.7pt]">
            {doc.ringkasanBullets.map((bullet, idx) => (
              <div key={idx} className="flex items-start gap-3">
                <span className="inline-block w-[8.5px] h-[8.5px] bg-[#f48238] mt-[5.5px] shrink-0" />
                <p className="text-[13pt] font-normal text-[#111827] leading-[1.23] text-justify">
                  <ItalicText text={bullet} />
                </p>
              </div>
            ))}
          </div>
        </div>

        <BrsPageFooter pageNum={currentPageNum} doc={doc} />
      </div>
    );
    currentPageNum += 1;

    // ─── PAGE 3: SECTION 1 + TABEL 1 + KETERANGAN + CONTINUATION ────────────
    pages.push(
      <div key={`${keyPrefix}-p3`} className={pageClass}>
        <div className="pt-[19.2mm] px-[20mm] max-h-[269.5mm] overflow-hidden">
          <h2 className="text-[14pt] font-bold text-[#f48238] mb-[10pt] tracking-[-0.01em] leading-[1.2]">
            1. Indeks Harga Konsumen/Inflasi Menurut Kelompok
          </h2>
          <p className="text-[12pt] font-normal text-[#111827] leading-[1.22] text-justify mb-[12pt]">
            <ItalicText text={doc.bagian1Intro} />
          </p>

          <OfficialTabel1 doc={doc} />

          {page3Items.length > 0 && (
            <div className="mt-[10pt]">
              {page3Items.map((item, idx) => {
                if (item.kind === 'para') {
                  return (
                    <p
                      key={idx}
                      className={`text-[12pt] font-normal text-[#111827] leading-[1.22] text-justify ${
                        idx > 0 ? 'mt-[6.2pt]' : ''
                      } ${item.continueAfter ? '[text-align-last:justify]' : ''}`}
                    >
                      <ItalicText text={item.text} />
                    </p>
                  );
                }
                if (item.kind === 'subhead') {
                  return (
                    <h3
                      key={idx}
                      className={`text-[12pt] font-bold text-[#f48238] leading-[1.22] mb-[4.5pt] ${
                        idx > 0 ? 'mt-[8.4pt]' : ''
                      }`}
                    >
                      {item.nomor}. <ItalicText text={item.judul} />
                    </h3>
                  );
                }
                return null;
              })}
            </div>
          )}
        </div>

        <BrsPageFooter pageNum={currentPageNum} doc={doc} />
      </div>
    );
    currentPageNum += 1;

    // ─── PAGES 4..8: EXACT DOM-MEASURED LATO 12PT FLOW ──────────────────────
    overflowPages.forEach((items, pageIdx) => {
      const pNum = currentPageNum;
      pages.push(
        <div key={`${keyPrefix}-body-${pageIdx}`} className={pageClass}>
          <div className="pt-[19.2mm] px-[20mm] max-h-[269.5mm] overflow-hidden">
            {items.map((item, idx) => {
              const prev = idx > 0 ? items[idx - 1] : null;
              if (item.kind === 'para') {
                const topCls = idx === 0 || prev?.kind === 'subhead' ? '' : 'mt-[6.2pt]';
                return (
                  <p
                    key={idx}
                    className={`text-[12pt] font-normal text-[#111827] leading-[1.22] text-justify ${topCls} ${
                      item.continueAfter ? '[text-align-last:justify]' : ''
                    }`}
                  >
                    <ItalicText text={item.text} />
                  </p>
                );
              }
              if (item.kind === 'subhead') {
                return (
                  <h3
                    key={idx}
                    className={`text-[12pt] font-bold text-[#f48238] leading-[1.22] tracking-[-0.005em] mb-[4.5pt] ${
                      idx > 0 ? 'mt-[8.4pt]' : ''
                    }`}
                  >
                    {item.nomor}. <ItalicText text={item.judul} />
                  </h3>
                );
              }
              // Bagian 2: Perbandingan Inflasi Antar Tahun + Tabel 2
              return (
                <div key={idx} className={idx > 0 ? 'mt-[8.7pt]' : ''}>
                  <h2 className="text-[14pt] font-bold text-[#f48238] mb-[8pt] tracking-[-0.01em] leading-[1.2]">
                    2. Perbandingan Inflasi Antar Tahun
                  </h2>
                  <p className="text-[12pt] font-normal text-[#111827] leading-[1.22] text-justify mb-[11pt]">
                    <ItalicText text={doc.bagian2.intro} />
                  </p>
                  <OfficialTabel2 doc={doc} />
                </div>
              );
            })}
          </div>

          <BrsPageFooter pageNum={pNum} doc={doc} />
        </div>
      );
      currentPageNum += 1;
    });

    // ─── GAMBAR 1 + SECTION 3 + TABEL 3 + FOOTNOTES ─────────────────────────
    if (hasSection3Page) {
      const pNum = currentPageNum;
      pages.push(
        <div key={`${keyPrefix}-sec3`} className={pageClass}>
          <div className="pt-[19.2mm] px-[20mm] max-h-[269.5mm] overflow-hidden">
            {gambar1DataUrl && (
              <div className="mb-[18pt]">
                <img
                  src={gambar1DataUrl}
                  alt={`Gambar 1 Tingkat Inflasi Year on Year ${doc.regionDisplayName}`}
                  className="w-full h-auto block"
                />
              </div>
            )}

            {doc.bagian3 && (
              <div>
                <h2 className="text-[14pt] font-bold text-[#f48238] mb-[8pt] tracking-[-0.01em] leading-[1.2]">
                  3. Indeks Harga Konsumen dan Inflasi Antarwilayah Cakupan IHK
                </h2>
                <p className="text-[12pt] font-normal text-[#111827] leading-[1.22] text-justify mb-[14pt]">
                  <ItalicText text={doc.bagian3.intro} />
                </p>
                <OfficialTabel3 doc={doc} />
              </div>
            )}
          </div>

          <BrsPageFooter pageNum={pNum} doc={doc} />
        </div>
      );
      currentPageNum += 1;
    }

    // ─── PAGE 10: OFFICIAL BLANK SPACER PAGE (matches PDF page 10) ─────────
    if (includeBlankPage10) {
      const pNum = currentPageNum;
      pages.push(
        <div key={`${keyPrefix}-blank10`} className={pageClass}>
          <BrsPageFooter pageNum={pNum} doc={doc} />
        </div>
      );
      currentPageNum += 1;
    }

    // ─── PAGE 11: INFOGRAFIS PAGE (GAMBAR 2) ────────────────────────────────
    {
      const pNum = currentPageNum;
      pages.push(
        <div key={`${keyPrefix}-infografis`} className={pageClass}>
          <div className="pt-[15mm] px-[20mm]">
            {infografisDataUrl ? (
              <img
                src={infografisDataUrl}
                alt={`Gambar 2 Infografis Perkembangan IHK ${doc.regionDisplayName}`}
                className="w-auto max-w-full max-h-[240mm] h-auto mx-auto block border border-slate-200/70"
              />
            ) : (
              <div className="w-full max-h-[240mm] aspect-[1200/1702] bg-slate-50 border border-slate-200 flex items-center justify-center text-slate-400 text-xs">
                Menyiapkan infografis...
              </div>
            )}

            <div className="mt-3 flex items-start gap-4 text-[12pt] font-bold text-[#f48238] leading-[1.22]">
              <span className="whitespace-nowrap shrink-0">Gambar 2</span>
              <span>
                Infografis Perkembangan Indeks Harga Konsumen {doc.regionDisplayName},{' '}
                {doc.periodLabel}
              </span>
            </div>
          </div>

          <BrsPageFooter pageNum={pNum} doc={doc} />
        </div>
      );
      currentPageNum += 1;
    }

    // ─── BACK COVER ─────────────────────────────────────────────────────────
    pages.push(
      <div key={`${keyPrefix}-back`} className={pageClass}>
        <img
          src="/assets/fullbrs/back_art.png"
          alt=""
          className="absolute top-0 left-0 w-[86%] h-auto object-contain object-left-top pointer-events-none select-none"
        />

        {/* Contact + Copyright two-column section */}
        <div className="absolute left-[39mm] right-[26mm] bottom-[44mm] grid grid-cols-[1.32fr_0.98fr] gap-8 items-start">
          {/* Left column: Contact block */}
          <div>
            <div className="text-[8.2pt] text-[#111827] mb-3.5">
              Untuk informasi lebih lanjut silakan hubungi:
            </div>

            <div className="flex items-center gap-3.5 mb-3.5">
              <div className="w-[24.5mm] h-[24.5mm] shrink-0 overflow-hidden rounded-full flex items-center justify-center bg-transparent">
                <img
                  src={fotoSrc}
                  alt={contact.namaKepala}
                  className="w-full h-full object-cover object-top"
                />
              </div>
              <div className="min-w-0 leading-[1.3]">
                <div className="text-[9.6pt] font-semibold text-[#f48238] truncate">
                  {contact.namaKepala}
                </div>
                <div className="text-[7.5pt] text-[#111827]">{contact.jabatanBaris1}</div>
                <div className="text-[7.5pt] text-[#111827]">{contact.jabatanBaris2}</div>
                <div className="mt-1 flex items-center gap-1.5 text-[7.6pt] text-[#111827]">
                  <Phone className="w-3 h-3 text-[#f48238] shrink-0" />
                  <span>{contact.telepon}</span>
                </div>
                <div className="mt-0.5 flex items-center gap-1.5 text-[7.6pt] text-[#111827]">
                  <Mail className="w-3 h-3 text-[#f48238] shrink-0" />
                  <span className="truncate">{contact.email}</span>
                </div>
              </div>
            </div>

            <p className="text-[7.2pt] text-[#111827] leading-[1.42]">
              Untuk layanan perpustakaan, penjualan data mikro, publikasi elektronik, publikasi
              cetakan, dan peta digital wilayah kerja statistik sesuai peraturan yang berlaku maupun
              konsultasi statistik dapat menghubungi Pelayanan Statistik Terpadu (PST) di
              pst.bps.go.id
            </p>
          </div>

          {/* Right column: Vertical amber rule + Copyright disclaimer */}
          <div className="border-l-[2.5px] border-[#f7b733] pl-3.5 pt-0.5">
            <p className="text-[7.3pt] text-[#111827] leading-[1.45]">
              Konten Berita Resmi Statistik dilindungi oleh Undang-Undang, hak cipta melekat pada
              Badan Pusat Statistik. Dilarang mengumumkan, mendistribusikan, mengomunikasikan,
              dan/atau menggandakan sebagian atau seluruh isi tulisan ini untuk tujuan komersial
              tanpa izin tertulis dari Badan Pusat Statistik.
            </p>
          </div>
        </div>

        {/* Bottom row: BPS Logo + Address left, QR Code right */}
        <div className="absolute left-[18mm] right-[14mm] bottom-[11mm] flex items-end justify-between gap-4">
          <div className="flex items-center gap-4">
            <img
              src="/assets/infografis/bps_logo_mark.png"
              alt="Logo BPS"
              className="w-[46px] h-auto object-contain shrink-0"
            />
            <div className="leading-[1.3]">
              <div className="font-['Arial','Helvetica',sans-serif] italic font-bold uppercase text-[#0093dd] text-[8.8pt] tracking-[-0.01em]">
                <div>BADAN PUSAT STATISTIK</div>
                <div>{officeLine2}</div>
              </div>
              <div className="text-[7pt] text-[#111827] mt-0.5">{contact.alamat}</div>
              <div className="text-[7pt] text-[#111827]">
                Telp : {contact.telepon}, Fax : {contact.fax}
              </div>
              <div className="text-[7pt] text-[#111827]">
                Homepage : {contact.website} &nbsp; E-mail : {contact.email}
              </div>
            </div>
          </div>

          <div className="bg-white p-1 shrink-0">
            <img
              src={qrSrc}
              alt="QR Code BPS"
              className="w-[29mm] h-[29mm] object-contain block"
            />
          </div>
        </div>
      </div>
    );

    return pages;
  };

  // Dedicated print portal mounted straight under document.body (zero clipping, exact multi-page A4!)
  const printPortal =
    typeof document !== 'undefined'
      ? createPortal(
          <div id="full-brs-print-portal">{renderPages('print', false)}</div>,
          document.body
        )
      : null;

  return (
    <>
      {printPortal}

      {/* Offscreen hidden measurement container (exact 170mm column width, Lato 12pt) */}
      <div
        aria-hidden="true"
        className="full-brs-probe fixed left-[-9999px] top-0 w-[170mm] invisible pointer-events-none font-['Lato','Plus_Jakarta_Sans','Calibri','Segoe_UI',Arial,sans-serif] text-[#111827]"
      >
        <div ref={probeUsableRef} className="h-[250mm] w-full" />
        <div ref={probeGapRef} className="h-[6.2pt] w-full" />
        <p ref={probeLineRef} className="text-[12pt] font-normal leading-[1.22] m-0 p-0">
          Ag
        </p>
        <div ref={probePage3HeaderRef} className="w-full">
          <h2 className="text-[14pt] font-bold text-[#f48238] mb-[10pt] tracking-[-0.01em] leading-[1.2]">
            1. Indeks Harga Konsumen/Inflasi Menurut Kelompok
          </h2>
          <p className="text-[12pt] font-normal text-[#111827] leading-[1.22] text-justify mb-[12pt]">
            <ItalicText text={doc.bagian1Intro} />
          </p>
          <OfficialTabel1 doc={doc} />
        </div>
        <div ref={probeBagian2Ref} className="w-full">
          <h2 className="text-[14pt] font-bold text-[#f48238] mb-[8pt] tracking-[-0.01em] leading-[1.2]">
            2. Perbandingan Inflasi Antar Tahun
          </h2>
          <p className="text-[12pt] font-normal text-[#111827] leading-[1.22] text-justify mb-[11pt]">
            <ItalicText text={doc.bagian2.intro} />
          </p>
          <OfficialTabel2 doc={doc} />
        </div>
        <p
          ref={probeTextRef}
          className="text-[12pt] font-normal leading-[1.22] text-justify m-0 p-0"
        />
        <h3
          ref={probeSubheadRef}
          className="text-[12pt] font-bold leading-[1.22] tracking-[-0.005em] m-0 p-0"
        />
      </div>

      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <CompactToolbar
          title={`Full BRS (Siap Cetak / PDF) — ${doc.regionDisplayName}`}
          subtitle={`${totalPages} halaman A4 · ${doc.periodLabel} · ${doc.nomorBrs}, ${doc.tanggalRilis}`}
          tooltip="Replika lengkap publikasi BRS resmi (cover, ringkasan, naskah, Tabel 1–3, Gambar 1, Infografis Gambar 2, dan back cover). Klik Cetak / Simpan PDF lalu pilih Save as PDF tanpa margin."
          filters={
            <div className="flex flex-wrap items-center gap-2">
              <div
                className="inline-flex h-8 items-center rounded-md border border-slate-300 bg-slate-100 p-0.5"
                role="group"
                aria-label="Zoom preview"
              >
                {(
                  [
                    { id: 'fit', label: 'Pas' },
                    { id: '75', label: '75%' },
                    { id: '100', label: '100%' },
                  ] as const
                ).map((z) => (
                  <button
                    key={z.id}
                    type="button"
                    aria-pressed={zoomMode === z.id}
                    onClick={() => setZoomMode(z.id)}
                    className={`h-full rounded px-2.5 text-xs font-bold transition-colors whitespace-nowrap ${
                      zoomMode === z.id
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {z.label}
                  </button>
                ))}
              </div>

              <button
                type="button"
                aria-pressed={includeBlankPage10}
                onClick={() => setIncludeBlankPage10((v) => !v)}
                title="Sertakan halaman 10 kosong agar Infografis tetap di halaman 11 dan total 12 halaman persis seperti file PDF"
                className={`inline-flex h-8 items-center gap-1.5 rounded-md border px-2.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                  includeBlankPage10
                    ? 'border-orange-400 bg-orange-50 text-orange-800'
                    : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                <span>{includeBlankPage10 ? '12 Hal. (Sesuai PDF)' : '11 Hal. (Tanpa Hal. 10)'}</span>
              </button>

              <button
                type="button"
                onClick={() => setShowContactEditor((v) => !v)}
                className={`inline-flex h-8 items-center gap-1.5 rounded-md border px-2.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                  showContactEditor
                    ? 'border-orange-400 bg-orange-50 text-orange-800'
                    : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                <Settings2 className="h-3.5 w-3.5" />
                <span>Kontak Belakang</span>
              </button>

              <button
                type="button"
                onClick={handleDownloadDoc}
                className="inline-flex h-8 items-center gap-1.5 rounded-md border border-slate-300 bg-white px-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 hover:text-slate-900 whitespace-nowrap"
              >
                <FileDown className="h-3.5 w-3.5" />
                <span>Word (.doc)</span>
              </button>
            </div>
          }
          primaryAction={{
            label: 'Cetak / Simpan PDF',
            icon: <Printer className="h-3.5 w-3.5" />,
            tone: 'primary',
            onClick: handlePrintPdf,
          }}
        />

        {/* Optional editable Back Cover Contact panel */}
        {showContactEditor && (
          <div className="bg-slate-50 border-b border-slate-200 px-4 py-3 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-bold text-slate-800">
                Edit Informasi Back Cover (Penanggung Jawab &amp; Alamat Kantor)
              </div>
              <div className="flex items-center gap-2">
                <input
                  ref={fotoInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  className="hidden"
                  onChange={handleFotoUpload}
                />
                <button
                  type="button"
                  onClick={() => fotoInputRef.current?.click()}
                  className="inline-flex h-7 items-center gap-1 rounded border border-slate-300 bg-white px-2.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-100"
                >
                  <Upload className="h-3 w-3" />
                  <span>{contact.fotoDataUrl ? 'Ganti Foto' : 'Upload Foto'}</span>
                </button>
                {contact.fotoDataUrl && (
                  <button
                    type="button"
                    onClick={() => setContact((prev) => ({ ...prev, fotoDataUrl: null }))}
                    title="Kembali ke foto default"
                    className="inline-flex h-7 w-7 items-center justify-center rounded border border-slate-300 bg-white text-slate-500 hover:text-rose-700 hover:border-rose-200"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() =>
                    setContact({
                      ...DEFAULT_CONTACT,
                      jabatanBaris2:
                        activeRegion === '6100' ? 'Provinsi Kalimantan Barat' : activeRegionLabel,
                    })
                  }
                  className="inline-flex h-7 items-center gap-1 rounded border border-slate-300 bg-white px-2 text-[11px] font-semibold text-slate-600 hover:bg-slate-100"
                >
                  <RotateCcw className="h-3 w-3" />
                  <span>Reset</span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
              <label className="space-y-1">
                <span className="text-[11px] font-semibold text-slate-600">Nama Kepala</span>
                <input
                  type="text"
                  value={contact.namaKepala}
                  onChange={(e) => setContact((p) => ({ ...p, namaKepala: e.target.value }))}
                  className="h-8 w-full rounded border border-slate-300 bg-white px-2 text-xs text-slate-900 focus:border-orange-500 focus:outline-none"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[11px] font-semibold text-slate-600">Jabatan Baris 1</span>
                <input
                  type="text"
                  value={contact.jabatanBaris1}
                  onChange={(e) => setContact((p) => ({ ...p, jabatanBaris1: e.target.value }))}
                  className="h-8 w-full rounded border border-slate-300 bg-white px-2 text-xs text-slate-900 focus:border-orange-500 focus:outline-none"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[11px] font-semibold text-slate-600">Jabatan Baris 2</span>
                <input
                  type="text"
                  value={contact.jabatanBaris2}
                  onChange={(e) => setContact((p) => ({ ...p, jabatanBaris2: e.target.value }))}
                  className="h-8 w-full rounded border border-slate-300 bg-white px-2 text-xs text-slate-900 focus:border-orange-500 focus:outline-none"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[11px] font-semibold text-slate-600">Telepon</span>
                <input
                  type="text"
                  value={contact.telepon}
                  onChange={(e) => setContact((p) => ({ ...p, telepon: e.target.value }))}
                  className="h-8 w-full rounded border border-slate-300 bg-white px-2 text-xs text-slate-900 focus:border-orange-500 focus:outline-none"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[11px] font-semibold text-slate-600">Fax</span>
                <input
                  type="text"
                  value={contact.fax}
                  onChange={(e) => setContact((p) => ({ ...p, fax: e.target.value }))}
                  className="h-8 w-full rounded border border-slate-300 bg-white px-2 text-xs text-slate-900 focus:border-orange-500 focus:outline-none"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[11px] font-semibold text-slate-600">Email</span>
                <input
                  type="text"
                  value={contact.email}
                  onChange={(e) => setContact((p) => ({ ...p, email: e.target.value }))}
                  className="h-8 w-full rounded border border-slate-300 bg-white px-2 text-xs text-slate-900 focus:border-orange-500 focus:outline-none"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[11px] font-semibold text-slate-600">Alamat</span>
                <input
                  type="text"
                  value={contact.alamat}
                  onChange={(e) => setContact((p) => ({ ...p, alamat: e.target.value }))}
                  className="h-8 w-full rounded border border-slate-300 bg-white px-2 text-xs text-slate-900 focus:border-orange-500 focus:outline-none"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[11px] font-semibold text-slate-600">Website</span>
                <input
                  type="text"
                  value={contact.website}
                  onChange={(e) => setContact((p) => ({ ...p, website: e.target.value }))}
                  className="h-8 w-full rounded border border-slate-300 bg-white px-2 text-xs text-slate-900 focus:border-orange-500 focus:outline-none"
                />
              </label>
            </div>
          </div>
        )}

        {/* Helpful compact tip line */}
        <div className="bg-orange-50/70 border-b border-orange-200/70 px-4 py-1.5 flex flex-wrap items-center justify-between gap-2 text-[11px] text-orange-900">
          <span>
            No. BRS, Tgl. Rilis, dan QR Code otomatis sinkron dari bar identitas di atas (tampil di
            Cover, Footer tiap halaman, Infografis, dan Back Cover).
          </span>
          <span className="font-semibold whitespace-nowrap">
            Tip PDF: Pilih &ldquo;Save as PDF&rdquo;, A4, Margin: None, centang Background graphics
          </span>
        </div>

        {/* Scrollable multi-page A4 document showcase */}
        <div
          ref={previewContainerRef}
          className="bg-slate-200/80 py-6 px-4 overflow-x-auto flex flex-col items-center gap-6"
        >
          {renderPages('preview', true).map((pageNode, idx) => (
            <div
              key={`wrap-${idx}`}
              className="relative flex flex-col items-center"
              style={{
                width: `${A4_WIDTH_PX * scale}px`,
                height: `${A4_HEIGHT_PX * scale}px`,
              }}
            >
              <div
                style={{
                  transform: `scale(${scale})`,
                  transformOrigin: 'top left',
                  width: `${A4_WIDTH_PX}px`,
                  height: `${A4_HEIGHT_PX}px`,
                }}
              >
                {pageNode}
              </div>
              <span className="absolute -top-2.5 right-2 rounded bg-slate-800/80 px-1.5 py-0.5 text-[10px] font-semibold text-white pointer-events-none select-none">
                {idx + 1} / {totalPages}
              </span>
            </div>
          ))}
        </div>
      </section>
    </>
  );
};
