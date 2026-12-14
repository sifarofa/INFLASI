import React, { useMemo, useRef, useState } from 'react';
import { Download, ImageDown } from 'lucide-react';
import type { GlobalRilisFilter, RilisInflasiRecord } from '../../types/rilisInflasi';
import {
  getAndilByIndicator,
  getBrsKelompokBreakdown,
  getBrsSummary,
  getKalbarRegionsInDatabase,
} from '../../utils/rilisInflasiAnalytics';
import {
  formatFullBulanTahun,
  formatShortBulanTahun,
  KALBAR_PROVINCE_CODE,
} from '../../utils/rilisInflasiParser';
import { formatAndil, formatNumber, formatSignedPct } from '../../utils/formatters';
import { downloadSvgChartAsPng, exportTableToXlsx } from '../../utils/rilisExcelAndChartExport';

interface PaparanChartsSectionProps {
  records: RilisInflasiRecord[];
  filter: GlobalRilisFilter;
  selectedKalbarRegion: string;
  startSerial?: number;
  endSerial?: number;
  rangeLabel?: string;
  sectionNumber?: number;
}

export const PaparanChartsSection: React.FC<PaparanChartsSectionProps> = ({
  records,
  filter,
  selectedKalbarRegion,
  startSerial,
  endSerial,
  rangeLabel,
  sectionNumber = 6,
}) => {
  const lineSvgRef = useRef<SVGSVGElement | null>(null);
  const kelSvgRef = useRef<SVGSVGElement | null>(null);
  const divSvgRef = useRef<SVGSVGElement | null>(null);
  const regSvgRef = useRef<SVGSVGElement | null>(null);

  const [lineMetric, setLineMetric] = useState<'YOY' | 'MOM'>('YOY');

  const periodLabel = formatFullBulanTahun(filter.tahun, filter.bulan);
  const indicatorLabel = filter.indicator === 'MOM' ? 'MtM' : 'YoY';
  const kalbarRegions = useMemo(() => getKalbarRegionsInDatabase(records), [records]);

  const activeRegionName =
    kalbarRegions.find((r) => r.kodeKota === selectedKalbarRegion)?.namaKota ??
    'PROV KALIMANTAN BARAT';

  const isViewingProvince = selectedKalbarRegion === KALBAR_PROVINCE_CODE;

  // 1. Line Chart Data: Selected Kalbar Region vs Provinsi Kalbar (when Kab/Kota selected)
  const lineSeries = useMemo(() => {
    const regionMap = new Map<string, RilisInflasiRecord>();
    const provMap = new Map<string, RilisInflasiRecord>();
    const periodKeys = new Set<string>();

    for (const r of records) {
      if (r.flag !== 0) continue;
      const key = `${r.tahun}-${String(r.bulan).padStart(2, '0')}`;
      if (r.kodeKota === selectedKalbarRegion) {
        regionMap.set(key, r);
        periodKeys.add(key);
      } else if (!isViewingProvince && r.kodeKota === KALBAR_PROVINCE_CODE) {
        provMap.set(key, r);
        periodKeys.add(key);
      }
    }

    const sortedKeys = Array.from(periodKeys).sort().filter((k) => {
      if (startSerial === undefined || endSerial === undefined) return true;
      const [y, m] = k.split('-').map(Number);
      const s = y * 12 + (m - 1);
      const minS = Math.min(startSerial, endSerial);
      const maxS = Math.max(startSerial, endSerial);
      return s >= minS && s <= maxS;
    });
    return sortedKeys.map((k) => {
      const [y, m] = k.split('-').map(Number);
      const reg = regionMap.get(k);
      const prov = provMap.get(k);
      return {
        key: k,
        label: formatShortBulanTahun(y, m),
        regionVal: reg ? (lineMetric === 'MOM' ? reg.infMom : reg.infYoy) : null,
        provVal: prov ? (lineMetric === 'MOM' ? prov.infMom : prov.infYoy) : null,
      };
    });
  }, [records, selectedKalbarRegion, isViewingProvince, lineMetric, startSerial, endSerial]);

  const hasProvComparison = !isViewingProvince && lineSeries.some((d) => d.provVal !== null);

  // 2. Bar Chart Data: Kelompok Pengeluaran (Inflasi & Andil)
  const kelompokChart = useMemo(() => {
    const data = getBrsKelompokBreakdown(records, filter.tahun, filter.bulan, selectedKalbarRegion);
    return data.rows.map((r) => ({
      kode: r.kelompokKode,
      nama: r.kelompokNama,
      shortName: r.kelompokNama.split(',')[0].slice(0, 22),
      inflasi: filter.indicator === 'MOM' ? r.infMom : r.infYoy,
      andil: filter.indicator === 'MOM' ? r.andilNetoMom : r.andilNetoYoy,
    }));
  }, [records, filter.tahun, filter.bulan, filter.indicator, selectedKalbarRegion]);

  // 3. Diverging Bar Chart Data: Top 10 Inflasi vs Top 10 Deflasi
  const divergingChart = useMemo(() => {
    const summary = getBrsSummary(
      records,
      filter.tahun,
      filter.bulan,
      selectedKalbarRegion,
      filter.indicator
    );
    const topInf = summary.inflationDrivers.slice(0, 10).map((r) => ({
      nama: r.namaKomoditas,
      andil: getAndilByIndicator(r, filter.indicator),
      inflasi: filter.indicator === 'MOM' ? r.infMom : r.infYoy,
    }));
    const topDef = summary.deflationDrivers.slice(0, 10).map((r) => ({
      nama: r.namaKomoditas,
      andil: getAndilByIndicator(r, filter.indicator),
      inflasi: filter.indicator === 'MOM' ? r.infMom : r.infYoy,
    }));
    return { topInf, topDef };
  }, [records, filter.tahun, filter.bulan, filter.indicator, selectedKalbarRegion]);

  // 4. Cross-Kalbar Bar Chart Data: Prov + 5 Kab/Kota Kalbar
  const kalbarComparisonChart = useMemo(() => {
    const order = [KALBAR_PROVINCE_CODE, '6106', '6107', '6111', '6171', '6172'];
    const umumRows = records.filter(
      (r) => r.tahun === filter.tahun && r.bulan === filter.bulan && r.flag === 0
    );
    const byCode = new Map(umumRows.map((r) => [r.kodeKota, r]));
    return order
      .map((code) => byCode.get(code))
      .filter((r): r is RilisInflasiRecord => Boolean(r))
      .map((r) => ({
        kode: r.kodeKota,
        nama: r.namaKota.replace(/^KAB\s+/i, 'Kab. ').replace(/^KOTA\s+/i, 'Kota ').replace(/^PROV\s+/i, 'Prov. '),
        infMom: r.infMom,
        infYtd: r.infYtd,
        infYoy: r.infYoy,
        ihk: r.ihk,
      }));
  }, [records, filter.tahun, filter.bulan]);

  // Helper SVG geometry for Line Chart
  const renderLineChartSvg = () => {
    const W = 880;
    const H = 300;
    const padL = 54;
    const padR = 24;
    const padT = 26;
    const padB = 48;
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;

    const vals: number[] = [];
    for (const p of lineSeries) {
      if (p.regionVal !== null) vals.push(p.regionVal);
      if (p.provVal !== null) vals.push(p.provVal);
    }
    const minVal = vals.length > 0 ? Math.min(0, ...vals) : -2;
    const maxVal = vals.length > 0 ? Math.max(1, ...vals) : 5;
    const range = Math.max(maxVal - minVal, 0.5);
    const yMin = minVal - range * 0.1;
    const yMax = maxVal + range * 0.12;
    const ySpan = yMax - yMin;

    const toX = (idx: number) =>
      lineSeries.length <= 1 ? padL + plotW / 2 : padL + (idx / (lineSeries.length - 1)) * plotW;
    const toY = (v: number) => padT + ((yMax - v) / ySpan) * plotH;

    const buildPath = (getter: (d: (typeof lineSeries)[number]) => number | null) => {
      let dStr = '';
      lineSeries.forEach((pt, idx) => {
        const v = getter(pt);
        if (v === null) return;
        const cmd = dStr === '' ? 'M' : 'L';
        dStr += `${cmd}${toX(idx).toFixed(1)},${toY(v).toFixed(1)} `;
      });
      return dStr.trim();
    };

    const regionPath = buildPath((d) => d.regionVal);
    const provPath = buildPath((d) => d.provVal);

    const gridTicks = 5;
    const tickVals = Array.from({ length: gridTicks + 1 }, (_, i) => yMin + (i / gridTicks) * ySpan);
    const labelStep = Math.max(1, Math.ceil(lineSeries.length / 12));

    return (
      <svg ref={lineSvgRef} viewBox={`0 0 ${W} ${H}`} className="w-full h-auto">
        <rect x="0" y="0" width={W} height={H} fill="#ffffff" />
        {/* Grid lines */}
        {tickVals.map((tv, i) => {
          const y = toY(tv);
          return (
            <g key={`grid-${i}`}>
              <line x1={padL} y1={y} x2={W - padR} y2={y} stroke="#e2e8f0" strokeDasharray="3,3" />
              <text x={padL - 8} y={y + 4} textAnchor="end" fontSize="10" fill="#64748b" fontFamily="JetBrains Mono, monospace">
                {formatNumber(tv, 2)}%
              </text>
            </g>
          );
        })}
        {/* Zero line */}
        {yMin < 0 && yMax > 0 && (
          <line x1={padL} y1={toY(0)} x2={W - padR} y2={toY(0)} stroke="#94a3b8" strokeWidth="1.2" />
        )}

        {/* Prov Kalbar comparison line */}
        {hasProvComparison && provPath && (
          <path d={provPath} fill="none" stroke="#64748b" strokeWidth="2.2" strokeDasharray="5,4" />
        )}
        {/* Active Kalbar region line */}
        {regionPath && (
          <path d={regionPath} fill="none" stroke="#0369a1" strokeWidth="2.8" />
        )}

        {/* Data points + x-axis labels */}
        {lineSeries.map((pt, idx) => {
          const x = toX(idx);
          const showLabel = idx % labelStep === 0 || idx === lineSeries.length - 1;
          return (
            <g key={pt.key}>
              {hasProvComparison && pt.provVal !== null && (
                <circle cx={x} cy={toY(pt.provVal)} r="3" fill="#64748b" />
              )}
              {pt.regionVal !== null && (
                <circle cx={x} cy={toY(pt.regionVal)} r="3.6" fill="#0369a1" stroke="#ffffff" strokeWidth="1.2" />
              )}
              {showLabel && (
                <text x={x} y={H - 22} textAnchor="middle" fontSize="10" fill="#475569">
                  {pt.label}
                </text>
              )}
            </g>
          );
        })}

        {/* Legend */}
        <g transform={`translate(${padL}, 12)`}>
          <line x1="0" y1="0" x2="18" y2="0" stroke="#0369a1" strokeWidth="2.8" />
          <text x="24" y="4" fontSize="11" fontWeight="600" fill="#0f172a">
            {activeRegionName} ({lineMetric})
          </text>
          {hasProvComparison && (
            <g transform="translate(275, 0)">
              <line x1="0" y1="0" x2="18" y2="0" stroke="#64748b" strokeWidth="2.2" strokeDasharray="5,4" />
              <text x="24" y="4" fontSize="11" fontWeight="600" fill="#475569">
                Prov. Kalimantan Barat ({lineMetric})
              </text>
            </g>
          )}
        </g>
      </svg>
    );
  };

  // Helper SVG geometry for Kelompok Bar Chart
  const renderKelompokSvg = () => {
    const W = 880;
    const H = 360;
    const padL = 245;
    const padR = 70;
    const padT = 22;
    const padB = 26;
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;

    const maxAbs = Math.max(
      0.5,
      ...kelompokChart.map((d) => Math.max(Math.abs(d.andil), Math.abs(d.inflasi)))
    );
    const maxAndil = Math.max(0.1, ...kelompokChart.map((d) => Math.abs(d.andil)));
    const rowH = kelompokChart.length > 0 ? plotH / kelompokChart.length : 25;
    const zeroX = padL + plotW * 0.38;
    const leftSpan = plotW * 0.35;
    const rightSpan = plotW * 0.58;

    return (
      <svg ref={kelSvgRef} viewBox={`0 0 ${W} ${H}`} className="w-full h-auto">
        <rect x="0" y="0" width={W} height={H} fill="#ffffff" />
        <line x1={zeroX} y1={padT} x2={zeroX} y2={H - padB} stroke="#94a3b8" strokeWidth="1.2" />
        <text x={zeroX} y={14} textAnchor="middle" fontSize="10" fontWeight="700" fill="#475569">
          Andil {indicatorLabel} (4 digit) · Skala Maks ±{formatNumber(maxAndil, 2)} (Ref maks inf: {formatNumber(maxAbs, 1)}%)
        </text>
        {kelompokChart.map((d, idx) => {
          const y = padT + idx * rowH;
          const barH = Math.max(12, rowH * 0.62);
          const barY = y + (rowH - barH) / 2;
          const barW =
            d.andil >= 0
              ? (d.andil / maxAndil) * rightSpan
              : (Math.abs(d.andil) / maxAndil) * leftSpan;
          const barX = d.andil >= 0 ? zeroX : zeroX - barW;
          const fill = d.andil >= 0 ? '#be123c' : '#047857';

          return (
            <g key={d.kode}>
              <text x={padL - 8} y={barY + barH * 0.76} textAnchor="end" fontSize="10.5" fontWeight="600" fill="#1e293b">
                {d.kode}. {d.shortName}
              </text>
              <rect x={barX} y={barY} width={Math.max(2, barW)} height={barH} rx="2" fill={fill} opacity="0.88" />
              <text
                x={d.andil >= 0 ? barX + barW + 6 : barX - 6}
                y={barY + barH * 0.76}
                textAnchor={d.andil >= 0 ? 'start' : 'end'}
                fontSize="10"
                fontFamily="JetBrains Mono, monospace"
                fontWeight="700"
                fill={fill}
              >
                {formatAndil(d.andil, 4)} ({formatSignedPct(d.inflasi, 2)})
              </text>
            </g>
          );
        })}
      </svg>
    );
  };

  // Helper SVG geometry for Diverging Top 10 Inf vs Def
  const renderDivergingSvg = () => {
    const W = 880;
    const maxRows = Math.max(divergingChart.topInf.length, divergingChart.topDef.length, 1);
    const H = Math.max(260, maxRows * 30 + 60);
    const centerX = W / 2;
    const barMaxW = 220;
    const topY = 34;
    const rowH = 28;

    const maxAndil = Math.max(
      0.01,
      ...divergingChart.topInf.map((d) => Math.abs(d.andil)),
      ...divergingChart.topDef.map((d) => Math.abs(d.andil))
    );

    return (
      <svg ref={divSvgRef} viewBox={`0 0 ${W} ${H}`} className="w-full h-auto">
        <rect x="0" y="0" width={W} height={H} fill="#ffffff" />
        <text x={centerX - 16} y={20} textAnchor="end" fontSize="11" fontWeight="700" fill="#047857">
          ← Top 10 Pendorong Deflasi ({indicatorLabel})
        </text>
        <text x={centerX + 16} y={20} textAnchor="start" fontSize="11" fontWeight="700" fill="#be123c">
          Top 10 Pendorong Inflasi ({indicatorLabel}) →
        </text>
        <line x1={centerX} y1={28} x2={centerX} y2={H - 12} stroke="#94a3b8" strokeWidth="1.2" />

        {Array.from({ length: maxRows }).map((_, idx) => {
          const y = topY + idx * rowH;
          const barH = 18;
          const inf = divergingChart.topInf[idx];
          const def = divergingChart.topDef[idx];

          const infW = inf ? Math.max(3, (Math.abs(inf.andil) / maxAndil) * barMaxW) : 0;
          const defW = def ? Math.max(3, (Math.abs(def.andil) / maxAndil) * barMaxW) : 0;

          return (
            <g key={`div-${idx}`}>
              {def && (
                <>
                  <rect x={centerX - defW} y={y} width={defW} height={barH} rx="2" fill="#047857" opacity="0.88" />
                  <text
                    x={centerX - defW - 6}
                    y={y + 13}
                    textAnchor="end"
                    fontSize="10"
                    fill="#0f172a"
                    fontWeight="600"
                  >
                    {def.nama.slice(0, 22)} ({formatAndil(def.andil, 4)})
                  </text>
                </>
              )}
              {inf && (
                <>
                  <rect x={centerX} y={y} width={infW} height={barH} rx="2" fill="#be123c" opacity="0.88" />
                  <text
                    x={centerX + infW + 6}
                    y={y + 13}
                    textAnchor="start"
                    fontSize="10"
                    fill="#0f172a"
                    fontWeight="600"
                  >
                    {inf.nama.slice(0, 22)} ({formatAndil(inf.andil, 4)})
                  </text>
                </>
              )}
            </g>
          );
        })}
      </svg>
    );
  };

  // Helper SVG geometry for Cross-Kalbar Region Comparison
  const renderKalbarComparisonSvg = () => {
    const W = 880;
    const H = 310;
    const padL = 54;
    const padR = 24;
    const padT = 36;
    const padB = 56;
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;

    const vals = kalbarComparisonChart.flatMap((d) => [d.infMom, d.infYtd, d.infYoy]);
    const minV = vals.length > 0 ? Math.min(0, ...vals) : -1;
    const maxV = vals.length > 0 ? Math.max(1, ...vals) : 5;
    const span = Math.max(maxV - minV, 0.5);
    const yMin = minV - span * 0.1;
    const yMax = maxV + span * 0.14;
    const ySpan = yMax - yMin;

    const toY = (v: number) => padT + ((yMax - v) / ySpan) * plotH;
    const zeroY = toY(0);
    const groupW = kalbarComparisonChart.length > 0 ? plotW / kalbarComparisonChart.length : 100;
    const barW = Math.min(26, groupW * 0.24);

    return (
      <svg ref={regSvgRef} viewBox={`0 0 ${W} ${H}`} className="w-full h-auto">
        <rect x="0" y="0" width={W} height={H} fill="#ffffff" />
        {/* Legend */}
        <g transform={`translate(${padL}, 14)`}>
          <rect x="0" y="-8" width="12" height="10" fill="#0369a1" rx="1" />
          <text x="16" y="0" fontSize="11" fontWeight="600" fill="#0f172a">MtM (%)</text>
          <rect x="92" y="-8" width="12" height="10" fill="#d97706" rx="1" />
          <text x="108" y="0" fontSize="11" fontWeight="600" fill="#0f172a">YtD (%)</text>
          <rect x="184" y="-8" width="12" height="10" fill="#0f172a" rx="1" />
          <text x="200" y="0" fontSize="11" fontWeight="600" fill="#0f172a">YoY (%)</text>
        </g>

        <line x1={padL} y1={zeroY} x2={W - padR} y2={zeroY} stroke="#64748b" strokeWidth="1.2" />

        {kalbarComparisonChart.map((d, idx) => {
          const cx = padL + idx * groupW + groupW / 2;
          const series = [
            { val: d.infMom, color: '#0369a1', offset: -barW * 1.15 },
            { val: d.infYtd, color: '#d97706', offset: 0 },
            { val: d.infYoy, color: '#0f172a', offset: barW * 1.15 },
          ];
          return (
            <g key={d.kode}>
              {series.map((s, sIdx) => {
                const yVal = toY(s.val);
                const yTop = Math.min(yVal, zeroY);
                const h = Math.max(2, Math.abs(zeroY - yVal));
                const x = cx + s.offset - barW / 2;
                return (
                  <g key={`b-${sIdx}`}>
                    <rect x={x} y={yTop} width={barW} height={h} rx="2" fill={s.color} opacity="0.9" />
                    <text
                      x={x + barW / 2}
                      y={s.val >= 0 ? yTop - 4 : yTop + h + 11}
                      textAnchor="middle"
                      fontSize="9.5"
                      fontFamily="JetBrains Mono, monospace"
                      fontWeight="700"
                      fill={s.color}
                    >
                      {formatNumber(s.val, 2)}
                    </text>
                  </g>
                );
              })}
              <text x={cx} y={H - 22} textAnchor="middle" fontSize="10.5" fontWeight="700" fill="#1e293b">
                {d.nama}
              </text>
            </g>
          );
        })}
      </svg>
    );
  };

  return (
    <section className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-bold text-slate-900">
            {sectionNumber}. Grafik &amp; Tabel Standar Siap Paparan ({periodLabel})
          </h3>
          <p className="text-xs text-slate-500">
            Klik tombol <strong>Download PNG</strong> pada setiap grafik untuk mengunduh gambar beresolusi tinggi siap tempel ke slide paparan.
          </p>
        </div>
      </div>

      {/* Chart 1: Line Chart Tren Inflasi MtM & YoY Multi-Tahun */}
      <div className="rounded-lg border border-slate-200 bg-white">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-4 py-3">
          <div>
            <h4 className="text-xs font-bold text-slate-900">
              Grafik 1 — Tren Inflasi Multi-Tahun ({activeRegionName}
              {hasProvComparison ? ' vs Prov. Kalimantan Barat' : ''})
            </h4>
            <p className="text-[11px] text-slate-500">
              {rangeLabel ? `Rentang: ${rangeLabel} · ` : ''}Deret waktu bulanan lintas tahun ({lineSeries.length} titik periode tersedia)
            </p>
          </div>
          <div className="flex items-center gap-2">
            <div className="inline-flex rounded-md bg-slate-100 p-0.5">
              <button
                type="button"
                onClick={() => setLineMetric('MOM')}
                className={`rounded px-2.5 py-1 text-xs font-semibold ${
                  lineMetric === 'MOM' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                }`}
              >
                MtM
              </button>
              <button
                type="button"
                onClick={() => setLineMetric('YOY')}
                className={`rounded px-2.5 py-1 text-xs font-semibold ${
                  lineMetric === 'YOY' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                }`}
              >
                YoY
              </button>
            </div>
            <button
              type="button"
              onClick={() =>
                exportTableToXlsx({
                  fileName: `Grafik1_Tren_Inflasi_${selectedKalbarRegion}_${lineMetric}.xlsx`,
                  sheetName: 'Tren_Inflasi',
                  title: `TREN INFLASI ${lineMetric} MULTI-TAHUN — ${activeRegionName}${
                    hasProvComparison ? ' VS PROV. KALIMANTAN BARAT' : ''
                  }`,
                  headers: hasProvComparison
                    ? [
                        'Periode',
                        `${activeRegionName} (${lineMetric} %)`,
                        `Prov. Kalimantan Barat (${lineMetric} %)`,
                      ]
                    : ['Periode', `${activeRegionName} (${lineMetric} %)`],
                  rows: lineSeries.map((d) =>
                    hasProvComparison
                      ? [
                          d.label,
                          d.regionVal !== null ? Number(d.regionVal.toFixed(2)) : null,
                          d.provVal !== null ? Number(d.provVal.toFixed(2)) : null,
                        ]
                      : [d.label, d.regionVal !== null ? Number(d.regionVal.toFixed(2)) : null]
                  ),
                })
              }
              className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Excel</span>
            </button>
            <button
              type="button"
              onClick={() =>
                downloadSvgChartAsPng({
                  svgElement: lineSvgRef.current,
                  fileName: `Tren_Inflasi_${lineMetric}_${selectedKalbarRegion}.png`,
                  title: `Tren Inflasi ${lineMetric} Multi-Tahun (${activeRegionName})`,
                  subtitle: hasProvComparison
                    ? `Perbandingan dengan Prov. Kalimantan Barat · ${lineSeries.length} periode`
                    : `${lineSeries.length} periode tersedia`,
                })
              }
              className="inline-flex items-center gap-1.5 rounded-md bg-sky-700 px-3 py-1.5 text-xs font-bold text-white hover:bg-sky-800"
            >
              <ImageDown className="h-3.5 w-3.5" />
              <span>Download PNG</span>
            </button>
          </div>
        </div>
        <div className="p-4 overflow-x-auto">
          {lineSeries.length > 0 ? (
            renderLineChartSvg()
          ) : (
            <div className="py-10 text-center text-xs text-slate-500">
              Belum ada data deret waktu untuk wilayah ini.
            </div>
          )}
        </div>
      </div>

      {/* Chart 2: Bar Chart Inflasi & Andil per Kelompok Pengeluaran */}
      <div className="rounded-lg border border-slate-200 bg-white">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-4 py-3">
          <div>
            <h4 className="text-xs font-bold text-slate-900">
              Grafik 2 — Andil & Inflasi per Kelompok Pengeluaran ({indicatorLabel}) — {activeRegionName}
            </h4>
            <p className="text-[11px] text-slate-500">Periode: {periodLabel}</p>
          </div>
          <button
            type="button"
            onClick={() =>
              downloadSvgChartAsPng({
                svgElement: kelSvgRef.current,
                fileName: `Kelompok_Pengeluaran_${indicatorLabel}_${selectedKalbarRegion}_${filter.tahun}_${filter.bulan}.png`,
                title: `Andil & Inflasi ${indicatorLabel} per Kelompok Pengeluaran`,
                subtitle: `${activeRegionName} · Periode ${periodLabel}`,
              })
            }
            className="inline-flex items-center gap-1.5 rounded-md bg-sky-700 px-3 py-1.5 text-xs font-bold text-white hover:bg-sky-800"
          >
            <ImageDown className="h-3.5 w-3.5" />
            <span>Download PNG</span>
          </button>
        </div>
        <div className="p-4 overflow-x-auto">
          {kelompokChart.length > 0 ? (
            renderKelompokSvg()
          ) : (
            <div className="py-10 text-center text-xs text-slate-500">
              Data kelompok pengeluaran belum tersedia pada periode ini.
            </div>
          )}
        </div>
      </div>

      {/* Chart 3: Diverging Bar Chart Top 10 Inflasi vs Deflasi */}
      <div className="rounded-lg border border-slate-200 bg-white">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-4 py-3">
          <div>
            <h4 className="text-xs font-bold text-slate-900">
              Grafik 3 — Diverging Bar Chart Top 10 Komoditas Pendorong Inflasi vs Deflasi ({indicatorLabel})
            </h4>
            <p className="text-[11px] text-slate-500">
              {activeRegionName} · Periode {periodLabel}
            </p>
          </div>
          <button
            type="button"
            onClick={() =>
              downloadSvgChartAsPng({
                svgElement: divSvgRef.current,
                fileName: `Top10_Diverging_${indicatorLabel}_${selectedKalbarRegion}_${filter.tahun}_${filter.bulan}.png`,
                title: `Top 10 Komoditas Pendorong Inflasi vs Deflasi (${indicatorLabel})`,
                subtitle: `${activeRegionName} · Periode ${periodLabel}`,
              })
            }
            className="inline-flex items-center gap-1.5 rounded-md bg-sky-700 px-3 py-1.5 text-xs font-bold text-white hover:bg-sky-800"
          >
            <ImageDown className="h-3.5 w-3.5" />
            <span>Download PNG</span>
          </button>
        </div>
        <div className="p-4 overflow-x-auto">
          {divergingChart.topInf.length > 0 || divergingChart.topDef.length > 0 ? (
            renderDivergingSvg()
          ) : (
            <div className="py-10 text-center text-xs text-slate-500">
              Belum ada data komoditas pendorong pada periode ini.
            </div>
          )}
        </div>
      </div>

      {/* Chart 4: Bar Chart Perbandingan Antar-Kab/Kota se-Kalbar */}
      <div className="rounded-lg border border-slate-200 bg-white">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-4 py-3">
          <div>
            <h4 className="text-xs font-bold text-slate-900">
              Grafik 4 — Perbandingan Inflasi MtM, YtD, & YoY Antar-Kab/Kota se-Kalimantan Barat
            </h4>
            <p className="text-[11px] text-slate-500">Periode: {periodLabel}</p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() =>
                exportTableToXlsx({
                  fileName: `Perbandingan_Kalbar_${filter.tahun}_${filter.bulan}.xlsx`,
                  sheetName: 'Perbandingan_Kalbar',
                  title: 'PERBANDINGAN INFLASI UMUM ANTAR-KAB/KOTA SE-KALIMANTAN BARAT',
                  subtitle: `Periode: ${periodLabel}`,
                  headers: ['Kode', 'Wilayah', 'IHK', 'Inflasi MtM (%)', 'Inflasi YtD (%)', 'Inflasi YoY (%)'],
                  rows: kalbarComparisonChart.map((d) => [
                    d.kode,
                    d.nama,
                    Number(d.ihk.toFixed(2)),
                    Number(d.infMom.toFixed(2)),
                    Number(d.infYtd.toFixed(2)),
                    Number(d.infYoy.toFixed(2)),
                  ]),
                })
              }
              className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Excel</span>
            </button>
            <button
              type="button"
              onClick={() =>
                downloadSvgChartAsPng({
                  svgElement: regSvgRef.current,
                  fileName: `Perbandingan_Kalbar_${filter.tahun}_${filter.bulan}.png`,
                  title: 'Perbandingan Inflasi Antar-Kab/Kota se-Kalimantan Barat',
                  subtitle: `MtM, YtD, dan YoY (%) · Periode ${periodLabel}`,
                })
              }
              className="inline-flex items-center gap-1.5 rounded-md bg-sky-700 px-3 py-1.5 text-xs font-bold text-white hover:bg-sky-800"
            >
              <ImageDown className="h-3.5 w-3.5" />
              <span>Download PNG</span>
            </button>
          </div>
        </div>
        <div className="p-4 overflow-x-auto">
          {kalbarComparisonChart.length > 0 ? (
            renderKalbarComparisonSvg()
          ) : (
            <div className="py-10 text-center text-xs text-slate-500">
              Data wilayah Kalimantan Barat belum tersedia pada periode ini.
            </div>
          )}
        </div>
      </div>
    </section>
  );
};
