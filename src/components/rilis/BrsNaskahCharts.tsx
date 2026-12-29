import React, { useMemo, useRef } from 'react';
import { ImageDown } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  LabelList,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { BrsYoyMonthlyComparisonSeries } from '../../utils/rilisInflasiAnalytics';
import { formatIdDecimal, type BrsNaskahDocument } from '../../utils/brsNaskahGenerator';
import { renderBrsGambar1Png } from '../../utils/brsNaskahChartImages';

const BRS_COLORS = {
  y0: '#ed7d31', // Orange (tahun - 2)
  y1: '#70ad47', // Green (tahun - 1)
  y2: '#4472c4', // Blue (tahun berjalan)
};

interface CustomBarLabelProps {
  x?: number | string;
  y?: number | string;
  width?: number | string;
  height?: number | string;
  value?: number | string | null;
}

const BarValueLabel: React.FC<CustomBarLabelProps> = ({ x, y, width, height, value }) => {
  if (value === null || value === undefined || value === '') return null;
  const num = Number(value);
  if (!Number.isFinite(num)) return null;
  const nx = Number(x ?? 0);
  const ny = Number(y ?? 0);
  const nw = Number(width ?? 0);
  const nh = Number(height ?? 0);
  const cx = nx + nw / 2;
  const isNeg = num < 0;
  const ly = isNeg ? ny + nh + 10 : ny - 4;
  return (
    <text
      x={cx}
      y={ly}
      textAnchor="middle"
      fill="#1f2937"
      fontSize={8.5}
      fontWeight={700}
      fontFamily="Calibri, ui-sans-serif, system-ui, sans-serif"
    >
      {formatIdDecimal(num, 2)}
    </text>
  );
};

