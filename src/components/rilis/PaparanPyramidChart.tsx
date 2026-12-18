import React, { useMemo, useRef, useState } from 'react';
import { Download, ImageDown, Table as TableIcon } from 'lucide-react';
import type { RilisInflasiRecord } from '../../types/rilisInflasi';
import {
  getCommodityPyramidAnalysis,
  type CommodityPyramidRow,
  type PyramidThresholdBasis,
} from '../../utils/rilisInflasiAnalytics';
import { formatAndil } from '../../utils/formatters';
import { downloadSvgChartAsPng, exportTableToXlsx } from '../../utils/rilisExcelAndChartExport';
import { useRilisAppearance } from './RilisAppearanceContext';

interface PaparanPyramidChartProps {
  records: RilisInflasiRecord[];
  activeRegion: string;
  activeRegionName: string;
  startSerial: number;
  endSerial: number;
  rangeLabel: string;
}

type PyramidMode = 'GABUNGAN' | 'PENDORONG' | 'PENAHAN';

const THRESHOLD = 0.01;

function wrapSvgLabel(text: string, maxCharsPerLine: number): string[] {
  const clean = text.trim();
  if (!clean) return [''];
  if (clean.length <= maxCharsPerLine) return [clean];

  const words = clean.split(/\s+/);
  const lines: string[] = [];
  let cur = '';
  for (const w of words) {
    if (!cur) {
      cur = w;
    } else if (`${cur} ${w}`.length <= maxCharsPerLine) {
      cur = `${cur} ${w}`;
    } else {
      lines.push(cur);
      cur = w;
    }
  }
  if (cur) lines.push(cur);
  if (lines.length <= 2) return lines;
  return [lines[0], lines.slice(1).join(' ')];
}

