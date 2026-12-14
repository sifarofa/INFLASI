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

type SortField = 'kodeKota' | 'namaKota' | 'ihk' | 'infMom' | 'infYtd' | 'infYoy';

export const BrsTabView: React.FC<BrsTabViewProps> = ({ records, filter }) => {
  const regions = useMemo(() => getKalbarRegionsInDatabase(records), [records]);

  const defaultRegion = useMemo(() => {
    const kalbarProv = regions.find((r) => r.kodeKota === KALBAR_PROVINCE_CODE);
    return kalbarProv?.kodeKota ?? regions[0]?.kodeKota ?? '';
  }, [regions]);

  const [selectedRegion, setSelectedRegion] = useState<string>(defaultRegion);
  const activeRegion = regions.some((r) => r.kodeKota === selectedRegion)
    ? selectedRegion
    : defaultRegion;

  const [commodityLimit, setCommodityLimit] = useState<'10' | '20' | 'ALL'>('10');
  const [commoditySearch, setCommoditySearch] = useState('');

  const [kabSearch, setKabSearch] = useState('');
  const [sortField, setSortField] = useState<SortField>('infYoy');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');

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
  const periodLabel = formatFullBulanTahun(filter.tahun, filter.bulan);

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
      title: `BRS — ANDIL KOMODITAS INFLASI & DEFLASI (${activeRegionMeta?.namaKota ?? activeRegion})`,
      subtitle: `Periode: ${periodLabel} · Urutan berdasarkan Andil ${filter.indicator === 'MOM' ? 'MtM' : 'YoY'}`,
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
      title: `BRS — ANDIL & INFLASI PER KELOMPOK PENGELUARAN (${activeRegionMeta?.namaKota ?? activeRegion})`,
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
        p.kodeKota,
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
        `Selisih vs Kalbar (${filter.indicator === 'MOM' ? 'MtM' : 'YoY'})`,
      ],
      rows: exportRows,
    });
  };

  return (
    <div className="space-y-6">
      {/* BRS Region Selector & KPI Summary Strip */}
      <div className="rounded-lg border border-slate-200 bg-white p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-slate-900">
              Ringkasan Angka Berita Resmi Statistik (BRS) — {periodLabel}
            </h3>
            <p className="text-xs text-slate-500">
              Pilih wilayah fokus di Kalimantan Barat (Provinsi atau Kabupaten/Kota IHK) untuk meninjau andil komoditas dan kelompok pengeluaran.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <label htmlFor="brs-region" className="text-xs font-semibold text-slate-600 whitespace-nowrap">
              Wilayah BRS:
            </label>
            <select
              id="brs-region"
              value={activeRegion}
              onChange={(e) => setSelectedRegion(e.target.value)}
              className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-slate-900 focus:border-slate-900 focus:outline-none max-w-xs"
            >
              {regions.map((r) => (
                <option key={r.kodeKota} value={r.kodeKota}>
                  {r.kodeKota} — {r.namaKota} ({r.regionLevel === 'PROVINSI' ? 'Provinsi' : 'Kab/Kota Kalbar'})
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* 4-Column KPI Strip */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 pt-1">
          <div className="rounded-md border border-slate-200 bg-slate-50/70 px-3.5 py-2.5">
            <div className="text-[11px] font-semibold text-slate-500">IHK (2022=100)</div>
            <div className="mt-1 text-lg font-extrabold font-mono tabular-nums text-slate-900">
              {brsSummary.umum ? formatIndex(brsSummary.umum.ihk, 2) : '—'}
            </div>
          </div>
          <div
            className={`rounded-md border px-3.5 py-2.5 ${
              filter.indicator === 'MOM'
                ? 'border-sky-300 bg-sky-50/50'
                : 'border-slate-200 bg-slate-50/70'
            }`}
          >
            <div className="text-[11px] font-semibold text-slate-500">Inflasi MtM (Bulan ke Bulan)</div>
            <div
              className={`mt-1 text-lg font-extrabold font-mono tabular-nums ${
                (brsSummary.umum?.infMom ?? 0) > 0
                  ? 'text-rose-700'
                  : (brsSummary.umum?.infMom ?? 0) < 0
                  ? 'text-emerald-700'
                  : 'text-slate-900'
              }`}
            >
              {brsSummary.umum ? formatSignedPct(brsSummary.umum.infMom, 2) : '—'}
            </div>
          </div>
          <div className="rounded-md border border-slate-200 bg-slate-50/70 px-3.5 py-2.5">
            <div className="text-[11px] font-semibold text-slate-500">Inflasi YtD (Tahun Kalender)</div>
            <div
              className={`mt-1 text-lg font-extrabold font-mono tabular-nums ${
                (brsSummary.umum?.infYtd ?? 0) > 0
                  ? 'text-rose-700'
                  : (brsSummary.umum?.infYtd ?? 0) < 0
                  ? 'text-emerald-700'
                  : 'text-slate-900'
              }`}
            >
              {brsSummary.umum ? formatSignedPct(brsSummary.umum.infYtd, 2) : '—'}
            </div>
          </div>
          <div
            className={`rounded-md border px-3.5 py-2.5 ${
              filter.indicator === 'YOY'
                ? 'border-sky-300 bg-sky-50/50'
                : 'border-slate-200 bg-slate-50/70'
            }`}
          >
            <div className="text-[11px] font-semibold text-slate-500">Inflasi YoY (Tahun ke Tahun)</div>
            <div
              className={`mt-1 text-lg font-extrabold font-mono tabular-nums ${
                (brsSummary.umum?.infYoy ?? 0) > 0
                  ? 'text-rose-700'
                  : (brsSummary.umum?.infYoy ?? 0) < 0
                  ? 'text-emerald-700'
                  : 'text-slate-900'
              }`}
            >
              {brsSummary.umum ? formatSignedPct(brsSummary.umum.infYoy, 2) : '—'}
            </div>
          </div>
        </div>
      </div>

      {/* 1.1 Tabel Andil Komoditas YoY & MtM (Secara Total - Inflasi & Deflasi) */}
      <section className="rounded-lg border border-slate-200 bg-white">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-4 py-3">
          <div>
            <h4 className="text-sm font-bold text-slate-900">
              1. Tabel Andil Komoditas Total — Pendorong Inflasi (+) & Deflasi (-)
            </h4>
            <p className="text-xs text-slate-500">
              Diurutkan berdasarkan nilai Andil {filter.indicator === 'MOM' ? 'MtM' : 'YoY'} terbesar ·{' '}
              {brsSummary.inflationDrivers.length} komoditas inflasi · {brsSummary.deflationDrivers.length} komoditas deflasi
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
                className="rounded-md border border-slate-300 bg-white pl-8 pr-2.5 py-1.5 text-xs text-slate-900 w-44 focus:border-slate-900 focus:outline-none"
              />
            </div>
            <select
              value={commodityLimit}
              onChange={(e) => setCommodityLimit(e.target.value as '10' | '20' | 'ALL')}
              className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-800"
            >
              <option value="10">Top 10</option>
              <option value="20">Top 20</option>
              <option value="ALL">Semua Komoditas</option>
            </select>
            <button
              type="button"
              onClick={handleExportKomoditas}
              className="inline-flex items-center gap-1.5 rounded-md bg-sky-700 px-3 py-1.5 text-xs font-bold text-white hover:bg-sky-800 whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Export Excel (.xlsx)</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 xl:grid-cols-2 divide-y xl:divide-y-0 xl:divide-x divide-slate-200">
          {/* Komoditas Pendorong Inflasi (+) */}
          <div className="min-w-0">
            <div className="bg-rose-50/70 border-b border-slate-200 px-4 py-2 text-xs font-bold text-rose-900">
              Komoditas Pendorong Inflasi (Andil Positif +)
            </div>
            <div className="overflow-x-auto max-h-[460px]">
              <table className="min-w-full text-xs border-collapse">
                <thead className="bg-slate-50 text-slate-600 sticky top-0 z-10 border-b border-slate-200">
                  <tr>
                    <th className="px-2.5 py-2 text-center font-semibold w-10">#</th>
                    <th className="px-2.5 py-2 text-left font-semibold">Komoditas</th>
                    <th className="px-2.5 py-2 text-right font-semibold whitespace-nowrap">Inf MtM</th>
                    <th className="px-2.5 py-2 text-right font-semibold whitespace-nowrap">Andil MtM</th>
                    <th className="px-2.5 py-2 text-right font-semibold whitespace-nowrap">Inf YoY</th>
                    <th className="px-2.5 py-2 text-right font-semibold whitespace-nowrap">Andil YoY</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredInfDrivers.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-4 py-6 text-center text-slate-500">
                        Tidak ada komoditas pendorong inflasi pada periode ini.
                      </td>
                    </tr>
                  ) : (
                    filteredInfDrivers.map((r, idx) => (
                      <tr key={`inf-${r.kodeKomoditas}`} className="hover:bg-slate-50">
                        <td className="px-2.5 py-2 text-center font-mono text-slate-500 tabular-nums">
                          {idx + 1}
                        </td>
                        <td className="px-2.5 py-2">
                          <div className="font-semibold text-slate-900">{r.namaKomoditas}</div>
                          <div className="text-[11px] text-slate-500 truncate max-w-[230px]">
                            {r.kelompokNama}
                          </div>
                        </td>
                        <td className="px-2.5 py-2 text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                          {formatSignedPct(r.infMom, 2)}
                        </td>
                        <td
                          className={`px-2.5 py-2 text-right font-mono tabular-nums whitespace-nowrap ${
                            filter.indicator === 'MOM'
                              ? 'font-bold text-rose-700 bg-rose-50/40'
                              : 'text-slate-700'
                          }`}
                        >
                          {formatAndil(r.andilMom, 4)}
                        </td>
                        <td className="px-2.5 py-2 text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                          {formatSignedPct(r.infYoy, 2)}
                        </td>
                        <td
                          className={`px-2.5 py-2 text-right font-mono tabular-nums whitespace-nowrap ${
                            filter.indicator === 'YOY'
                              ? 'font-bold text-rose-700 bg-rose-50/40'
                              : 'text-slate-700'
                          }`}
                        >
                          {formatAndil(r.andilYoy, 4)}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Komoditas Pendorong Deflasi (-) */}
          <div className="min-w-0">
            <div className="bg-emerald-50/70 border-b border-slate-200 px-4 py-2 text-xs font-bold text-emerald-900">
              Komoditas Pendorong Deflasi (Andil Negatif -)
            </div>
            <div className="overflow-x-auto max-h-[460px]">
              <table className="min-w-full text-xs border-collapse">
                <thead className="bg-slate-50 text-slate-600 sticky top-0 z-10 border-b border-slate-200">
                  <tr>
                    <th className="px-2.5 py-2 text-center font-semibold w-10">#</th>
                    <th className="px-2.5 py-2 text-left font-semibold">Komoditas</th>
                    <th className="px-2.5 py-2 text-right font-semibold whitespace-nowrap">Inf MtM</th>
                    <th className="px-2.5 py-2 text-right font-semibold whitespace-nowrap">Andil MtM</th>
                    <th className="px-2.5 py-2 text-right font-semibold whitespace-nowrap">Inf YoY</th>
                    <th className="px-2.5 py-2 text-right font-semibold whitespace-nowrap">Andil YoY</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredDefDrivers.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-4 py-6 text-center text-slate-500">
                        Tidak ada komoditas pendorong deflasi pada periode ini.
                      </td>
                    </tr>
                  ) : (
                    filteredDefDrivers.map((r, idx) => (
                      <tr key={`def-${r.kodeKomoditas}`} className="hover:bg-slate-50">
                        <td className="px-2.5 py-2 text-center font-mono text-slate-500 tabular-nums">
                          {idx + 1}
                        </td>
                        <td className="px-2.5 py-2">
                          <div className="font-semibold text-slate-900">{r.namaKomoditas}</div>
                          <div className="text-[11px] text-slate-500 truncate max-w-[230px]">
                            {r.kelompokNama}
                          </div>
                        </td>
                        <td className="px-2.5 py-2 text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                          {formatSignedPct(r.infMom, 2)}
                        </td>
                        <td
                          className={`px-2.5 py-2 text-right font-mono tabular-nums whitespace-nowrap ${
                            filter.indicator === 'MOM'
                              ? 'font-bold text-emerald-700 bg-emerald-50/40'
                              : 'text-slate-700'
                          }`}
                        >
                          {formatAndil(r.andilMom, 4)}
                        </td>
                        <td className="px-2.5 py-2 text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                          {formatSignedPct(r.infYoy, 2)}
                        </td>
                        <td
                          className={`px-2.5 py-2 text-right font-mono tabular-nums whitespace-nowrap ${
                            filter.indicator === 'YOY'
                              ? 'font-bold text-emerald-700 bg-emerald-50/40'
                              : 'text-slate-700'
                          }`}
                        >
                          {formatAndil(r.andilYoy, 4)}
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

      {/* 1.2 Tabel Andil YoY & MtM per Kelompok Pengeluaran */}
      <section className="rounded-lg border border-slate-200 bg-white">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-4 py-3">
          <div>
            <h4 className="text-sm font-bold text-slate-900">
              2. Tabel Andil MtM & YoY per Kelompok Pengeluaran (Rincian Inflasi + & Deflasi -)
            </h4>
            <p className="text-xs text-slate-500">
              Rekapitulasi 11 Kelompok Pengeluaran: Andil Penyumbang Inflasi (+), Andil Penyumbang Deflasi (-), Andil Neto, dan Tingkat Inflasi Kelompok (%).
            </p>
          </div>
          <button
            type="button"
            onClick={handleExportKelompok}
            className="inline-flex items-center gap-1.5 rounded-md bg-sky-700 px-3 py-1.5 text-xs font-bold text-white hover:bg-sky-800 whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Export Excel (.xlsx)</span>
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="min-w-full text-xs border-collapse">
            <thead className="bg-slate-50 text-slate-700 border-b border-slate-200">
              <tr>
                <th rowSpan={2} className="px-3 py-2 text-left font-semibold border-r border-slate-200 w-14">
                  Kode
                </th>
                <th rowSpan={2} className="px-3 py-2 text-left font-semibold border-r border-slate-200">
                  Kelompok Pengeluaran
                </th>
                <th
                  colSpan={4}
                  className={`px-3 py-1.5 text-center font-bold border-r border-b border-slate-200 ${
                    filter.indicator === 'MOM' ? 'bg-sky-100/70 text-sky-900' : 'bg-slate-100 text-slate-700'
                  }`}
                >
                  Bulan ke Bulan (MtM)
                </th>
                <th
                  colSpan={4}
                  className={`px-3 py-1.5 text-center font-bold border-b border-slate-200 ${
                    filter.indicator === 'YOY' ? 'bg-sky-100/70 text-sky-900' : 'bg-slate-100 text-slate-700'
                  }`}
                >
                  Tahun ke Tahun (YoY)
                </th>
              </tr>
              <tr>
                <th className="px-2.5 py-1.5 text-right font-semibold whitespace-nowrap">Inflasi (%)</th>
                <th className="px-2.5 py-1.5 text-right font-semibold whitespace-nowrap text-rose-800">Andil (+)</th>
                <th className="px-2.5 py-1.5 text-right font-semibold whitespace-nowrap text-emerald-800">Andil (-)</th>
                <th className="px-2.5 py-1.5 text-right font-semibold whitespace-nowrap border-r border-slate-200">Andil Neto</th>
                <th className="px-2.5 py-1.5 text-right font-semibold whitespace-nowrap">Inflasi (%)</th>
                <th className="px-2.5 py-1.5 text-right font-semibold whitespace-nowrap text-rose-800">Andil (+)</th>
                <th className="px-2.5 py-1.5 text-right font-semibold whitespace-nowrap text-emerald-800">Andil (-)</th>
                <th className="px-2.5 py-1.5 text-right font-semibold whitespace-nowrap">Andil Neto</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {kelompokData.umum && (
                <tr className="bg-slate-100/80 font-bold text-slate-900 border-b border-slate-200">
                  <td className="px-3 py-2 font-mono border-r border-slate-200">0</td>
                  <td className="px-3 py-2 border-r border-slate-200">UMUM (TOTAL)</td>
                  <td className="px-2.5 py-2 text-right font-mono tabular-nums">{formatSignedPct(kelompokData.umum.infMom, 2)}</td>
                  <td className="px-2.5 py-2 text-right font-mono tabular-nums text-rose-700">{formatAndil(kelompokData.umum.andilPosMom, 4)}</td>
                  <td className="px-2.5 py-2 text-right font-mono tabular-nums text-emerald-700">{formatAndil(kelompokData.umum.andilNegMom, 4)}</td>
                  <td className="px-2.5 py-2 text-right font-mono tabular-nums border-r border-slate-200">{formatAndil(kelompokData.umum.andilNetoMom, 4)}</td>
                  <td className="px-2.5 py-2 text-right font-mono tabular-nums">{formatSignedPct(kelompokData.umum.infYoy, 2)}</td>
                  <td className="px-2.5 py-2 text-right font-mono tabular-nums text-rose-700">{formatAndil(kelompokData.umum.andilPosYoy, 4)}</td>
                  <td className="px-2.5 py-2 text-right font-mono tabular-nums text-emerald-700">{formatAndil(kelompokData.umum.andilNegYoy, 4)}</td>
                  <td className="px-2.5 py-2 text-right font-mono tabular-nums">{formatAndil(kelompokData.umum.andilNetoYoy, 4)}</td>
                </tr>
              )}
              {kelompokData.rows.map((r) => (
                <tr key={`kel-${r.kelompokKode}`} className="hover:bg-slate-50">
                  <td className="px-3 py-2 font-mono text-slate-600 border-r border-slate-100">{r.kelompokKode}</td>
                  <td className="px-3 py-2 font-semibold text-slate-900 border-r border-slate-100">{r.kelompokNama}</td>
                  <td className="px-2.5 py-2 text-right font-mono tabular-nums text-slate-800 whitespace-nowrap">{formatSignedPct(r.infMom, 2)}</td>
                  <td className="px-2.5 py-2 text-right font-mono tabular-nums text-rose-700 whitespace-nowrap">{formatAndil(r.andilPosMom, 4)}</td>
                  <td className="px-2.5 py-2 text-right font-mono tabular-nums text-emerald-700 whitespace-nowrap">{formatAndil(r.andilNegMom, 4)}</td>
                  <td className="px-2.5 py-2 text-right font-mono tabular-nums font-bold text-slate-900 border-r border-slate-100 whitespace-nowrap">{formatAndil(r.andilNetoMom, 4)}</td>
                  <td className="px-2.5 py-2 text-right font-mono tabular-nums text-slate-800 whitespace-nowrap">{formatSignedPct(r.infYoy, 2)}</td>
                  <td className="px-2.5 py-2 text-right font-mono tabular-nums text-rose-700 whitespace-nowrap">{formatAndil(r.andilPosYoy, 4)}</td>
                  <td className="px-2.5 py-2 text-right font-mono tabular-nums text-emerald-700 whitespace-nowrap">{formatAndil(r.andilNegYoy, 4)}</td>
                  <td className="px-2.5 py-2 text-right font-mono tabular-nums font-bold text-slate-900 whitespace-nowrap">{formatAndil(r.andilNetoYoy, 4)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* 1.3 Tabel Inflasi Umum Kabupaten/Kota se-Kalimantan Barat */}
      <section className="rounded-lg border border-slate-200 bg-white">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-4 py-3">
          <div>
            <h4 className="text-sm font-bold text-slate-900">
              3. Tabel Inflasi Umum Kabupaten/Kota IHK se-Kalimantan Barat & Pembanding Provinsi
            </h4>
            <p className="text-xs text-slate-500">
              Menampilkan {sortedKabKotaRows.length} Kab/Kota IHK di Kalimantan Barat pada {periodLabel} beserta angka Provinsi Kalimantan Barat.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="h-3.5 w-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={kabSearch}
                onChange={(e) => setKabSearch(e.target.value)}
                placeholder="Cari Kab/Kota Kalbar..."
                className="rounded-md border border-slate-300 bg-white pl-8 pr-2.5 py-1.5 text-xs text-slate-900 w-48 focus:border-slate-900 focus:outline-none"
              />
            </div>
            <button
              type="button"
              onClick={handleExportKabKota}
              className="inline-flex items-center gap-1.5 rounded-md bg-sky-700 px-3 py-1.5 text-xs font-bold text-white hover:bg-sky-800 whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Export Excel (.xlsx)</span>
            </button>
          </div>
        </div>

        <div className="overflow-x-auto max-h-[520px]">
          <table className="min-w-full text-xs border-collapse">
            <thead className="bg-slate-50 text-slate-700 sticky top-0 z-10 border-b border-slate-200">
              <tr>
                <th className="px-3 py-2 text-center font-semibold w-12">No</th>
                <th className="px-3 py-2 text-left font-semibold">
                  <button type="button" onClick={() => handleSort('kodeKota')} className="inline-flex items-center gap-1 hover:text-slate-900">
                    <span>Kode</span>
                    <ArrowUpDown className="h-3 w-3" />
                  </button>
                </th>
                <th className="px-3 py-2 text-left font-semibold">
                  <button type="button" onClick={() => handleSort('namaKota')} className="inline-flex items-center gap-1 hover:text-slate-900">
                    <span>Kabupaten / Kota</span>
                    <ArrowUpDown className="h-3 w-3" />
                  </button>
                </th>
                <th className="px-3 py-2 text-left font-semibold">Provinsi</th>
                <th className="px-3 py-2 text-right font-semibold">
                  <button type="button" onClick={() => handleSort('ihk')} className="inline-flex items-center gap-1 hover:text-slate-900">
                    <span>IHK</span>
                    <ArrowUpDown className="h-3 w-3" />
                  </button>
                </th>
                <th className="px-3 py-2 text-right font-semibold">
                  <button type="button" onClick={() => handleSort('infMom')} className="inline-flex items-center gap-1 hover:text-slate-900">
                    <span>MtM (%)</span>
                    <ArrowUpDown className="h-3 w-3" />
                  </button>
                </th>
                <th className="px-3 py-2 text-right font-semibold">
                  <button type="button" onClick={() => handleSort('infYtd')} className="inline-flex items-center gap-1 hover:text-slate-900">
                    <span>YtD (%)</span>
                    <ArrowUpDown className="h-3 w-3" />
                  </button>
                </th>
                <th className="px-3 py-2 text-right font-semibold">
                  <button type="button" onClick={() => handleSort('infYoy')} className="inline-flex items-center gap-1 hover:text-slate-900">
                    <span>YoY (%)</span>
                    <ArrowUpDown className="h-3 w-3" />
                  </button>
                </th>
                <th className="px-3 py-2 text-right font-semibold whitespace-nowrap">
                  Δ vs Kalbar ({filter.indicator === 'MOM' ? 'MtM' : 'YoY'})
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {/* Pembanding Provinsi Kalbar */}
              {generalKabKota.refProv && (
                <tr className="bg-sky-900 text-white font-semibold">
                  <td className="px-3 py-2 text-center">—</td>
                  <td className="px-3 py-2 font-mono">{generalKabKota.refProv.kodeKota}</td>
                  <td className="px-3 py-2">{generalKabKota.refProv.namaKota} (Pembanding Provinsi)</td>
                  <td className="px-3 py-2 text-sky-200">{generalKabKota.refProv.provinsiNama}</td>
                  <td className="px-3 py-2 text-right font-mono tabular-nums">{formatIndex(generalKabKota.refProv.ihk, 2)}</td>
                  <td className="px-3 py-2 text-right font-mono tabular-nums">{formatSignedPct(generalKabKota.refProv.infMom, 2)}</td>
                  <td className="px-3 py-2 text-right font-mono tabular-nums">{formatSignedPct(generalKabKota.refProv.infYtd, 2)}</td>
                  <td className="px-3 py-2 text-right font-mono tabular-nums">{formatSignedPct(generalKabKota.refProv.infYoy, 2)}</td>
                  <td className="px-3 py-2 text-right font-mono tabular-nums text-sky-200">0,00%</td>
                </tr>
              )}

              {sortedKabKotaRows.length === 0 ? (
                <tr>
                  <td colSpan={9} className="px-4 py-8 text-center text-slate-500">
                    Tidak ada data Kab/Kota IHK Kalimantan Barat untuk filter ini pada {periodLabel}.
                  </td>
                </tr>
              ) : (
                sortedKabKotaRows.map((row, idx) => {
                  const diffProv = filter.indicator === 'MOM' ? row.diffVsProvMom : row.diffVsProvYoy;
                  return (
                    <tr
                      key={`kk-${row.kodeKota}`}
                      className="bg-sky-50/40 hover:bg-sky-50/80 font-semibold text-slate-900"
                    >
                      <td className="px-3 py-2 text-center font-mono text-slate-500 tabular-nums">
                        {idx + 1}
                      </td>
                      <td className="px-3 py-2 font-mono">{row.kodeKota}</td>
                      <td className="px-3 py-2 whitespace-nowrap">{row.namaKota}</td>
                      <td className="px-3 py-2 text-slate-600 whitespace-nowrap">{row.provinsiNama}</td>
                      <td className="px-3 py-2 text-right font-mono tabular-nums">{formatIndex(row.ihk, 2)}</td>
                      <td
                        className={`px-3 py-2 text-right font-mono tabular-nums ${
                          row.infMom > 0 ? 'text-rose-700' : row.infMom < 0 ? 'text-emerald-700' : ''
                        }`}
                      >
                        {formatSignedPct(row.infMom, 2)}
                      </td>
                      <td className="px-3 py-2 text-right font-mono tabular-nums">{formatSignedPct(row.infYtd, 2)}</td>
                      <td
                        className={`px-3 py-2 text-right font-mono tabular-nums ${
                          row.infYoy > 0 ? 'text-rose-700' : row.infYoy < 0 ? 'text-emerald-700' : ''
                        }`}
                      >
                        {formatSignedPct(row.infYoy, 2)}
                      </td>
                      <td className="px-3 py-2 text-right font-mono tabular-nums text-slate-700">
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
    </div>
  );
};