export const BrsGambar1YoyChart: React.FC<{
  doc: BrsNaskahDocument;
  series: BrsYoyMonthlyComparisonSeries;
}> = ({ doc, series }) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [y0, y1, y2] = series.years;

  const yDomain = useMemo<[number, number]>(() => {
    const vals: number[] = [];
    for (const p of series.points) {
      if (p.y0 !== null) vals.push(p.y0);
      if (p.y1 !== null) vals.push(p.y1);
      if (p.y2 !== null) vals.push(p.y2);
    }
    if (vals.length === 0) return [0, 5];
    const min = Math.min(0, ...vals);
    const max = Math.max(0.5, ...vals);
    const span = max - min || 1;
    return [min < 0 ? min - span * 0.14 : 0, max + span * 0.14];
  }, [series.points]);

  if (!series.hasAnyData) {
    return (
      <div className="rounded-md border border-dashed border-orange-200 bg-orange-50/40 px-4 py-3 text-[11.5px] text-slate-600">
        Gambar 1 (Grafik tingkat inflasi y-on-y 3 tahun) akan tampil otomatis saat data inflasi umum
        tersedia untuk <strong>{doc.regionDisplayName}</strong>.
      </div>
    );
  }

  const handleDownloadPng = () => {
    const pngUrl = renderBrsGambar1Png(doc, series);
    if (!pngUrl) return;
    const a = document.createElement('a');
    a.href = pngUrl;
    a.download = `BRS_Gambar1_Inflasi_YoY_${doc.activeRegion}_${y0}_${y2}.png`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  return (
    <figure ref={containerRef} className="rounded-md border border-slate-200 bg-white px-4 py-4 space-y-2">
      <div className="flex justify-end">
        <button
          type="button"
          onClick={handleDownloadPng}
          className="inline-flex items-center gap-1 rounded border border-orange-200 bg-white px-2 py-0.5 text-[11px] font-semibold text-orange-700 hover:bg-orange-50 transition-colors whitespace-nowrap"
        >
          <ImageDown className="h-3 w-3" />
          <span>Download PNG</span>
        </button>
      </div>

      <div className="overflow-x-auto">
        <div className="min-w-[680px] h-[270px]">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart
              data={series.points}
              margin={{ top: 18, right: 12, left: 12, bottom: 4 }}
              barGap={2}
              barCategoryGap="14%"
            >
              <CartesianGrid stroke="#d9d9d9" vertical={false} />
              <XAxis
                dataKey="label"
                tick={{ fontSize: 11, fill: '#1f2937', fontWeight: 500 }}
                axisLine={{ stroke: '#9ca3af' }}
                tickLine={false}
              />
              <YAxis hide domain={yDomain} />
              <ReferenceLine y={0} stroke="#9ca3af" strokeWidth={1} />
              <Tooltip
                content={({ active, payload }) => {
                  if (!active || !payload || payload.length === 0) return null;
                  const p = payload[0].payload as BrsYoyMonthlyComparisonSeries['points'][number];
                  return (
                    <div className="rounded-md border border-slate-200 bg-white px-3 py-2 shadow-sm text-xs space-y-1">
                      <div className="font-bold text-slate-900">Bulan {p.label}</div>
                      <div className="flex justify-between gap-4">
                        <span className="font-semibold" style={{ color: BRS_COLORS.y0 }}>
                          <em className="italic">y-on-y</em> {y0}:
                        </span>
                        <span className="font-mono font-semibold">
                          {p.y0 !== null ? `${formatIdDecimal(p.y0, 2)}%` : '—'}
                        </span>
                      </div>
                      <div className="flex justify-between gap-4">
                        <span className="font-semibold" style={{ color: BRS_COLORS.y1 }}>
                          <em className="italic">y-on-y</em> {y1}:
                        </span>
                        <span className="font-mono font-semibold">
                          {p.y1 !== null ? `${formatIdDecimal(p.y1, 2)}%` : '—'}
                        </span>
                      </div>
                      <div className="flex justify-between gap-4">
                        <span className="font-semibold" style={{ color: BRS_COLORS.y2 }}>
                          <em className="italic">y-on-y</em> {y2}:
                        </span>
                        <span className="font-mono font-bold">
                          {p.y2 !== null ? `${formatIdDecimal(p.y2, 2)}%` : '—'}
                        </span>
                      </div>
                    </div>
                  );
                }}
              />
              <Bar
                dataKey="y0"
                name={`y-on-y ${y0}`}
                fill={BRS_COLORS.y0}
                maxBarSize={18}
                isAnimationActive={false}
              >
                <LabelList dataKey="y0" content={<BarValueLabel />} />
              </Bar>
              <Bar
                dataKey="y1"
                name={`y-on-y ${y1}`}
                fill={BRS_COLORS.y1}
                maxBarSize={18}
                isAnimationActive={false}
              >
                <LabelList dataKey="y1" content={<BarValueLabel />} />
              </Bar>
              <Bar
                dataKey="y2"
                name={`y-on-y ${y2}`}
                fill={BRS_COLORS.y2}
                maxBarSize={18}
                isAnimationActive={false}
              >
                <LabelList dataKey="y2" content={<BarValueLabel />} />
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Legend centered below X-axis (official BPS style) */}
      <div className="flex flex-wrap items-center justify-center gap-6 pt-1 text-[11px] font-bold text-slate-800">
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block h-2.5 w-2.5" style={{ backgroundColor: BRS_COLORS.y0 }} />
          <span>
            <em className="italic">y-on-y</em> {y0}
          </span>
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block h-2.5 w-2.5" style={{ backgroundColor: BRS_COLORS.y1 }} />
          <span>
            <em className="italic">y-on-y</em> {y1}
          </span>
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block h-2.5 w-2.5" style={{ backgroundColor: BRS_COLORS.y2 }} />
          <span>
            <em className="italic">y-on-y</em> {y2}
          </span>
        </span>
      </div>

      {/* Official caption below legend */}
      <figcaption className="pt-2 text-xs leading-snug text-orange-600 flex flex-wrap gap-3">
        <span className="font-bold shrink-0">Gambar 1</span>
        <span>
          Tingkat Inflasi <em className="italic">Year on Year</em> (
          <em className="italic">y-on-y</em>) {doc.regionDisplayName} (Persen), Januari {y0} -{' '}
          {doc.periodLabel}
        </span>
      </figcaption>
    </figure>
  );
};
