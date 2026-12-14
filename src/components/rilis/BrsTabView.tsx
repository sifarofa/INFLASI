import React, { useMemo, useState } from 'react';
import { ArrowUpDown, Download, Search } from 'lucide-react';
import type { GlobalRilisFilter, RilisInflasiRecord } from '../../types/rilisInflasi';
import {
  getBrsKabKotaGeneralTable,
  getBrsKelompokBreakdown,
  getBrsSummary,
  getKalbarRegionsInDatabase,
} from '../../utils/rilisInflasiAnalytics';
import { formatFullBulanTahun, KALBAR_PROVINCE_CODE } from '../../utils/rilisInflasiParser';
import { formatAndil, formatIndex, formatSignedPct } from '../../utils/formatters';
import { exportTableToXlsx } from '../../utils/rilisExcelAndChartExport';

interface BrsTabViewProps {
  records: RilisInflasiRecord[];
  filter: GlobalRilisFilter;
}

type BrsSubTab = 'komoditas' | 'kelompok' | 'kabkota';
type SortField = 'kodeKota' | 'namaKota' | 'ihk' | 'infMom' | 'infYtd' | 'infYoy';

function valueBadgeClass(val: number): string {
  if (val > 1e-6) return 'text-rose-600 bg-rose-50';
  if (val < -1e-6) return 'text-emerald-600 bg-emerald-50';
  return 'text-slate-600 bg-slate-100';
}

