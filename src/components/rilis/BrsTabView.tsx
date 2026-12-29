import React, { useEffect, useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, ArrowUpDown, Download } from 'lucide-react';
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
import { type TableSortDirection, useTableSort } from '../../hooks/useTableSort';
import { CompactToolbar } from '../ui/CompactToolbar';
import { useRilisAppearance } from './RilisAppearanceContext';

interface BrsTabViewProps {
  records: RilisInflasiRecord[];
  filter: GlobalRilisFilter;
}

type BrsSubTab = 'komoditas' | 'kelompok' | 'kabkota';
type SortField = 'kodeKota' | 'namaKota' | 'ihk' | 'infMom' | 'infYtd' | 'infYoy';
type CommoditySortField = 'namaKomoditas' | 'infMom' | 'andilMom' | 'infYoy' | 'andilYoy';

const INF_ASC_KEYS: CommoditySortField[] = ['namaKomoditas'];
const DEF_ASC_KEYS: CommoditySortField[] = [
  'namaKomoditas',
  'infMom',
  'andilMom',
  'infYoy',
  'andilYoy',
];

function sortCommodityDrivers(
  rows: RilisInflasiRecord[],
  sortKey: CommoditySortField,
  sortDir: TableSortDirection
): RilisInflasiRecord[] {
  return [...rows].sort((a, b) => {
    if (sortKey === 'namaKomoditas') {
      const cmp = a.namaKomoditas.localeCompare(b.namaKomoditas, 'id');
      return sortDir === 'asc' ? cmp : -cmp;
    }
    const va = a[sortKey];
    const vb = b[sortKey];
    const diff = sortDir === 'desc' ? vb - va : va - vb;
    if (Math.abs(diff) > 1e-12) return diff;
    return a.namaKomoditas.localeCompare(b.namaKomoditas, 'id');
  });
}

function getCommoditySortLabel(key: CommoditySortField): string {
  switch (key) {
    case 'namaKomoditas':
      return 'Komoditas';
    case 'infMom':
      return 'Inf MtM';
    case 'andilMom':
      return 'Andil MtM';
    case 'infYoy':
      return 'Inf YoY';
    case 'andilYoy':
      return 'Andil YoY';
  }
}

function valueTextClass(val: number): string {
  if (val > 1e-6) return 'text-rose-700 font-semibold';
  if (val < -1e-6) return 'text-emerald-700 font-semibold';
  return 'text-slate-600';
}