export const PaparanPyramidChart: React.FC<PaparanPyramidChartProps> = ({
  records,
  activeRegion,
  activeRegionName,
  startSerial,
  endSerial,
  rangeLabel,
}) => {
  const { config, uiFontCss, numFontCss, exportAppearance } = useRilisAppearance();
  const svgRef = useRef<SVGSVGElement | null>(null);
  const bodyScale = config.bodySizePx / 12;
  const smallScale = config.smallSizePx / 11;

  const [pyramidMode, setPyramidMode] = useState<PyramidMode>('GABUNGAN');
  const [basis, setBasis] = useState<PyramidThresholdBasis>('ANY');
  const [topLimit, setTopLimit] = useState<number>(20);
  const [hoveredCode, setHoveredCode] = useState<string | null>(null);
  const [showDetailTable, setShowDetailTable] = useState<boolean>(false);

  const analysis = useMemo(
    () =>
      getCommodityPyramidAnalysis(
        records,
        activeRegion,
        startSerial,
        endSerial,
        basis,
        THRESHOLD
      ),
    [records, activeRegion, startSerial, endSerial, basis]
  );

  const filteredRows = useMemo(() => {
    if (pyramidMode === 'PENDORONG') {
      return analysis.rows
        .filter((r) => r.infCount > 0)
        .sort((a, b) => {
          if (b.infCount !== a.infCount) return b.infCount - a.infCount;
          if (b.avgPosAndil !== a.avgPosAndil) return b.avgPosAndil - a.avgPosAndil;
          return b.maxPosAndil - a.maxPosAndil;
        });
    }
    if (pyramidMode === 'PENAHAN') {
      return analysis.rows
        .filter((r) => r.defCount > 0)
        .sort((a, b) => {
          if (b.defCount !== a.defCount) return b.defCount - a.defCount;
          if (Math.abs(b.avgNegAndil) !== Math.abs(a.avgNegAndil)) {
            return Math.abs(b.avgNegAndil) - Math.abs(a.avgNegAndil);
          }
          return Math.abs(b.deepestNegAndil) - Math.abs(a.deepestNegAndil);
        });
    }
    return analysis.rows;
  }, [analysis.rows, pyramidMode]);

  const displayedRows = useMemo(
    () => (topLimit >= 999 ? filteredRows : filteredRows.slice(0, topLimit)),
    [filteredRows, topLimit]
  );

  const hoveredRow: CommodityPyramidRow | null = useMemo(() => {
    if (!hoveredCode) return displayedRows[0] ?? null;
    return displayedRows.find((r) => r.kodeKomoditas === hoveredCode) ?? displayedRows[0] ?? null;
  }, [displayedRows, hoveredCode]);

  const basisLabel =
    basis === 'ANY'
      ? 'Andil MtM atau YoY > 0,01'
      : basis === 'MOM'
      ? 'Andil MtM > 0,01'
      : 'Andil YoY > 0,01';

  const modeLabel =
    pyramidMode === 'GABUNGAN'
      ? 'Gabungan Pendorong & Penahan Inflasi'
      : pyramidMode === 'PENDORONG'
      ? 'Khusus Pendorong Inflasi (+)'
      : 'Khusus Penahan Inflasi (-)';

  const handleExportExcel = () => {
    exportTableToXlsx({
      fileName: `Piramida_Komoditas_${pyramidMode}_${basis}_${activeRegion}.xlsx`,
      sheetName: `Piramida_${pyramidMode}`,
      title: `ANALISIS PIRAMIDA KOMODITAS (${modeLabel.toUpperCase()}) — ${activeRegionName}`,
      subtitle: `Rentang: ${rangeLabel} (${analysis.totalAvailableMonths} bulan) · Kriteria: ${basisLabel} · Urut Frekuensi Kemunculan`,
      headers: [
        'Peringkat',
        'Kode',
        'Komoditas',
        'Kelompok Pengeluaran',
        'Frek. Pendorong Inflasi (kali)',
        '% Bulan Inflasi',
        'Frek. Penahan Inflasi (kali)',
        '% Bulan Penahan',
        'Total Frek. Kemunculan (kali)',
        'Bulan Unik Muncul',
        'Rata-rata Andil (+)',
        'Maks Andil (+)',
        'Rata-rata Andil (-)',
        'Andil Terdalam (-)',
        'Daftar Bulan Inflasi',
        'Daftar Bulan Penahan',
      ],
      rows: filteredRows.map((r, idx) => [
        idx + 1,
        r.kodeKomoditas,
        r.namaKomoditas,
        r.kelompokNama,
        r.infCount,
        Number(r.pctInfMonths.toFixed(2)),
        r.defCount,
        Number(r.pctDefMonths.toFixed(2)),
        r.totalFreq,
        r.distinctMonthCount,
        r.infCount > 0 ? Number(r.avgPosAndil.toFixed(4)) : 0,
        r.infCount > 0 ? Number(r.maxPosAndil.toFixed(4)) : 0,
        r.defCount > 0 ? Number(r.avgNegAndil.toFixed(4)) : 0,
        r.defCount > 0 ? Number(r.deepestNegAndil.toFixed(4)) : 0,
        r.infMonths.join(', '),
        r.defMonths.join(', '),
      ]),
    });
  };

  const handleDownloadPng = () => {
    downloadSvgChartAsPng({
      svgElement: svgRef.current,
      fileName: `Chart_Piramida_${pyramidMode}_${basis}_${activeRegion}.png`,
      title: `Chart Piramida Komoditas: ${modeLabel} — ${activeRegionName}`,
      subtitle: `Rentang: ${rangeLabel} (${analysis.totalAvailableMonths} bulan) · Kriteria: ${basisLabel}`,
      appearance: exportAppearance,
    });
  };

  const renderButterflyPyramidSvg = () => {
    const W = 980;
    const topY = 58;
    const rowMetrics = displayedRows.map((r, idx) => {
      const labelLines = wrapSvgLabel(`${idx + 1}. ${r.namaKomoditas}`, 27);
      const rh = labelLines.length > 1 ? 37 : 29;
      return { labelLines, rh };
    });
    const rowYOffsets: number[] = [];
    let accRowY = topY;
    for (const m of rowMetrics) {
      rowYOffsets.push(accRowY);
      accRowY += m.rh;
    }
    const bottomPad = 48;
    const plotBottom = displayedRows.length > 0 ? accRowY : topY + 120;
    const H = Math.max(240, plotBottom + bottomPad);

    const centerColW = 248;
    const centerLeft = (W - centerColW) / 2;
    const centerRight = centerLeft + centerColW;
    const sideOuterPad = 56; // room for frequency labels on both outer sides
    const leftBarMaxW = centerLeft - sideOuterPad;
    const rightBarMaxW = W - sideOuterPad - centerRight;

    const maxSideFreq = Math.max(
      1,
      ...displayedRows.map((r) => Math.max(r.infCount, r.defCount))
    );

    const tickStep =
      maxSideFreq <= 6 ? 1 : maxSideFreq <= 15 ? 2 : maxSideFreq <= 30 ? 5 : 10;
    const ticks: number[] = [];
    for (let t = 0; t <= maxSideFreq; t += tickStep) ticks.push(t);
    if (ticks[ticks.length - 1] !== maxSideFreq) ticks.push(maxSideFreq);

    return (
      <svg ref={svgRef} viewBox={`0 0 ${W} ${H}`} className="w-full h-auto min-w-[760px]">
        <rect x="0" y="0" width={W} height={H} fill="#ffffff" />

        {/* Column headers */}
        <text
          x={centerLeft - 12}
          y={24}
          textAnchor="end"
          fontSize={11.5 * bodyScale}
          fontWeight="700"
          fill="#047857"
          fontFamily={uiFontCss}
        >
          ← Penahan Inflasi / Deflasi (Frekuensi)
        </text>
        <text
          x={W / 2}
          y={24}
          textAnchor="middle"
          fontSize={11.5 * bodyScale}
          fontWeight="700"
          fill="#0f172a"
          fontFamily={uiFontCss}
        >
          Komoditas · Total Kemunculan
        </text>
        <text
          x={centerRight + 12}
          y={24}
          textAnchor="start"
          fontSize={11.5 * bodyScale}
          fontWeight="700"
          fill="#be123c"
          fontFamily={uiFontCss}
        >
          Pendorong Inflasi (Frekuensi) →
        </text>

        <text
          x={W / 2}
          y={40}
          textAnchor="middle"
          fontSize={9.5 * smallScale}
          fontWeight="500"
          fill="#64748b"
          fontFamily={uiFontCss}
        >
          Diurutkan dari frekuensi kemunculan tertinggi · {basisLabel} · {analysis.totalAvailableMonths} bulan
        </text>

        {/* Vertical axis dividers around center commodity column */}
        <line
          x1={centerLeft}
          y1={topY - 6}
          x2={centerLeft}
          y2={plotBottom}
          stroke="#cbd5e1"
          strokeWidth="1"
        />
        <line
          x1={centerRight}
          y1={topY - 6}
          x2={centerRight}
          y2={plotBottom}
          stroke="#cbd5e1"
          strokeWidth="1"
        />

        {/* Grid tick lines */}
        {ticks.map((tv) => {
          const lX = centerLeft - (tv / maxSideFreq) * leftBarMaxW;
          const rX = centerRight + (tv / maxSideFreq) * rightBarMaxW;
          return (
            <g key={`tick-${tv}`}>
              {tv > 0 && (
                <>
                  <line
                    x1={lX}
                    y1={topY}
                    x2={lX}
                    y2={plotBottom}
                    stroke="#f1f5f9"
                    strokeWidth="1"
                  />
                  <line
                    x1={rX}
                    y1={topY}
                    x2={rX}
                    y2={plotBottom}
                    stroke="#f1f5f9"
                    strokeWidth="1"
                  />
                </>
              )}
              <text
                x={lX}
                y={plotBottom + 16}
                textAnchor="middle"
                fontSize={9.5 * smallScale}
                fill="#64748b"
                fontFamily={numFontCss}
              >
                {tv}x
              </text>
              <text
                x={rX}
                y={plotBottom + 16}
                textAnchor="middle"
                fontSize={9.5 * smallScale}
                fill="#64748b"
                fontFamily={numFontCss}
              >
                {tv}x
              </text>
            </g>
          );
        })}

        {/* Pyramid rows */}
        {displayedRows.map((r, idx) => {
          const { labelLines, rh: curRowH } = rowMetrics[idx];
          const y = rowYOffsets[idx];
          const barH = 19;
          const barY = y + (curRowH - barH) / 2;
          const isHovered = hoveredRow?.kodeKomoditas === r.kodeKomoditas;

          const defW = r.defCount > 0 ? Math.max(4, (r.defCount / maxSideFreq) * leftBarMaxW) : 0;
          const infW = r.infCount > 0 ? Math.max(4, (r.infCount / maxSideFreq) * rightBarMaxW) : 0;

          return (
            <g
              key={r.kodeKomoditas}
              onMouseEnter={() => setHoveredCode(r.kodeKomoditas)}
              style={{ cursor: 'pointer' }}
            >
              <rect
                x={8}
                y={y}
                width={W - 16}
                height={curRowH}
                rx="3"
                fill={isHovered ? '#e0f2fe' : idx % 2 === 0 ? '#f8fafc' : '#ffffff'}
              />

              {/* Center label + total badge text */}
              <text
                x={centerLeft + 8}
                y={labelLines.length > 1 ? y + curRowH / 2 - 2.5 : y + curRowH / 2 + 3.5}
                textAnchor="start"
                fontSize={10 * bodyScale}
                fontWeight="700"
                fill="#0f172a"
                fontFamily={uiFontCss}
              >
                {labelLines.map((ln, lIdx) => (
                  <tspan key={lIdx} x={centerLeft + 8} dy={lIdx === 0 ? 0 : 11.5 * bodyScale}>
                    {ln}
                  </tspan>
                ))}
              </text>
              <text
                x={centerRight - 8}
                y={y + curRowH / 2 + 3.5}
                textAnchor="end"
                fontSize={9.5 * smallScale}
                fontWeight="700"
                fill="#475569"
                fontFamily={numFontCss}
              >
                {r.totalFreq}x
              </text>

              {/* Left bar: Penahan Inflasi (-) */}
              {r.defCount > 0 ? (
                <>
                  <rect
                    x={centerLeft - defW}
                    y={barY}
                    width={defW}
                    height={barH}
                    rx="2"
                    fill="#047857"
                    opacity={isHovered ? 1 : 0.88}
                  />
                  <text
                    x={centerLeft - defW - 6}
                    y={y + curRowH / 2 + 3.5}
                    textAnchor="end"
                    fontSize={10 * smallScale}
                    fontWeight="700"
                    fill="#047857"
                    fontFamily={numFontCss}
                  >
                    {r.defCount}x
                  </text>
                </>
              ) : (
                <text
                  x={centerLeft - 8}
                  y={y + curRowH / 2 + 3.5}
                  textAnchor="end"
                  fontSize={9 * smallScale}
                  fill="#cbd5e1"
                  fontFamily={numFontCss}
                >
                  0x
                </text>
              )}

              {/* Right bar: Pendorong Inflasi (+) */}
              {r.infCount > 0 ? (
                <>
                  <rect
                    x={centerRight}
                    y={barY}
                    width={infW}
                    height={barH}
                    rx="2"
                    fill="#be123c"
                    opacity={isHovered ? 1 : 0.88}
                  />
                  <text
                    x={centerRight + infW + 6}
                    y={y + curRowH / 2 + 3.5}
                    textAnchor="start"
                    fontSize={10 * smallScale}
                    fontWeight="700"
                    fill="#be123c"
                    fontFamily={numFontCss}
                  >
                    {r.infCount}x
                  </text>
                </>
              ) : (
                <text
                  x={centerRight + 8}
                  y={y + curRowH / 2 + 3.5}
                  textAnchor="start"
                  fontSize={9 * smallScale}
                  fill="#cbd5e1"
                  fontFamily={numFontCss}
                >
                  0x
                </text>
              )}
            </g>
          );
        })}

        {/* Bottom Axis Caption */}
        <line
          x1={sideOuterPad}
          y1={plotBottom}
          x2={W - sideOuterPad}
          y2={plotBottom}
          stroke="#cbd5e1"
          strokeWidth="1"
        />
        <text
          x={W / 2}
          y={H - 10}
          textAnchor="middle"
          fontSize={10 * smallScale}
          fontWeight="600"
          fill="#64748b"
          fontFamily={uiFontCss}
        >
          Frekuensi Kemunculan (bulan dengan |andil| &gt; 0,01) · Sumbu Kiri: Penahan Inflasi | Sumbu Kanan: Pendorong Inflasi
        </text>
      </svg>
    );
  };

  const renderSingleSidePyramidSvg = () => {
    const isInf = pyramidMode === 'PENDORONG';
    const fill = isInf ? '#be123c' : '#047857';
    const headerTitle = isInf
      ? 'Peringkat Piramida Komoditas Pendorong Inflasi (+)'
      : 'Peringkat Piramida Komoditas Penahan Inflasi / Deflasi (-)';

    const W = 980;
    const topY = 54;
    const rowMetrics = displayedRows.map((r, idx) => {
      const labelLines = wrapSvgLabel(`${idx + 1}. ${r.namaKomoditas}`, 36);
      const rh = labelLines.length > 1 ? 37 : 29;
      return { labelLines, rh };
    });
    const rowYOffsets: number[] = [];
    let accRowY = topY;
    for (const m of rowMetrics) {
      rowYOffsets.push(accRowY);
      accRowY += m.rh;
    }
    const bottomPad = 44;
    const plotBottom = displayedRows.length > 0 ? accRowY : topY + 120;
    const H = Math.max(240, plotBottom + bottomPad);

    const padL = 290;
    const padR = 72;
    const plotW = W - padL - padR;

    const maxFreq = Math.max(
      1,
      ...displayedRows.map((r) => (isInf ? r.infCount : r.defCount))
    );

    const tickStep = maxFreq <= 6 ? 1 : maxFreq <= 15 ? 2 : maxFreq <= 30 ? 5 : 10;
    const ticks: number[] = [];
    for (let t = 0; t <= maxFreq; t += tickStep) ticks.push(t);
    if (ticks[ticks.length - 1] !== maxFreq) ticks.push(maxFreq);

    return (
      <svg ref={svgRef} viewBox={`0 0 ${W} ${H}`} className="w-full h-auto min-w-[760px]">
        <rect x="0" y="0" width={W} height={H} fill="#ffffff" />

        <text
          x={padL}
          y={24}
          textAnchor="start"
          fontSize={12 * bodyScale}
          fontWeight="700"
          fill={fill}
          fontFamily={uiFontCss}
        >
          {headerTitle}
        </text>
        <text
          x={padL}
          y={40}
          textAnchor="start"
          fontSize={9.5 * smallScale}
          fontWeight="500"
          fill="#64748b"
          fontFamily={uiFontCss}
        >
          Urut frekuensi kemunculan tertinggi · {basisLabel} · {analysis.totalAvailableMonths} bulan tersedia
        </text>

        <line
          x1={padL}
          y1={topY - 4}
          x2={padL}
          y2={plotBottom}
          stroke="#94a3b8"
          strokeWidth="1.2"
        />

        {ticks.map((tv) => {
          const x = padL + (tv / maxFreq) * plotW;
          return (
            <g key={`st-${tv}`}>
              {tv > 0 && (
                <line
                  x1={x}
                  y1={topY}
                  x2={x}
                  y2={plotBottom}
                  stroke="#f1f5f9"
                  strokeWidth="1"
                />
              )}
              <text
                x={x}
                y={plotBottom + 16}
                textAnchor="middle"
                fontSize={9.5 * smallScale}
                fill="#64748b"
                fontFamily={numFontCss}
              >
                {tv}x
              </text>
            </g>
          );
        })}

        {displayedRows.map((r, idx) => {
          const { labelLines, rh: curRowH } = rowMetrics[idx];
          const y = rowYOffsets[idx];
          const barH = 19;
          const barY = y + (curRowH - barH) / 2;
          const count = isInf ? r.infCount : r.defCount;
          const barW = Math.max(4, (count / maxFreq) * plotW);
          const isHovered = hoveredRow?.kodeKomoditas === r.kodeKomoditas;

          return (
            <g
              key={r.kodeKomoditas}
              onMouseEnter={() => setHoveredCode(r.kodeKomoditas)}
              style={{ cursor: 'pointer' }}
            >
              <rect
                x={8}
                y={y}
                width={W - 16}
                height={curRowH}
                rx="3"
                fill={isHovered ? '#e0f2fe' : idx % 2 === 0 ? '#f8fafc' : '#ffffff'}
              />
              <text
                x={padL - 10}
                y={labelLines.length > 1 ? y + curRowH / 2 - 2.5 : y + curRowH / 2 + 3.5}
                textAnchor="end"
                fontSize={10.5 * bodyScale}
                fontWeight="700"
                fill="#0f172a"
                fontFamily={uiFontCss}
              >
                {labelLines.map((ln, lIdx) => (
                  <tspan key={lIdx} x={padL - 10} dy={lIdx === 0 ? 0 : 12 * bodyScale}>
                    {ln}
                  </tspan>
                ))}
              </text>

              <rect
                x={padL}
                y={barY}
                width={barW}
                height={barH}
                rx="2"
                fill={fill}
                opacity={isHovered ? 1 : 0.88}
              />

              <text
                x={padL + barW + 8}
                y={y + curRowH / 2 + 3.5}
                textAnchor="start"
                fontSize={10.5 * smallScale}
                fontWeight="700"
                fill={fill}
                fontFamily={numFontCss}
              >
                {count}x
              </text>
            </g>
          );
        })}

        <line
          x1={padL}
          y1={plotBottom}
          x2={padL + plotW}
          y2={plotBottom}
          stroke="#cbd5e1"
          strokeWidth="1"
        />
        <text
          x={padL + plotW / 2}
          y={H - 10}
          textAnchor="middle"
          fontSize={10 * smallScale}
          fontWeight="600"
          fill="#64748b"
          fontFamily={uiFontCss}
        >
          Frekuensi Kemunculan (kali bulan dengan |andil| &gt; 0,01)
        </text>
      </svg>
    );
  };

  return (
    <section className="rounded-xl border border-slate-200 bg-white shadow-xs overflow-hidden">
      {/* Header + Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-3.5">
        <div>
          <h4 className="text-sm font-bold text-slate-900">
            Chart Piramida Frekuensi Komoditas Pendorong &amp; Penahan Inflasi — {activeRegionName}
          </h4>
          <p className="text-xs text-slate-500">
            Menampilkan {filteredRows.length} komoditas dengan {basisLabel} pada rentang {rangeLabel} ({analysis.totalAvailableMonths} bulan), diurutkan berdasarkan frekuensi kemunculan.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowDetailTable((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap"
          >
            <TableIcon className="h-3.5 w-3.5" />
            <span>{showDetailTable ? 'Sembunyikan Tabel' : 'Lihat Tabel Rincian'}</span>
          </button>
          <button
            type="button"
            onClick={handleExportExcel}
            disabled={filteredRows.length === 0}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 hover:border-slate-300 disabled:opacity-50 whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Export Excel</span>
          </button>
          <button
            type="button"
            onClick={handleDownloadPng}
            disabled={displayedRows.length === 0}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 hover:border-slate-300 disabled:opacity-50 whitespace-nowrap"
          >
            <ImageDown className="h-3.5 w-3.5" />
            <span>Download PNG</span>
          </button>
        </div>
      </div>

      {/* Mode & Threshold Filter Toolbar (Dropdowns) */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-slate-50/70 px-4 py-2.5">
        <div className="flex items-center gap-1.5">
          <label htmlFor="pyramid-mode" className="text-[11px] font-semibold text-slate-600">
            Kelompok
          </label>
          <select
            id="pyramid-mode"
            value={pyramidMode}
            onChange={(e) => setPyramidMode(e.target.value as PyramidMode)}
            className="h-8 rounded-md border border-slate-300 bg-white px-2.5 text-xs font-semibold text-slate-800 focus:border-slate-900 focus:outline-none"
          >
            <option value="GABUNGAN">Gabungan Keduanya</option>
            <option value="PENDORONG">Pendorong Inflasi (+)</option>
            <option value="PENAHAN">Penahan Inflasi (-)</option>
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center gap-1.5">
            <label htmlFor="pyramid-basis" className="text-[11px] font-semibold text-slate-600">
              Kriteria Ambang
            </label>
            <select
              id="pyramid-basis"
              value={basis}
              onChange={(e) => setBasis(e.target.value as PyramidThresholdBasis)}
              className="h-8 rounded-md border border-slate-300 bg-white px-2.5 text-xs font-semibold text-slate-800 focus:border-slate-900 focus:outline-none"
            >
              <option value="ANY">Andil MtM atau YoY &gt; 0,01</option>
              <option value="MOM">Khusus Andil MtM &gt; 0,01</option>
              <option value="YOY">Khusus Andil YoY &gt; 0,01</option>
            </select>
          </div>

          <div className="flex items-center gap-1.5">
            <label htmlFor="pyramid-limit" className="text-[11px] font-semibold text-slate-600">
              Jumlah
            </label>
            <select
              id="pyramid-limit"
              value={topLimit}
              onChange={(e) => setTopLimit(Number(e.target.value))}
              className="h-8 rounded-md border border-slate-300 bg-white px-2.5 text-xs font-semibold text-slate-800 focus:border-slate-900 focus:outline-none"
            >
              <option value={5}>Top 5</option>
              <option value={10}>Top 10</option>
              <option value={15}>Top 15</option>
              <option value={20}>Top 20</option>
              <option value={30}>Top 30</option>
              <option value={999}>Semua ({filteredRows.length})</option>
            </select>
          </div>
        </div>
      </div>

      {/* SVG Pyramid Canvas */}
      <div className="p-4 overflow-x-auto">
        {displayedRows.length === 0 ? (
          <div className="py-12 text-center text-xs text-slate-500">
            Tidak ada komoditas yang memenuhi ambang |andil| &gt; 0,01 pada rentang periode {rangeLabel}.
          </div>
        ) : pyramidMode === 'GABUNGAN' ? (
          renderButterflyPyramidSvg()
        ) : (
          renderSingleSidePyramidSvg()
        )}
      </div>

      {/* Interactive Hover / Selected Commodity Inspection Strip */}
      {hoveredRow && (
        <div className="border-t border-slate-200 bg-slate-50 px-4 py-2.5 text-xs flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span className="font-bold text-slate-900">
              {hoveredRow.namaKomoditas}
            </span>
            <span className="font-mono text-[11px] text-slate-500">
              {hoveredRow.kodeKomoditas} · {hoveredRow.kelompokNama}
            </span>
            <span className="font-mono tabular-nums text-rose-700 font-semibold">
              Pendorong (+): {hoveredRow.infCount}x (maks MtM {formatAndil(hoveredRow.maxPosAndilMom, 4)} / YoY {formatAndil(hoveredRow.maxPosAndilYoy, 4)})
            </span>
            <span className="font-mono tabular-nums text-emerald-700 font-semibold">
              Penahan (-): {hoveredRow.defCount}x (terdalam MtM {formatAndil(hoveredRow.minNegAndilMom, 4)} / YoY {formatAndil(hoveredRow.minNegAndilYoy, 4)})
            </span>
          </div>
          <div className="text-[11px] text-slate-600 max-w-full">
            {hoveredRow.infMonths.length > 0 && (
              <span className="mr-3">
                <strong className="text-rose-700">Bulan (+):</strong> {hoveredRow.infMonths.join(', ')}
              </span>
            )}
            {hoveredRow.defMonths.length > 0 && (
              <span>
                <strong className="text-emerald-700">Bulan (-):</strong> {hoveredRow.defMonths.join(', ')}
              </span>
            )}
          </div>
        </div>
      )}

      {/* Optional Detail Table */}
      {showDetailTable && filteredRows.length > 0 && (
        <div className="border-t border-slate-200 overflow-x-auto max-h-[380px]">
          <table
            className={`${
              config.columnFitMode === 'relaxed' ? 'min-w-full' : 'w-auto'
            } text-xs border-collapse`}
          >
            <thead className="bg-slate-50 text-slate-700 sticky top-0 z-10 border-b border-slate-200">
              <tr>
                <th className="px-3 py-2 text-center font-semibold w-10">#</th>
                <th className="px-3 py-2 text-left font-semibold">Komoditas</th>
                <th className="px-3 py-2 text-right font-semibold text-rose-800 whitespace-nowrap">Frek. (+)</th>
                <th className="px-3 py-2 text-right font-semibold text-emerald-800 whitespace-nowrap">Frek. (-)</th>
                <th className="px-3 py-2 text-right font-semibold whitespace-nowrap">Total Frek.</th>
                <th className="px-3 py-2 text-right font-semibold whitespace-nowrap">Rata² Andil (+)</th>
                <th className="px-3 py-2 text-right font-semibold whitespace-nowrap">Rata² Andil (-)</th>
                <th className="px-3 py-2 text-left font-semibold">Bulan Kemunculan</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {displayedRows.map((r, idx) => (
                <tr
                  key={`pyr-tbl-${r.kodeKomoditas}`}
                  onMouseEnter={() => setHoveredCode(r.kodeKomoditas)}
                  className="hover:bg-slate-50"
                >
                  <td className="px-3 py-2 text-center font-mono text-slate-500">{idx + 1}</td>
                  <td className="px-3 py-2 font-semibold text-slate-900 whitespace-normal break-words leading-snug min-w-[150px] max-w-[235px]">
                    {r.namaKomoditas}
                  </td>
                  <td className="px-3 py-2 text-right font-mono tabular-nums font-bold text-rose-700">
                    {r.infCount}x
                  </td>
                  <td className="px-3 py-2 text-right font-mono tabular-nums font-bold text-emerald-700">
                    {r.defCount}x
                  </td>
                  <td className="px-3 py-2 text-right font-mono tabular-nums font-bold text-slate-900">
                    {r.totalFreq}x
                  </td>
                  <td className="px-3 py-2 text-right font-mono tabular-nums text-rose-700">
                    {r.infCount > 0 ? formatAndil(r.avgPosAndil, 4) : '—'}
                  </td>
                  <td className="px-3 py-2 text-right font-mono tabular-nums text-emerald-700">
                    {r.defCount > 0 ? formatAndil(r.avgNegAndil, 4) : '—'}
                  </td>
                  <td className="px-3 py-2 text-[11px] text-slate-600 max-w-md">
                    {r.infMonths.length > 0 && (
                      <span className="text-rose-800 mr-2">+{r.infMonths.join(', ')}</span>
                    )}
                    {r.defMonths.length > 0 && (
                      <span className="text-emerald-800">-{r.defMonths.join(', ')}</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
};