export const BrsTabView: React.FC<BrsTabViewProps> = ({ records, filter }) => {
  const [activeSubTab, setActiveSubTab] = useState<BrsSubTab>('komoditas');
  const [commodityLimit, setCommodityLimit] = useState<'10' | '20' | 'ALL'>('10');
  const [commoditySearch, setCommoditySearch] = useState('');
  const [kabSearch, setKabSearch] = useState('');
  const [sortField, setSortField] = useState<SortField>('infYoy');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');

  const regions = useMemo(() => getKalbarRegionsInDatabase(records), [records]);
  const activeRegion = useMemo(() => {
    if (regions.some((r) => r.kodeKota === filter.wilayah)) return filter.wilayah;
    return (
      regions.find((r) => r.kodeKota === KALBAR_PROVINCE_CODE)?.kodeKota ??
      regions[0]?.kodeKota ??
      KALBAR_PROVINCE_CODE
    );
  }, [regions, filter.wilayah]);

  const brsSummary = useMemo(
    () => getBrsSummary(records, filter.tahun, filter.bulan, activeRegion, filter.indicator),
    [records, filter.tahun, filter.bulan, activeRegion, filter.indicator]
  );

  const kelompokData = useMemo(
    () => getBrsKelompokBreakdown(records, filter.tahun, filter.bulan, activeRegion),
    [records, filter.tahun, filter.bulan, activeRegion]
  );

  const generalKabKota = useMemo(
    () => getBrsKabKotaGeneralTable(records, filter.tahun, filter.bulan, KALBAR_PROVINCE_CODE),
    [records, filter.tahun, filter.bulan]
  );

  const activeRegionMeta = regions.find((r) => r.kodeKota === activeRegion);
  const activeRegionLabel = activeRegionMeta?.namaKota ?? 'PROV KALIMANTAN BARAT';
  const periodLabel = formatFullBulanTahun(filter.tahun, filter.bulan);
  const indLabel = filter.indicator === 'MOM' ? 'MtM' : 'YoY';

  const filteredInfDrivers = useMemo(() => {
    const q = commoditySearch.trim().toLowerCase();
    const list = q
      ? brsSummary.inflationDrivers.filter(
          (r) =>
            r.namaKomoditas.toLowerCase().includes(q) ||
            r.kodeKomoditas.toLowerCase().includes(q) ||
            r.kelompokNama.toLowerCase().includes(q)
        )
      : brsSummary.inflationDrivers;
    return commodityLimit === 'ALL' ? list : list.slice(0, Number(commodityLimit));
  }, [brsSummary.inflationDrivers, commoditySearch, commodityLimit]);

  const filteredDefDrivers = useMemo(() => {
    const q = commoditySearch.trim().toLowerCase();
    const list = q
      ? brsSummary.deflationDrivers.filter(
          (r) =>
            r.namaKomoditas.toLowerCase().includes(q) ||
            r.kodeKomoditas.toLowerCase().includes(q) ||
            r.kelompokNama.toLowerCase().includes(q)
        )
      : brsSummary.deflationDrivers;
    return commodityLimit === 'ALL' ? list : list.slice(0, Number(commodityLimit));
  }, [brsSummary.deflationDrivers, commoditySearch, commodityLimit]);

  const sortedKabKotaRows = useMemo(() => {
    const q = kabSearch.trim().toLowerCase();
    const filtered = generalKabKota.kabKotaRows.filter((row) => {
      if (!row.isKalbar) return false;
      if (q) {
        return (
          row.namaKota.toLowerCase().includes(q) ||
          row.kodeKota.toLowerCase().includes(q) ||
          row.provinsiNama.toLowerCase().includes(q)
        );
      }
      return true;
    });

    return [...filtered].sort((a, b) => {
      if (sortField === 'kodeKota') {
        return sortDir === 'asc'
          ? a.kodeKota.localeCompare(b.kodeKota)
          : b.kodeKota.localeCompare(a.kodeKota);
      }
      if (sortField === 'namaKota') {
        return sortDir === 'asc'
          ? a.namaKota.localeCompare(b.namaKota)
          : b.namaKota.localeCompare(a.namaKota);
      }
      const va = a[sortField];
      const vb = b[sortField];
      return sortDir === 'desc' ? vb - va : va - vb;
    });
  }, [generalKabKota.kabKotaRows, kabSearch, sortField, sortDir]);

  const handleSort = (field: SortField) => {
    if (sortField === field) {
      setSortDir((d) => (d === 'desc' ? 'asc' : 'desc'));
    } else {
      setSortField(field);
      setSortDir(field === 'kodeKota' || field === 'namaKota' ? 'asc' : 'desc');
    }
  };

  const handleExportKomoditas = () => {
    const maxLen = Math.max(brsSummary.inflationDrivers.length, brsSummary.deflationDrivers.length);
    const rows: Array<Array<string | number>> = [];
    for (let i = 0; i < maxLen; i++) {
      const inf = brsSummary.inflationDrivers[i];
      const def = brsSummary.deflationDrivers[i];
      rows.push([
        i + 1,
        inf ? inf.kodeKomoditas : '',
        inf ? inf.namaKomoditas : '',
        inf ? inf.kelompokNama : '',
        inf ? Number(inf.infMom.toFixed(2)) : '',
        inf ? Number(inf.andilMom.toFixed(4)) : '',
        inf ? Number(inf.infYoy.toFixed(2)) : '',
        inf ? Number(inf.andilYoy.toFixed(4)) : '',
        def ? def.kodeKomoditas : '',
        def ? def.namaKomoditas : '',
        def ? def.kelompokNama : '',
        def ? Number(def.infMom.toFixed(2)) : '',
        def ? Number(def.andilMom.toFixed(4)) : '',
        def ? Number(def.infYoy.toFixed(2)) : '',
        def ? Number(def.andilYoy.toFixed(4)) : '',
      ]);
    }
    exportTableToXlsx({
      fileName: `BRS_Andil_Komoditas_${activeRegion}_${filter.tahun}_${filter.bulan}.xlsx`,
      sheetName: 'BRS_Andil_Komoditas',
      title: `BRS — ANDIL KOMODITAS INFLASI & DEFLASI (${activeRegionLabel})`,
      subtitle: `Periode: ${periodLabel} · Urutan berdasarkan Andil ${indLabel}`,
      headers: [
        'Peringkat',
        'Kode (Inflasi)',
        'Komoditas Pendorong Inflasi (+)',
        'Kelompok (Inf)',
        'Inf MtM (%)',
        'Andil MtM',
        'Inf YoY (%)',
        'Andil YoY',
        'Kode (Deflasi)',
        'Komoditas Pendorong Deflasi (-)',
        'Kelompok (Def)',
        'Inf MtM (%) [Def]',
        'Andil MtM [Def]',
        'Inf YoY (%) [Def]',
        'Andil YoY [Def]',
      ],
      rows,
    });
  };

  const handleExportKelompok = () => {
    const allRows = [...kelompokData.rows, ...(kelompokData.umum ? [kelompokData.umum] : [])];
    exportTableToXlsx({
      fileName: `BRS_Kelompok_Pengeluaran_${activeRegion}_${filter.tahun}_${filter.bulan}.xlsx`,
      sheetName: 'BRS_Kelompok',
      title: `BRS — ANDIL & INFLASI PER KELOMPOK PENGELUARAN (${activeRegionLabel})`,
      subtitle: `Periode: ${periodLabel}`,
      headers: [
        'Kode',
        'Kelompok Pengeluaran',
        'Inflasi MtM (%)',
        'Andil Inflasi (+) MtM',
        'Andil Deflasi (-) MtM',
        'Andil Neto MtM',
        'Inflasi YoY (%)',
        'Andil Inflasi (+) YoY',
        'Andil Deflasi (-) YoY',
        'Andil Neto YoY',
      ],
      rows: allRows.map((r) => [
        r.kelompokKode,
        r.kelompokNama,
        Number(r.infMom.toFixed(2)),
        Number(r.andilPosMom.toFixed(4)),
        Number(r.andilNegMom.toFixed(4)),
        Number(r.andilNetoMom.toFixed(4)),
        Number(r.infYoy.toFixed(2)),
        Number(r.andilPosYoy.toFixed(4)),
        Number(r.andilNegYoy.toFixed(4)),
        Number(r.andilNetoYoy.toFixed(4)),
      ]),
    });
  };

  const handleExportKabKota = () => {
    const exportRows: Array<Array<string | number | null>> = [];
    if (generalKabKota.refProv) {
      const p = generalKabKota.refProv;
      exportRows.push([
        p.kodeKota === KALBAR_PROVINCE_CODE ? '6100' : p.kodeKota,
        p.namaKota,
        p.provinsiNama,
        Number(p.ihk.toFixed(2)),
        Number(p.infMom.toFixed(2)),
        Number(p.infYtd.toFixed(2)),
        Number(p.infYoy.toFixed(2)),
        0,
      ]);
    }
    for (const r of sortedKabKotaRows) {
      const diffProv = filter.indicator === 'MOM' ? r.diffVsProvMom : r.diffVsProvYoy;
      exportRows.push([
        r.kodeKota,
        r.namaKota,
        r.provinsiNama,
        Number(r.ihk.toFixed(2)),
        Number(r.infMom.toFixed(2)),
        Number(r.infYtd.toFixed(2)),
        Number(r.infYoy.toFixed(2)),
        diffProv !== null ? Number(diffProv.toFixed(2)) : null,
      ]);
    }

    exportTableToXlsx({
      fileName: `BRS_Inflasi_Umum_Kalbar_${filter.tahun}_${filter.bulan}.xlsx`,
      sheetName: 'BRS_Kalbar_KabKota',
      title: 'BRS — INFLASI UMUM PROVINSI & KABUPATEN/KOTA IHK SE-KALIMANTAN BARAT',
      subtitle: `Periode: ${periodLabel}`,
      headers: [
        'Kode Wilayah',
        'Nama Wilayah',
        'Provinsi',
        'IHK',
        'Inflasi MtM (%)',
        'Inflasi YtD (%)',
        'Inflasi YoY (%)',
        `Selisih vs Kalbar (${indLabel})`,
      ],
      rows: exportRows,
    });
  };

  return (
    <div className="space-y-4">
      {/* Sub-Tab Pills + Compact BRS Metric Context */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          className="inline-flex flex-wrap items-center gap-1 rounded-full bg-slate-200/70 p-1"
          role="tablist"
          aria-label="Sub-menu BRS"
        >
          {(
            [
              { id: 'komoditas', label: 'Andil Komoditas Total' },
              { id: 'kelompok', label: 'Andil Kelompok Pengeluaran' },
              { id: 'kabkota', label: 'Inflasi Umum Kab/Kota' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={activeSubTab === tab.id}
              onClick={() => setActiveSubTab(tab.id)}
              className={`rounded-full px-4 py-1.5 text-xs font-bold transition-colors whitespace-nowrap ${
                activeSubTab === tab.id
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Compact Single-Line Headline Figures */}
        {brsSummary.umum && (
          <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600">
            <span className="font-semibold text-slate-800">{activeRegionLabel}</span>
            <span aria-hidden="true" className="text-slate-300">
              ·
            </span>
            <span>
              IHK{' '}
              <strong className="font-mono tabular-nums text-slate-900">
                {formatIndex(brsSummary.umum.ihk, 2)}
              </strong>
            </span>
            <span
              className={`rounded-md px-2 py-0.5 font-mono tabular-nums font-bold ${valueBadgeClass(
                brsSummary.umum.infMom
              )}`}
            >
              MtM {formatSignedPct(brsSummary.umum.infMom, 2)}
            </span>
            <span
              className={`rounded-md px-2 py-0.5 font-mono tabular-nums font-bold ${valueBadgeClass(
                brsSummary.umum.infYtd
              )}`}
            >
              YtD {formatSignedPct(brsSummary.umum.infYtd, 2)}
            </span>
            <span
              className={`rounded-md px-2 py-0.5 font-mono tabular-nums font-bold ${valueBadgeClass(
                brsSummary.umum.infYoy
              )}`}
            >
              YoY {formatSignedPct(brsSummary.umum.infYoy, 2)}
            </span>
          </div>
        )}
      </div>

      {/* Sub-Tab 1: Andil Komoditas Total */}
      {activeSubTab === 'komoditas' && (
        <section className="bg-white border border-slate-200 rounded-xl shadow-xs overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-3.5">
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                Andil Komoditas Total — {activeRegionLabel}
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                {periodLabel} · Urut Andil {indLabel} · {brsSummary.inflationDrivers.length} inflasi ·{' '}
                {brsSummary.deflationDrivers.length} deflasi
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="h-3.5 w-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={commoditySearch}
                  onChange={(e) => setCommoditySearch(e.target.value)}
                  placeholder="Cari komoditas..."
                  className="rounded-lg border border-slate-200 bg-slate-50 pl-8 pr-2.5 py-1.5 text-xs text-slate-900 w-44 focus:border-slate-900 focus:bg-white focus:outline-none"
                />
              </div>
              <select
                value={commodityLimit}
                onChange={(e) => setCommodityLimit(e.target.value as '10' | '20' | 'ALL')}
                className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold text-slate-800 focus:border-slate-900 focus:outline-none"
              >
                <option value="10">Top 10</option>
                <option value="20">Top 20</option>
                <option value="ALL">Semua</option>
              </select>
              <button
                type="button"
                onClick={handleExportKomoditas}
                className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-bold text-white hover:bg-slate-800 whitespace-nowrap"
              >
                <Download className="h-3.5 w-3.5" />
                <span>Export Excel (.xlsx)</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 xl:grid-cols-2 divide-y xl:divide-y-0 xl:divide-x divide-slate-200">
            {/* Pendorong Inflasi (+) */}
            <div className="min-w-0">
              <div className="bg-rose-50/70 border-b border-slate-200 px-4 py-2 text-xs font-bold text-rose-700">
                Pendorong Inflasi (Andil Positif +)
              </div>
              <div className="overflow-x-auto max-h-[540px]">
                <table className="min-w-full text-xs border-collapse">
                  <thead className="bg-slate-50 text-slate-600 sticky top-0 z-10 border-b border-slate-200">
                    <tr>
                      <th className="px-3 py-2.5 text-center font-semibold w-10">#</th>
                      <th className="px-3 py-2.5 text-left font-semibold">Komoditas</th>
                      <th className="px-3 py-2.5 text-right font-semibold whitespace-nowrap">Inf MtM</th>
                      <th className="px-3 py-2.5 text-right font-semibold whitespace-nowrap">Andil MtM</th>
                      <th className="px-3 py-2.5 text-right font-semibold whitespace-nowrap">Inf YoY</th>
                      <th className="px-3 py-2.5 text-right font-semibold whitespace-nowrap">Andil YoY</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredInfDrivers.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="px-4 py-8 text-center text-slate-500">
                          Tidak ada komoditas pendorong inflasi pada periode ini.
                        </td>
                      </tr>
                    ) : (
                      filteredInfDrivers.map((r, idx) => (
                        <tr key={`inf-${r.kodeKomoditas}`} className="hover:bg-slate-50/80">
                          <td className="px-3 py-2 text-center font-mono text-slate-400 tabular-nums">
                            {idx + 1}
                          </td>
                          <td className="px-3 py-2">
                            <div className="font-semibold text-slate-900">{r.namaKomoditas}</div>
                            <div className="text-[11px] text-slate-500 truncate max-w-[230px]">
                              {r.kelompokNama}
                            </div>
                          </td>
                          <td className="px-3 py-2 text-right font-mono tabular-nums text-slate-600 whitespace-nowrap">
                            {formatSignedPct(r.infMom, 2)}
                          </td>
                          <td className="px-3 py-2 text-right font-mono tabular-nums whitespace-nowrap">
                            <span
                              className={`inline-block rounded px-1.5 py-0.5 font-semibold ${
                                filter.indicator === 'MOM'
                                  ? 'text-rose-600 bg-rose-50'
                                  : 'text-slate-700'
                              }`}
                            >
                              {formatAndil(r.andilMom, 4)}
                            </span>
                          </td>
                          <td className="px-3 py-2 text-right font-mono tabular-nums text-slate-600 whitespace-nowrap">
                            {formatSignedPct(r.infYoy, 2)}
                          </td>
                          <td className="px-3 py-2 text-right font-mono tabular-nums whitespace-nowrap">
                            <span
                              className={`inline-block rounded px-1.5 py-0.5 font-semibold ${
                                filter.indicator === 'YOY'
                                  ? 'text-rose-600 bg-rose-50'
                                  : 'text-slate-700'
                              }`}
                            >
                              {formatAndil(r.andilYoy, 4)}
                            </span>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Pendorong Deflasi (-) */}
            <div className="min-w-0">
              <div className="bg-emerald-50/70 border-b border-slate-200 px-4 py-2 text-xs font-bold text-emerald-700">
                Penahan Inflasi / Deflasi (Andil Negatif -)
              </div>
              <div className="overflow-x-auto max-h-[540px]">
                <table className="min-w-full text-xs border-collapse">
                  <thead className="bg-slate-50 text-slate-600 sticky top-0 z-10 border-b border-slate-200">
                    <tr>
                      <th className="px-3 py-2.5 text-center font-semibold w-10">#</th>
                      <th className="px-3 py-2.5 text-left font-semibold">Komoditas</th>
                      <th className="px-3 py-2.5 text-right font-semibold whitespace-nowrap">Inf MtM</th>
                      <th className="px-3 py-2.5 text-right font-semibold whitespace-nowrap">Andil MtM</th>
                      <th className="px-3 py-2.5 text-right font-semibold whitespace-nowrap">Inf YoY</th>
                      <th className="px-3 py-2.5 text-right font-semibold whitespace-nowrap">Andil YoY</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredDefDrivers.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="px-4 py-8 text-center text-slate-500">
                          Tidak ada komoditas pendorong deflasi pada periode ini.
                        </td>
                      </tr>
                    ) : (
                      filteredDefDrivers.map((r, idx) => (
                        <tr key={`def-${r.kodeKomoditas}`} className="hover:bg-slate-50/80">
                          <td className="px-3 py-2 text-center font-mono text-slate-400 tabular-nums">
                            {idx + 1}
                          </td>
                          <td className="px-3 py-2">
                            <div className="font-semibold text-slate-900">{r.namaKomoditas}</div>
                            <div className="text-[11px] text-slate-500 truncate max-w-[230px]">
                              {r.kelompokNama}
                            </div>
                          </td>
                          <td className="px-3 py-2 text-right font-mono tabular-nums text-slate-600 whitespace-nowrap">
                            {formatSignedPct(r.infMom, 2)}
                          </td>
                          <td className="px-3 py-2 text-right font-mono tabular-nums whitespace-nowrap">
                            <span
                              className={`inline-block rounded px-1.5 py-0.5 font-semibold ${
                                filter.indicator === 'MOM'
                                  ? 'text-emerald-600 bg-emerald-50'
                                  : 'text-slate-700'
                              }`}
                            >
                              {formatAndil(r.andilMom, 4)}
                            </span>
                          </td>
                          <td className="px-3 py-2 text-right font-mono tabular-nums text-slate-600 whitespace-nowrap">
                            {formatSignedPct(r.infYoy, 2)}
                          </td>
                          <td className="px-3 py-2 text-right font-mono tabular-nums whitespace-nowrap">
                            <span
                              className={`inline-block rounded px-1.5 py-0.5 font-semibold ${
                                filter.indicator === 'YOY'
                                  ? 'text-emerald-600 bg-emerald-50'
                                  : 'text-slate-700'
                              }`}
                            >
                              {formatAndil(r.andilYoy, 4)}
                            </span>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* Sub-Tab 2: Andil Kelompok Pengeluaran */}
      {activeSubTab === 'kelompok' && (
        <section className="bg-white border border-slate-200 rounded-xl shadow-xs overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-3.5">
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                Andil &amp; Inflasi per Kelompok Pengeluaran — {activeRegionLabel}
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                {periodLabel} · 11 Kelompok Pengeluaran COICOP
              </p>
            </div>
            <button
              type="button"
              onClick={handleExportKelompok}
              className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-bold text-white hover:bg-slate-800 whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Export Excel (.xlsx)</span>
            </button>
          </div>

          <div className="overflow-x-auto max-h-[600px]">
            <table className="min-w-full text-xs border-collapse">
              <thead className="bg-slate-50 text-slate-700 sticky top-0 z-20 border-b border-slate-200">
                <tr>
                  <th
                    rowSpan={2}
                    className="sticky left-0 z-30 bg-slate-50 px-3 py-2.5 text-left font-semibold border-r border-slate-200 w-14"
                  >
                    Kode
                  </th>
                  <th
                    rowSpan={2}
                    className="sticky left-14 z-30 bg-slate-50 px-3 py-2.5 text-left font-semibold border-r border-slate-200 min-w-[240px]"
                  >
                    Kelompok Pengeluaran
                  </th>
                  <th
                    colSpan={4}
                    className={`px-3 py-1.5 text-center font-bold border-r border-b border-slate-200 ${
                      filter.indicator === 'MOM' ? 'bg-slate-200/70 text-slate-900' : 'bg-slate-100 text-slate-600'
                    }`}
                  >
                    Bulan ke Bulan (MtM)
                  </th>
                  <th
                    colSpan={4}
                    className={`px-3 py-1.5 text-center font-bold border-b border-slate-200 ${
                      filter.indicator === 'YOY' ? 'bg-slate-200/70 text-slate-900' : 'bg-slate-100 text-slate-600'
                    }`}
                  >
                    Tahun ke Tahun (YoY)
                  </th>
                </tr>
                <tr>
                  <th className="px-3 py-1.5 text-right font-semibold whitespace-nowrap bg-slate-50">Inflasi (%)</th>
                  <th className="px-3 py-1.5 text-right font-semibold whitespace-nowrap text-rose-600 bg-slate-50">Andil (+)</th>
                  <th className="px-3 py-1.5 text-right font-semibold whitespace-nowrap text-emerald-600 bg-slate-50">Andil (-)</th>
                  <th className="px-3 py-1.5 text-right font-semibold whitespace-nowrap border-r border-slate-200 bg-slate-50">Andil Neto</th>
                  <th className="px-3 py-1.5 text-right font-semibold whitespace-nowrap bg-slate-50">Inflasi (%)</th>
                  <th className="px-3 py-1.5 text-right font-semibold whitespace-nowrap text-rose-600 bg-slate-50">Andil (+)</th>
                  <th className="px-3 py-1.5 text-right font-semibold whitespace-nowrap text-emerald-600 bg-slate-50">Andil (-)</th>
                  <th className="px-3 py-1.5 text-right font-semibold whitespace-nowrap bg-slate-50">Andil Neto</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {kelompokData.umum && (
                  <tr className="bg-slate-50 font-bold text-slate-900 border-b border-slate-200">
                    <td className="sticky left-0 z-10 bg-slate-50 px-3 py-2.5 font-mono border-r border-slate-200">0</td>
                    <td className="sticky left-14 z-10 bg-slate-50 px-3 py-2.5 border-r border-slate-200">UMUM (TOTAL)</td>
                    <td className="px-3 py-2.5 text-right font-mono tabular-nums">{formatSignedPct(kelompokData.umum.infMom, 2)}</td>
                    <td className="px-3 py-2.5 text-right font-mono tabular-nums text-rose-600">{formatAndil(kelompokData.umum.andilPosMom, 4)}</td>
                    <td className="px-3 py-2.5 text-right font-mono tabular-nums text-emerald-600">{formatAndil(kelompokData.umum.andilNegMom, 4)}</td>
                    <td className="px-3 py-2.5 text-right font-mono tabular-nums border-r border-slate-200">{formatAndil(kelompokData.umum.andilNetoMom, 4)}</td>
                    <td className="px-3 py-2.5 text-right font-mono tabular-nums">{formatSignedPct(kelompokData.umum.infYoy, 2)}</td>
                    <td className="px-3 py-2.5 text-right font-mono tabular-nums text-rose-600">{formatAndil(kelompokData.umum.andilPosYoy, 4)}</td>
                    <td className="px-3 py-2.5 text-right font-mono tabular-nums text-emerald-600">{formatAndil(kelompokData.umum.andilNegYoy, 4)}</td>
                    <td className="px-3 py-2.5 text-right font-mono tabular-nums">{formatAndil(kelompokData.umum.andilNetoYoy, 4)}</td>
                  </tr>
                )}
                {kelompokData.rows.map((r) => (
                  <tr key={`kel-${r.kelompokKode}`} className="hover:bg-slate-50/80">
                    <td className="sticky left-0 z-10 bg-white px-3 py-2.5 font-mono text-slate-500 border-r border-slate-100">
                      {r.kelompokKode}
                    </td>
                    <td className="sticky left-14 z-10 bg-white px-3 py-2.5 font-semibold text-slate-900 border-r border-slate-100">
                      {r.kelompokNama}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                      {formatSignedPct(r.infMom, 2)}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono tabular-nums text-rose-600 whitespace-nowrap">
                      {formatAndil(r.andilPosMom, 4)}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono tabular-nums text-emerald-600 whitespace-nowrap">
                      {formatAndil(r.andilNegMom, 4)}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono tabular-nums border-r border-slate-100 whitespace-nowrap">
                      <span className={`inline-block rounded px-1.5 py-0.5 font-bold ${valueBadgeClass(r.andilNetoMom)}`}>
                        {formatAndil(r.andilNetoMom, 4)}
                      </span>
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                      {formatSignedPct(r.infYoy, 2)}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono tabular-nums text-rose-600 whitespace-nowrap">
                      {formatAndil(r.andilPosYoy, 4)}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono tabular-nums text-emerald-600 whitespace-nowrap">
                      {formatAndil(r.andilNegYoy, 4)}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono tabular-nums whitespace-nowrap">
                      <span className={`inline-block rounded px-1.5 py-0.5 font-bold ${valueBadgeClass(r.andilNetoYoy)}`}>
                        {formatAndil(r.andilNetoYoy, 4)}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Sub-Tab 3: Inflasi Umum Kab/Kota */}
      {activeSubTab === 'kabkota' && (
        <section className="bg-white border border-slate-200 rounded-xl shadow-xs overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-3.5">
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                Inflasi Umum Kabupaten/Kota se-Kalimantan Barat
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                {periodLabel} · {sortedKabKotaRows.length} Kab/Kota IHK · Pembanding Prov. Kalimantan Barat (6100)
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="h-3.5 w-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={kabSearch}
                  onChange={(e) => setKabSearch(e.target.value)}
                  placeholder="Cari Kab/Kota..."
                  className="rounded-lg border border-slate-200 bg-slate-50 pl-8 pr-2.5 py-1.5 text-xs text-slate-900 w-44 focus:border-slate-900 focus:bg-white focus:outline-none"
                />
              </div>
              <button
                type="button"
                onClick={handleExportKabKota}
                className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-bold text-white hover:bg-slate-800 whitespace-nowrap"
              >
                <Download className="h-3.5 w-3.5" />
                <span>Export Excel (.xlsx)</span>
              </button>
            </div>
          </div>

          <div className="overflow-x-auto max-h-[560px]">
            <table className="min-w-full text-xs border-collapse">
              <thead className="bg-slate-50 text-slate-700 sticky top-0 z-10 border-b border-slate-200">
                <tr>
                  <th className="px-3 py-2.5 text-center font-semibold w-12">No</th>
                  <th className="px-3 py-2.5 text-left font-semibold">
                    <button type="button" onClick={() => handleSort('kodeKota')} className="inline-flex items-center gap-1 hover:text-slate-900">
                      <span>Kode</span>
                      <ArrowUpDown className="h-3 w-3" />
                    </button>
                  </th>
                  <th className="px-3 py-2.5 text-left font-semibold">
                    <button type="button" onClick={() => handleSort('namaKota')} className="inline-flex items-center gap-1 hover:text-slate-900">
                      <span>Wilayah</span>
                      <ArrowUpDown className="h-3 w-3" />
                    </button>
                  </th>
                  <th className="px-3 py-2.5 text-right font-semibold">
                    <button type="button" onClick={() => handleSort('ihk')} className="inline-flex items-center gap-1 hover:text-slate-900">
                      <span>IHK</span>
                      <ArrowUpDown className="h-3 w-3" />
                    </button>
                  </th>
                  <th className="px-3 py-2.5 text-right font-semibold">
                    <button type="button" onClick={() => handleSort('infMom')} className="inline-flex items-center gap-1 hover:text-slate-900">
                      <span>MtM (%)</span>
                      <ArrowUpDown className="h-3 w-3" />
                    </button>
                  </th>
                  <th className="px-3 py-2.5 text-right font-semibold">
                    <button type="button" onClick={() => handleSort('infYtd')} className="inline-flex items-center gap-1 hover:text-slate-900">
                      <span>YtD (%)</span>
                      <ArrowUpDown className="h-3 w-3" />
                    </button>
                  </th>
                  <th className="px-3 py-2.5 text-right font-semibold">
                    <button type="button" onClick={() => handleSort('infYoy')} className="inline-flex items-center gap-1 hover:text-slate-900">
                      <span>YoY (%)</span>
                      <ArrowUpDown className="h-3 w-3" />
                    </button>
                  </th>
                  <th className="px-3 py-2.5 text-right font-semibold whitespace-nowrap">
                    Δ vs Kalbar ({indLabel})
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {generalKabKota.refProv && (
                  <tr className="bg-slate-900 text-white font-semibold">
                    <td className="px-3 py-2.5 text-center">—</td>
                    <td className="px-3 py-2.5 font-mono">
                      {generalKabKota.refProv.kodeKota === KALBAR_PROVINCE_CODE
                        ? '6100'
                        : generalKabKota.refProv.kodeKota}
                    </td>
                    <td className="px-3 py-2.5">{generalKabKota.refProv.namaKota} (Provinsi)</td>
                    <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                      {formatIndex(generalKabKota.refProv.ihk, 2)}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                      {formatSignedPct(generalKabKota.refProv.infMom, 2)}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                      {formatSignedPct(generalKabKota.refProv.infYtd, 2)}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                      {formatSignedPct(generalKabKota.refProv.infYoy, 2)}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono tabular-nums text-slate-300">
                      0,00%
                    </td>
                  </tr>
                )}

                {sortedKabKotaRows.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="px-4 py-8 text-center text-slate-500">
                      Tidak ada data Kab/Kota IHK Kalimantan Barat pada {periodLabel}.
                    </td>
                  </tr>
                ) : (
                  sortedKabKotaRows.map((row, idx) => {
                    const diffProv = filter.indicator === 'MOM' ? row.diffVsProvMom : row.diffVsProvYoy;
                    return (
                      <tr key={`kk-${row.kodeKota}`} className="hover:bg-slate-50/80 text-slate-900">
                        <td className="px-3 py-2.5 text-center font-mono text-slate-400 tabular-nums">
                          {idx + 1}
                        </td>
                        <td className="px-3 py-2.5 font-mono font-semibold text-slate-700">
                          {row.kodeKota}
                        </td>
                        <td className="px-3 py-2.5 font-semibold whitespace-nowrap">
                          {row.namaKota}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                          {formatIndex(row.ihk, 2)}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                          <span className={`inline-block rounded px-1.5 py-0.5 font-semibold ${valueBadgeClass(row.infMom)}`}>
                            {formatSignedPct(row.infMom, 2)}
                          </span>
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono tabular-nums text-slate-700">
                          {formatSignedPct(row.infYtd, 2)}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                          <span className={`inline-block rounded px-1.5 py-0.5 font-semibold ${valueBadgeClass(row.infYoy)}`}>
                            {formatSignedPct(row.infYoy, 2)}
                          </span>
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono tabular-nums text-slate-700">
                          {diffProv !== null ? formatSignedPct(diffProv, 2) : '—'}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
};