export const BrsTabView: React.FC<BrsTabViewProps> = ({ records, filter }) => {
  const { config } = useRilisAppearance();
  const [activeSubTab, setActiveSubTab] = useState<BrsSubTab>('komoditas');
  const [selectedKelompok, setSelectedKelompok] = useState<string>('ALL');
  const [commodityLimit, setCommodityLimit] = useState<'5' | '10' | '20' | '50' | 'ALL'>('10');
  const [commoditySearch, setCommoditySearch] = useState('');
  const [kabSearch, setKabSearch] = useState('');

  const defaultCommoditySortKey: CommoditySortField =
    filter.indicator === 'MOM' ? 'andilMom' : 'andilYoy';

  const infSort = useTableSort<CommoditySortField>({
    initialKey: defaultCommoditySortKey,
    initialDir: 'desc',
    ascByDefaultKeys: INF_ASC_KEYS,
  });

  const defSort = useTableSort<CommoditySortField>({
    initialKey: defaultCommoditySortKey,
    initialDir: 'asc',
    ascByDefaultKeys: DEF_ASC_KEYS,
  });

  const { setSort: setInfSort } = infSort;
  const { setSort: setDefSort } = defSort;

  useEffect(() => {
    const key: CommoditySortField = filter.indicator === 'MOM' ? 'andilMom' : 'andilYoy';
    setInfSort(key, 'desc');
    setDefSort(key, 'asc');
  }, [filter.indicator, setInfSort, setDefSort]);

  const kabSort = useTableSort<SortField>({
    initialKey: 'infYoy',
    initialDir: 'desc',
    ascByDefaultKeys: ['kodeKota', 'namaKota'],
  });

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

  const kelompokOptions = useMemo(() => {
    const counts = new Map<string, number>();
    const fallbackNames = new Map<string, string>();
    for (const r of brsSummary.inflationDrivers) {
      if (!r.kelompokKode) continue;
      counts.set(r.kelompokKode, (counts.get(r.kelompokKode) ?? 0) + 1);
      if (!fallbackNames.has(r.kelompokKode)) fallbackNames.set(r.kelompokKode, r.kelompokNama);
    }
    for (const r of brsSummary.deflationDrivers) {
      if (!r.kelompokKode) continue;
      counts.set(r.kelompokKode, (counts.get(r.kelompokKode) ?? 0) + 1);
      if (!fallbackNames.has(r.kelompokKode)) fallbackNames.set(r.kelompokKode, r.kelompokNama);
    }

    const seen = new Set<string>();
    const list: Array<{ kelompokKode: string; kelompokNama: string; count: number }> = [];
    for (const k of kelompokData.rows) {
      seen.add(k.kelompokKode);
      list.push({
        kelompokKode: k.kelompokKode,
        kelompokNama: k.kelompokNama,
        count: counts.get(k.kelompokKode) ?? 0,
      });
    }
    for (const [kode, count] of counts.entries()) {
      if (!seen.has(kode)) {
        list.push({
          kelompokKode: kode,
          kelompokNama: fallbackNames.get(kode) ?? `Kelompok ${kode}`,
          count,
        });
      }
    }
    return list.sort((a, b) => a.kelompokKode.localeCompare(b.kelompokKode));
  }, [kelompokData.rows, brsSummary.inflationDrivers, brsSummary.deflationDrivers]);

  const effectiveKelompok = useMemo(() => {
    if (selectedKelompok === 'ALL') return 'ALL';
    return kelompokOptions.some((k) => k.kelompokKode === selectedKelompok)
      ? selectedKelompok
      : 'ALL';
  }, [selectedKelompok, kelompokOptions]);

  const selectedKelompokMeta = useMemo(
    () =>
      effectiveKelompok === 'ALL'
        ? null
        : kelompokOptions.find((k) => k.kelompokKode === effectiveKelompok) ?? null,
    [effectiveKelompok, kelompokOptions]
  );

  const infMatching = useMemo(() => {
    const byKelompok =
      effectiveKelompok === 'ALL'
        ? brsSummary.inflationDrivers
        : brsSummary.inflationDrivers.filter((r) => r.kelompokKode === effectiveKelompok);
    const q = commoditySearch.trim().toLowerCase();
    return q
      ? byKelompok.filter(
          (r) =>
            r.namaKomoditas.toLowerCase().includes(q) ||
            r.kodeKomoditas.toLowerCase().includes(q) ||
            r.kelompokNama.toLowerCase().includes(q)
        )
      : byKelompok;
  }, [brsSummary.inflationDrivers, effectiveKelompok, commoditySearch]);

  const defMatching = useMemo(() => {
    const byKelompok =
      effectiveKelompok === 'ALL'
        ? brsSummary.deflationDrivers
        : brsSummary.deflationDrivers.filter((r) => r.kelompokKode === effectiveKelompok);
    const q = commoditySearch.trim().toLowerCase();
    return q
      ? byKelompok.filter(
          (r) =>
            r.namaKomoditas.toLowerCase().includes(q) ||
            r.kodeKomoditas.toLowerCase().includes(q) ||
            r.kelompokNama.toLowerCase().includes(q)
        )
      : byKelompok;
  }, [brsSummary.deflationDrivers, effectiveKelompok, commoditySearch]);

  const sortedInfMatching = useMemo(
    () => sortCommodityDrivers(infMatching, infSort.sortKey, infSort.sortDir),
    [infMatching, infSort.sortKey, infSort.sortDir]
  );

  const sortedDefMatching = useMemo(
    () => sortCommodityDrivers(defMatching, defSort.sortKey, defSort.sortDir),
    [defMatching, defSort.sortKey, defSort.sortDir]
  );

  const filteredInfDrivers = useMemo(
    () =>
      commodityLimit === 'ALL'
        ? sortedInfMatching
        : sortedInfMatching.slice(0, Number(commodityLimit)),
    [sortedInfMatching, commodityLimit]
  );

  const filteredDefDrivers = useMemo(
    () =>
      commodityLimit === 'ALL'
        ? sortedDefMatching
        : sortedDefMatching.slice(0, Number(commodityLimit)),
    [sortedDefMatching, commodityLimit]
  );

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
      if (kabSort.sortKey === 'kodeKota') {
        return kabSort.sortDir === 'asc'
          ? a.kodeKota.localeCompare(b.kodeKota)
          : b.kodeKota.localeCompare(a.kodeKota);
      }
      if (kabSort.sortKey === 'namaKota') {
        return kabSort.sortDir === 'asc'
          ? a.namaKota.localeCompare(b.namaKota)
          : b.namaKota.localeCompare(a.namaKota);
      }
      const va = a[kabSort.sortKey];
      const vb = b[kabSort.sortKey];
      return kabSort.sortDir === 'desc' ? vb - va : va - vb;
    });
  }, [generalKabKota.kabKotaRows, kabSearch, kabSort.sortKey, kabSort.sortDir]);

  const handleExportKomoditas = () => {
    const maxLen = Math.max(sortedInfMatching.length, sortedDefMatching.length);
    const rows: Array<Array<string | number>> = [];
    for (let i = 0; i < maxLen; i++) {
      const inf = sortedInfMatching[i];
      const def = sortedDefMatching[i];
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
    const kelompokSuffix = selectedKelompokMeta ? `_Kel_${selectedKelompokMeta.kelompokKode}` : '';
    const kelompokInfo = selectedKelompokMeta
      ? ` · Kelompok: ${selectedKelompokMeta.kelompokKode} — ${selectedKelompokMeta.kelompokNama}`
      : ' · Semua Kelompok';
    const searchInfo = commoditySearch.trim() ? ` · Pencarian: "${commoditySearch.trim()}"` : '';
    const sortInfo = ` · Urut Inf: ${getCommoditySortLabel(infSort.sortKey)} (${
      infSort.sortDir === 'asc' ? 'Naik' : 'Turun'
    }) | Def: ${getCommoditySortLabel(defSort.sortKey)} (${
      defSort.sortDir === 'asc' ? 'Naik' : 'Turun'
    })`;
    exportTableToXlsx({
      fileName: `BRS_Andil_Komoditas_${activeRegion}${kelompokSuffix}_${filter.tahun}_${filter.bulan}.xlsx`,
      sheetName: 'BRS_Andil_Komoditas',
      title: `BRS — ANDIL KOMODITAS INFLASI & DEFLASI (${activeRegionLabel})`,
      subtitle: `Periode: ${periodLabel}${sortInfo}${kelompokInfo}${searchInfo}`,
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

  const renderSortIcon = (isSorted: boolean, sortDir: TableSortDirection) => {
    if (!isSorted) {
      return <ArrowUpDown className="h-3 w-3 opacity-40 shrink-0" />;
    }
    return sortDir === 'asc' ? (
      <ArrowUp className="h-3 w-3 text-slate-900 shrink-0" />
    ) : (
      <ArrowDown className="h-3 w-3 text-slate-900 shrink-0" />
    );
  };

  const renderKabSortIcon = (field: SortField) =>
    renderSortIcon(kabSort.isSorted(field), kabSort.sortDir);

  const renderCommodityHeader = (
    sortState: typeof infSort,
    field: CommoditySortField,
    label: string,
    align: 'left' | 'right' = 'right'
  ) => {
    const active = sortState.isSorted(field);
    return (
      <th
        aria-sort={
          active ? (sortState.sortDir === 'asc' ? 'ascending' : 'descending') : 'none'
        }
        className={`px-3 py-2 font-semibold whitespace-nowrap ${
          align === 'left' ? 'text-left' : 'text-right'
        }`}
      >
        <button
          type="button"
          onClick={() => sortState.toggleSort(field)}
          title={`Urutkan berdasarkan ${label}`}
          className={`inline-flex items-center gap-1 transition-colors hover:text-slate-900 ${
            active ? 'text-slate-900 font-bold' : 'text-slate-600'
          } ${align === 'right' ? 'justify-end' : 'justify-start'}`}
        >
          <span>{label}</span>
          {renderSortIcon(active, sortState.sortDir)}
        </button>
      </th>
    );
  };

  return (
    <div className="space-y-4">
      {/* 4 Compact KPI Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-lg border border-slate-200 bg-white px-4 py-3">
          <div className="text-[11px] font-semibold text-slate-500 truncate">
            IHK Umum · {activeRegionLabel}
          </div>
          <div className="mt-1 text-xl font-extrabold font-mono tabular-nums text-slate-900">
            {brsSummary.umum ? formatIndex(brsSummary.umum.ihk, 2) : '—'}
          </div>
          <div className="mt-0.5 text-[11px] text-slate-500">{periodLabel}</div>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white px-4 py-3">
          <div className="text-[11px] font-semibold text-slate-500">Inflasi MtM (Bulanan)</div>
          <div
            className={`mt-1 text-xl font-extrabold font-mono tabular-nums ${
              brsSummary.umum ? valueTextClass(brsSummary.umum.infMom) : 'text-slate-400'
            }`}
          >
            {brsSummary.umum ? formatSignedPct(brsSummary.umum.infMom, 2) : '—'}
          </div>
          <div className="mt-0.5 text-[11px] text-slate-500">
            {brsSummary.inflationDrivers.length} inflasi · {brsSummary.deflationDrivers.length} deflasi
          </div>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white px-4 py-3">
          <div className="text-[11px] font-semibold text-slate-500">Inflasi YtD (Tahun Berjalan)</div>
          <div
            className={`mt-1 text-xl font-extrabold font-mono tabular-nums ${
              brsSummary.umum ? valueTextClass(brsSummary.umum.infYtd) : 'text-slate-400'
            }`}
          >
            {brsSummary.umum ? formatSignedPct(brsSummary.umum.infYtd, 2) : '—'}
          </div>
          <div className="mt-0.5 text-[11px] text-slate-500">Kumulatif Jan–bulan aktif</div>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white px-4 py-3">
          <div className="text-[11px] font-semibold text-slate-500">Inflasi YoY (Tahunan)</div>
          <div
            className={`mt-1 text-xl font-extrabold font-mono tabular-nums ${
              brsSummary.umum ? valueTextClass(brsSummary.umum.infYoy) : 'text-slate-400'
            }`}
          >
            {brsSummary.umum ? formatSignedPct(brsSummary.umum.infYoy, 2) : '—'}
          </div>
          <div className="mt-0.5 text-[11px] text-slate-500">Dibanding tahun sebelumnya</div>
        </div>
      </div>

      {/* Sub-Tab Selector */}
      <div
        className="inline-flex flex-wrap items-center gap-1 rounded-lg border border-slate-200 bg-slate-100 p-1"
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
            className={`rounded-md px-3 py-1.5 text-xs font-bold transition-colors whitespace-nowrap ${
              activeSubTab === tab.id
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Sub-Tab 1: Andil Komoditas Total */}
      {activeSubTab === 'komoditas' && (
        <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <CompactToolbar
            title={`Andil Komoditas Total — ${activeRegionLabel}`}
            subtitle={`${periodLabel} · Andil ${indLabel} · Klik header kolom untuk urutkan${
              selectedKelompokMeta
                ? ` · ${selectedKelompokMeta.kelompokKode} — ${selectedKelompokMeta.kelompokNama}`
                : ''
            }`}
            tooltip="Komoditas diurutkan berdasarkan kontribusi (andil) terbesar pendorong inflasi (+) dan penahan/deflasi (-) sesuai indikator aktif. Klik header kolom untuk mengubah urutan masing-masing tabel."
            filters={
              <div className="flex flex-wrap items-center gap-2">
                <select
                  aria-label="Filter kelompok pengeluaran"
                  value={effectiveKelompok}
                  onChange={(e) => setSelectedKelompok(e.target.value)}
                  className="h-8 max-w-[260px] rounded-md border border-slate-300 bg-white px-2.5 text-xs font-semibold text-slate-800 focus:border-slate-900 focus:outline-none"
                >
                  <option value="ALL">
                    Semua Kelompok ({kelompokOptions.length})
                  </option>
                  {kelompokOptions.map((k) => (
                    <option key={k.kelompokKode} value={k.kelompokKode}>
                      {k.kelompokKode} — {k.kelompokNama} ({k.count})
                    </option>
                  ))}
                </select>
                {effectiveKelompok !== 'ALL' && (
                  <button
                    type="button"
                    onClick={() => setSelectedKelompok('ALL')}
                    className="h-8 rounded-md border border-slate-300 bg-slate-50 px-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 hover:text-slate-900 whitespace-nowrap"
                  >
                    Reset
                  </button>
                )}
                <select
                  aria-label="Jumlah top komoditas"
                  value={commodityLimit}
                  onChange={(e) =>
                    setCommodityLimit(e.target.value as '5' | '10' | '20' | '50' | 'ALL')
                  }
                  className="h-8 rounded-md border border-slate-300 bg-white px-2.5 text-xs font-semibold text-slate-800 focus:border-slate-900 focus:outline-none"
                >
                  <option value="5">Top 5</option>
                  <option value="10">Top 10</option>
                  <option value="20">Top 20</option>
                  <option value="50">Top 50</option>
                  <option value="ALL">Semua</option>
                </select>
              </div>
            }
            search={{
              value: commoditySearch,
              onChange: setCommoditySearch,
              placeholder: 'Cari komoditas...',
              widthClassName: 'w-44',
            }}
            primaryAction={{
              label: 'Export Excel',
              icon: <Download className="h-3.5 w-3.5" />,
              tone: 'secondary',
              onClick: handleExportKomoditas,
            }}
          />

          <div className="grid grid-cols-1 xl:grid-cols-2 divide-y xl:divide-y-0 xl:divide-x divide-slate-200">
            {/* Pendorong Inflasi (+) */}
            <div className="min-w-0">
              <div className="bg-slate-50 border-b border-slate-200 px-4 py-2 flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-slate-800">
                  Pendorong Inflasi{' '}
                  <span className="font-mono font-semibold text-slate-500">
                    (
                    {filteredInfDrivers.length < infMatching.length
                      ? `${filteredInfDrivers.length}/${infMatching.length}`
                      : infMatching.length}
                    )
                  </span>
                </span>
                <span className="text-[11px] font-semibold text-rose-700 whitespace-nowrap">
                  ● Andil Positif (+)
                </span>
              </div>
              <div className="overflow-x-auto max-h-[540px]">
                <table
                  className={`${
                    'min-w-full'
                  } text-xs border-collapse`}
                >
                  <thead className="bg-slate-50 text-slate-600 sticky top-0 z-10 border-b border-slate-200">
                    <tr>
                      <th className="px-3 py-2 text-center font-semibold w-10">#</th>
                      {renderCommodityHeader(infSort, 'namaKomoditas', 'Komoditas', 'left')}
                      {renderCommodityHeader(infSort, 'infMom', 'Inf MtM')}
                      {renderCommodityHeader(infSort, 'andilMom', 'Andil MtM')}
                      {renderCommodityHeader(infSort, 'infYoy', 'Inf YoY')}
                      {renderCommodityHeader(infSort, 'andilYoy', 'Andil YoY')}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredInfDrivers.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="px-4 py-8 text-center text-slate-500">
                          {selectedKelompokMeta || commoditySearch.trim()
                            ? 'Tidak ada komoditas pendorong inflasi yang sesuai filter.'
                            : 'Tidak ada komoditas pendorong inflasi pada periode ini.'}
                        </td>
                      </tr>
                    ) : (
                      filteredInfDrivers.map((r, idx) => (
                        <tr key={`inf-${r.kodeKomoditas}`} className="hover:bg-slate-50/80">
                          <td className="px-3 py-2 text-center font-mono text-slate-400 tabular-nums">
                            {idx + 1}
                          </td>
                          <td className="px-3 py-2 whitespace-normal break-words leading-snug min-w-[150px] max-w-[235px]">
                            <div className="font-semibold text-slate-900">{r.namaKomoditas}</div>
                            <div className="text-[11px] text-slate-500">
                              {r.kelompokNama}
                            </div>
                          </td>
                          <td className="px-3 py-2 text-right font-mono tabular-nums text-slate-600 whitespace-nowrap">
                            {formatSignedPct(r.infMom, 2)}
                          </td>
                          <td
                            className={`px-3 py-2 text-right font-mono tabular-nums whitespace-nowrap ${
                              filter.indicator === 'MOM'
                                ? 'text-rose-700 font-bold'
                                : 'text-slate-700 font-medium'
                            }`}
                          >
                            {formatAndil(r.andilMom, 4)}
                          </td>
                          <td className="px-3 py-2 text-right font-mono tabular-nums text-slate-600 whitespace-nowrap">
                            {formatSignedPct(r.infYoy, 2)}
                          </td>
                          <td
                            className={`px-3 py-2 text-right font-mono tabular-nums whitespace-nowrap ${
                              filter.indicator === 'YOY'
                                ? 'text-rose-700 font-bold'
                                : 'text-slate-700 font-medium'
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

            {/* Pendorong Deflasi (-) */}
            <div className="min-w-0">
              <div className="bg-slate-50 border-b border-slate-200 px-4 py-2 flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-slate-800">
                  Penahan Inflasi / Deflasi{' '}
                  <span className="font-mono font-semibold text-slate-500">
                    (
                    {filteredDefDrivers.length < defMatching.length
                      ? `${filteredDefDrivers.length}/${defMatching.length}`
                      : defMatching.length}
                    )
                  </span>
                </span>
                <span className="text-[11px] font-semibold text-emerald-700 whitespace-nowrap">
                  ● Andil Negatif (-)
                </span>
              </div>
              <div className="overflow-x-auto max-h-[540px]">
                <table
                  className={`${
                    'min-w-full'
                  } text-xs border-collapse`}
                >
                  <thead className="bg-slate-50 text-slate-600 sticky top-0 z-10 border-b border-slate-200">
                    <tr>
                      <th className="px-3 py-2 text-center font-semibold w-10">#</th>
                      {renderCommodityHeader(defSort, 'namaKomoditas', 'Komoditas', 'left')}
                      {renderCommodityHeader(defSort, 'infMom', 'Inf MtM')}
                      {renderCommodityHeader(defSort, 'andilMom', 'Andil MtM')}
                      {renderCommodityHeader(defSort, 'infYoy', 'Inf YoY')}
                      {renderCommodityHeader(defSort, 'andilYoy', 'Andil YoY')}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredDefDrivers.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="px-4 py-8 text-center text-slate-500">
                          {selectedKelompokMeta || commoditySearch.trim()
                            ? 'Tidak ada komoditas pendorong deflasi yang sesuai filter.'
                            : 'Tidak ada komoditas pendorong deflasi pada periode ini.'}
                        </td>
                      </tr>
                    ) : (
                      filteredDefDrivers.map((r, idx) => (
                        <tr key={`def-${r.kodeKomoditas}`} className="hover:bg-slate-50/80">
                          <td className="px-3 py-2 text-center font-mono text-slate-400 tabular-nums">
                            {idx + 1}
                          </td>
                          <td className="px-3 py-2 whitespace-normal break-words leading-snug min-w-[150px] max-w-[235px]">
                            <div className="font-semibold text-slate-900">{r.namaKomoditas}</div>
                            <div className="text-[11px] text-slate-500">
                              {r.kelompokNama}
                            </div>
                          </td>
                          <td className="px-3 py-2 text-right font-mono tabular-nums text-slate-600 whitespace-nowrap">
                            {formatSignedPct(r.infMom, 2)}
                          </td>
                          <td
                            className={`px-3 py-2 text-right font-mono tabular-nums whitespace-nowrap ${
                              filter.indicator === 'MOM'
                                ? 'text-emerald-700 font-bold'
                                : 'text-slate-700 font-medium'
                            }`}
                          >
                            {formatAndil(r.andilMom, 4)}
                          </td>
                          <td className="px-3 py-2 text-right font-mono tabular-nums text-slate-600 whitespace-nowrap">
                            {formatSignedPct(r.infYoy, 2)}
                          </td>
                          <td
                            className={`px-3 py-2 text-right font-mono tabular-nums whitespace-nowrap ${
                              filter.indicator === 'YOY'
                                ? 'text-emerald-700 font-bold'
                                : 'text-slate-700 font-medium'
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
      )}

      {/* Sub-Tab 2: Andil Kelompok Pengeluaran */}
      {activeSubTab === 'kelompok' && (
        <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <CompactToolbar
            title={`Andil & Inflasi Kelompok Pengeluaran — ${activeRegionLabel}`}
            subtitle={`${periodLabel} · 11 Kelompok COICOP · Klik baris untuk filter komoditas`}
            primaryAction={{
              label: 'Export Excel',
              icon: <Download className="h-3.5 w-3.5" />,
              tone: 'secondary',
              onClick: handleExportKelompok,
            }}
          />

          <div className="overflow-x-auto max-h-[600px]">
            <table
              className={`${
                'min-w-full'
              } text-xs border-collapse`}
            >
              <thead className="bg-slate-50 text-slate-700 sticky top-0 z-20 border-b border-slate-200">
                <tr>
                  <th
                    rowSpan={2}
                    className="sticky left-0 z-30 bg-slate-50 px-3 py-2 text-left font-semibold border-r border-slate-200 w-14"
                  >
                    Kode
                  </th>
                  <th
                    rowSpan={2}
                    className={`sticky left-14 z-30 bg-slate-50 px-3 py-2 text-left font-semibold border-r border-slate-200 ${
                      config.columnFitMode === 'relaxed' ? 'min-w-[230px]' : 'min-w-[165px]'
                    }`}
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
                  <th className="px-3 py-1.5 text-right font-semibold whitespace-nowrap text-rose-700 bg-slate-50">Andil (+)</th>
                  <th className="px-3 py-1.5 text-right font-semibold whitespace-nowrap text-emerald-700 bg-slate-50">Andil (-)</th>
                  <th className="px-3 py-1.5 text-right font-semibold whitespace-nowrap border-r border-slate-200 bg-slate-50">Andil Neto</th>
                  <th className="px-3 py-1.5 text-right font-semibold whitespace-nowrap bg-slate-50">Inflasi (%)</th>
                  <th className="px-3 py-1.5 text-right font-semibold whitespace-nowrap text-rose-700 bg-slate-50">Andil (+)</th>
                  <th className="px-3 py-1.5 text-right font-semibold whitespace-nowrap text-emerald-700 bg-slate-50">Andil (-)</th>
                  <th className="px-3 py-1.5 text-right font-semibold whitespace-nowrap bg-slate-50">Andil Neto</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {kelompokData.umum && (
                  <tr
                    onClick={() => {
                      setSelectedKelompok('ALL');
                      setActiveSubTab('komoditas');
                    }}
                    title="Klik untuk tampilkan semua kelompok komoditas"
                    className="group cursor-pointer bg-slate-50 hover:bg-slate-100 font-bold text-slate-900 border-b border-slate-200"
                  >
                    <td className="sticky left-0 z-10 bg-slate-50 group-hover:bg-slate-100 px-3 py-2 font-mono border-r border-slate-200">0</td>
                    <td className="sticky left-14 z-10 bg-slate-50 group-hover:bg-slate-100 px-3 py-2 border-r border-slate-200">UMUM (TOTAL)</td>
                    <td className="px-3 py-2 text-right font-mono tabular-nums">{formatSignedPct(kelompokData.umum.infMom, 2)}</td>
                    <td className="px-3 py-2 text-right font-mono tabular-nums text-rose-700">{formatAndil(kelompokData.umum.andilPosMom, 4)}</td>
                    <td className="px-3 py-2 text-right font-mono tabular-nums text-emerald-700">{formatAndil(kelompokData.umum.andilNegMom, 4)}</td>
                    <td className="px-3 py-2 text-right font-mono tabular-nums border-r border-slate-200">{formatAndil(kelompokData.umum.andilNetoMom, 4)}</td>
                    <td className="px-3 py-2 text-right font-mono tabular-nums">{formatSignedPct(kelompokData.umum.infYoy, 2)}</td>
                    <td className="px-3 py-2 text-right font-mono tabular-nums text-rose-700">{formatAndil(kelompokData.umum.andilPosYoy, 4)}</td>
                    <td className="px-3 py-2 text-right font-mono tabular-nums text-emerald-700">{formatAndil(kelompokData.umum.andilNegYoy, 4)}</td>
                    <td className="px-3 py-2 text-right font-mono tabular-nums">{formatAndil(kelompokData.umum.andilNetoYoy, 4)}</td>
                  </tr>
                )}
                {kelompokData.rows.map((r) => (
                  <tr
                    key={`kel-${r.kelompokKode}`}
                    onClick={() => {
                      setSelectedKelompok(r.kelompokKode);
                      setActiveSubTab('komoditas');
                    }}
                    title="Klik untuk filter komoditas kelompok ini"
                    className={`group cursor-pointer hover:bg-slate-50/80 ${
                      effectiveKelompok === r.kelompokKode ? 'bg-slate-50' : ''
                    }`}
                  >
                    <td className="sticky left-0 z-10 bg-white group-hover:bg-slate-50 px-3 py-2 font-mono text-slate-500 border-r border-slate-100">
                      {r.kelompokKode}
                    </td>
                    <td className="sticky left-14 z-10 bg-white group-hover:bg-slate-50 px-3 py-2 font-semibold text-slate-900 border-r border-slate-100">
                      {r.kelompokNama}
                    </td>
                    <td className="px-3 py-2 text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                      {formatSignedPct(r.infMom, 2)}
                    </td>
                    <td className="px-3 py-2 text-right font-mono tabular-nums text-rose-700 whitespace-nowrap">
                      {formatAndil(r.andilPosMom, 4)}
                    </td>
                    <td className="px-3 py-2 text-right font-mono tabular-nums text-emerald-700 whitespace-nowrap">
                      {formatAndil(r.andilNegMom, 4)}
                    </td>
                    <td
                      className={`px-3 py-2 text-right font-mono tabular-nums border-r border-slate-100 whitespace-nowrap ${valueTextClass(
                        r.andilNetoMom
                      )}`}
                    >
                      {formatAndil(r.andilNetoMom, 4)}
                    </td>
                    <td className="px-3 py-2 text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                      {formatSignedPct(r.infYoy, 2)}
                    </td>
                    <td className="px-3 py-2 text-right font-mono tabular-nums text-rose-700 whitespace-nowrap">
                      {formatAndil(r.andilPosYoy, 4)}
                    </td>
                    <td className="px-3 py-2 text-right font-mono tabular-nums text-emerald-700 whitespace-nowrap">
                      {formatAndil(r.andilNegYoy, 4)}
                    </td>
                    <td
                      className={`px-3 py-2 text-right font-mono tabular-nums whitespace-nowrap ${valueTextClass(
                        r.andilNetoYoy
                      )}`}
                    >
                      {formatAndil(r.andilNetoYoy, 4)}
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
        <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <CompactToolbar
            title="Inflasi Umum Kabupaten/Kota se-Kalimantan Barat"
            subtitle={`${periodLabel} · ${sortedKabKotaRows.length} Kab/Kota`}
            search={{
              value: kabSearch,
              onChange: setKabSearch,
              placeholder: 'Cari Kab/Kota...',
              widthClassName: 'w-44',
            }}
            primaryAction={{
              label: 'Export Excel',
              icon: <Download className="h-3.5 w-3.5" />,
              tone: 'secondary',
              onClick: handleExportKabKota,
            }}
          />

          <div className="overflow-x-auto max-h-[560px]">
            <table
              className={`${
                'min-w-full'
              } text-xs border-collapse`}
            >
              <thead className="bg-slate-50 text-slate-700 sticky top-0 z-10 border-b border-slate-200">
                <tr>
                  <th className="px-3 py-2 text-center font-semibold w-12">No</th>
                  <th className="px-3 py-2 text-left font-semibold">
                    <button
                      type="button"
                      onClick={() => kabSort.toggleSort('kodeKota')}
                      className="inline-flex items-center gap-1 hover:text-slate-900"
                    >
                      <span>Kode</span>
                      {renderKabSortIcon('kodeKota')}
                    </button>
                  </th>
                  <th className="px-3 py-2 text-left font-semibold">
                    <button
                      type="button"
                      onClick={() => kabSort.toggleSort('namaKota')}
                      className="inline-flex items-center gap-1 hover:text-slate-900"
                    >
                      <span>Wilayah</span>
                      {renderKabSortIcon('namaKota')}
                    </button>
                  </th>
                  <th className="px-3 py-2 text-right font-semibold">
                    <button
                      type="button"
                      onClick={() => kabSort.toggleSort('ihk')}
                      className="inline-flex items-center gap-1 hover:text-slate-900"
                    >
                      <span>IHK</span>
                      {renderKabSortIcon('ihk')}
                    </button>
                  </th>
                  <th className="px-3 py-2 text-right font-semibold">
                    <button
                      type="button"
                      onClick={() => kabSort.toggleSort('infMom')}
                      className="inline-flex items-center gap-1 hover:text-slate-900"
                    >
                      <span>MtM (%)</span>
                      {renderKabSortIcon('infMom')}
                    </button>
                  </th>
                  <th className="px-3 py-2 text-right font-semibold">
                    <button
                      type="button"
                      onClick={() => kabSort.toggleSort('infYtd')}
                      className="inline-flex items-center gap-1 hover:text-slate-900"
                    >
                      <span>YtD (%)</span>
                      {renderKabSortIcon('infYtd')}
                    </button>
                  </th>
                  <th className="px-3 py-2 text-right font-semibold">
                    <button
                      type="button"
                      onClick={() => kabSort.toggleSort('infYoy')}
                      className="inline-flex items-center gap-1 hover:text-slate-900"
                    >
                      <span>YoY (%)</span>
                      {renderKabSortIcon('infYoy')}
                    </button>
                  </th>
                  <th className="px-3 py-2 text-right font-semibold whitespace-nowrap">
                    Δ vs Kalbar ({indLabel})
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {generalKabKota.refProv && (
                  <tr className="bg-slate-100/80 text-slate-900 font-bold border-b border-slate-200">
                    <td className="px-3 py-2 text-center text-slate-400">—</td>
                    <td className="px-3 py-2 font-mono">
                      {generalKabKota.refProv.kodeKota === KALBAR_PROVINCE_CODE
                        ? '6100'
                        : generalKabKota.refProv.kodeKota}
                    </td>
                    <td className="px-3 py-2">{generalKabKota.refProv.namaKota} (Provinsi)</td>
                    <td className="px-3 py-2 text-right font-mono tabular-nums">
                      {formatIndex(generalKabKota.refProv.ihk, 2)}
                    </td>
                    <td
                      className={`px-3 py-2 text-right font-mono tabular-nums ${valueTextClass(
                        generalKabKota.refProv.infMom
                      )}`}
                    >
                      {formatSignedPct(generalKabKota.refProv.infMom, 2)}
                    </td>
                    <td className="px-3 py-2 text-right font-mono tabular-nums">
                      {formatSignedPct(generalKabKota.refProv.infYtd, 2)}
                    </td>
                    <td
                      className={`px-3 py-2 text-right font-mono tabular-nums ${valueTextClass(
                        generalKabKota.refProv.infYoy
                      )}`}
                    >
                      {formatSignedPct(generalKabKota.refProv.infYoy, 2)}
                    </td>
                    <td className="px-3 py-2 text-right font-mono tabular-nums text-slate-500">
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
                        <td className="px-3 py-2 text-center font-mono text-slate-400 tabular-nums">
                          {idx + 1}
                        </td>
                        <td className="px-3 py-2 font-mono font-semibold text-slate-700">
                          {row.kodeKota}
                        </td>
                        <td className="px-3 py-2 font-semibold whitespace-nowrap">
                          {row.namaKota}
                        </td>
                        <td className="px-3 py-2 text-right font-mono tabular-nums">
                          {formatIndex(row.ihk, 2)}
                        </td>
                        <td
                          className={`px-3 py-2 text-right font-mono tabular-nums ${valueTextClass(
                            row.infMom
                          )}`}
                        >
                          {formatSignedPct(row.infMom, 2)}
                        </td>
                        <td className="px-3 py-2 text-right font-mono tabular-nums text-slate-700">
                          {formatSignedPct(row.infYtd, 2)}
                        </td>
                        <td
                          className={`px-3 py-2 text-right font-mono tabular-nums ${valueTextClass(
                            row.infYoy
                          )}`}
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
      )}
    </div>
  );
};
