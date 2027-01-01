import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, ArrowUpDown, Download, RotateCcw, Upload, X } from 'lucide-react';
import type { GlobalRilisFilter, RilisInflasiRecord } from '../../types/rilisInflasi';
import {
  getBrsKabKotaGeneralTable,
  getBrsSummary,
  getBrsTabel1Kelompok,
  getKalbarRegionsInDatabase,
} from '../../utils/rilisInflasiAnalytics';
import { formatFullBulanTahun, KALBAR_PROVINCE_CODE } from '../../utils/rilisInflasiParser';
import { formatAndil, formatIndex, formatSignedPct } from '../../utils/formatters';
import { exportTableToXlsx } from '../../utils/rilisExcelAndChartExport';
import { type TableSortDirection, useTableSort } from '../../hooks/useTableSort';
import { CompactToolbar } from '../ui/CompactToolbar';
import { BrsNaskahView } from './BrsNaskahView';
import { BrsSubKelompokView } from './BrsSubKelompokView';
import { BrsInfografisView } from './BrsInfografisView';
import { BrsFullDocumentView } from './BrsFullDocumentView';
import {
  formatNomorBrsInput,
  getDefaultJudulBrs,
  getDefaultNomorBrs,
  isAndilHighlightedNeg,
  isAndilHighlightedPos,
  roundAndilTwo,
} from '../../utils/brsNaskahGenerator';

interface BrsTabViewProps {
  records: RilisInflasiRecord[];
  filter: GlobalRilisFilter;
}

type BrsSubTab =
  | 'komoditas'
  | 'subkelompok'
  | 'tabel_kelompok'
  | 'kabkota'
  | 'naskah'
  | 'infografis'
  | 'full_brs';
type SortField = 'kodeKota' | 'namaKota' | 'ihk' | 'infMom' | 'infYtd' | 'infYoy';
type CommodityMetric = 'MOM' | 'YTD' | 'YOY';
type CommoditySortField =
  | 'kodeKomoditas'
  | 'namaKomoditas'
  | 'kelompokKode'
  | 'ihk'
  | 'inf'
  | 'andil'
  | 'andilRounded';

const COMMODITY_ASC_KEYS: CommoditySortField[] = [
  'kodeKomoditas',
  'namaKomoditas',
  'kelompokKode',
];

function getMetricLabel(metric: CommodityMetric): string {
  switch (metric) {
    case 'MOM':
      return 'MtM';
    case 'YTD':
      return 'YtD';
    case 'YOY':
      return 'YoY';
  }
}

function getMetricInf(r: RilisInflasiRecord, metric: CommodityMetric): number {
  switch (metric) {
    case 'MOM':
      return r.infMom;
    case 'YTD':
      return r.infYtd;
    case 'YOY':
      return r.infYoy;
  }
}

function getMetricAndil(r: RilisInflasiRecord, metric: CommodityMetric): number {
  switch (metric) {
    case 'MOM':
      return r.andilMom;
    case 'YTD':
      return r.andilYtd;
    case 'YOY':
      return r.andilYoy;
  }
}

function sortCommodityRows(
  rows: RilisInflasiRecord[],
  metric: CommodityMetric,
  sortKey: CommoditySortField,
  sortDir: TableSortDirection
): RilisInflasiRecord[] {
  return [...rows].sort((a, b) => {
    if (sortKey === 'kodeKomoditas') {
      const cmp = a.kodeKomoditas.localeCompare(b.kodeKomoditas, 'id');
      return sortDir === 'asc' ? cmp : -cmp;
    }
    if (sortKey === 'namaKomoditas') {
      const cmp = a.namaKomoditas.localeCompare(b.namaKomoditas, 'id');
      return sortDir === 'asc' ? cmp : -cmp;
    }
    if (sortKey === 'kelompokKode') {
      const cmp =
        a.kelompokKode.localeCompare(b.kelompokKode, 'id') ||
        a.kelompokNama.localeCompare(b.kelompokNama, 'id');
      if (cmp !== 0) return sortDir === 'asc' ? cmp : -cmp;
      return a.namaKomoditas.localeCompare(b.namaKomoditas, 'id');
    }
    const va =
      sortKey === 'ihk'
        ? a.ihk
        : sortKey === 'inf'
        ? getMetricInf(a, metric)
        : sortKey === 'andilRounded'
        ? roundAndilTwo(getMetricAndil(a, metric))
        : getMetricAndil(a, metric);
    const vb =
      sortKey === 'ihk'
        ? b.ihk
        : sortKey === 'inf'
        ? getMetricInf(b, metric)
        : sortKey === 'andilRounded'
        ? roundAndilTwo(getMetricAndil(b, metric))
        : getMetricAndil(b, metric);
    const diff = sortDir === 'desc' ? vb - va : va - vb;
    if (Math.abs(diff) > 1e-12) return diff;
    return a.namaKomoditas.localeCompare(b.namaKomoditas, 'id');
  });
}

function getCommoditySortLabel(key: CommoditySortField, metric: CommodityMetric): string {
  const m = getMetricLabel(metric);
  switch (key) {
    case 'kodeKomoditas':
      return 'Kode';
    case 'namaKomoditas':
      return 'Komoditas';
    case 'kelompokKode':
      return 'Kelompok';
    case 'ihk':
      return 'IHK';
    case 'inf':
      return `Inf ${m}`;
    case 'andil':
      return `Andil ${m}`;
    case 'andilRounded':
      return `Andil ${m} (2 des)`;
  }
}

function getAndilHighlightCellClass(val: number): string {
  if (isAndilHighlightedPos(val)) {
    return 'bg-amber-200/75 text-rose-800 font-bold';
  }
  if (isAndilHighlightedNeg(val)) {
    return 'bg-emerald-200/75 text-emerald-900 font-bold';
  }
  return `font-bold ${valueTextClass(val)}`;
}

function formatBpsNumber(val: number | null): string {
  if (val === null || !Number.isFinite(val)) return '—';
  const normalized = Math.abs(val) < 0.005 ? 0 : val;
  return normalized.toFixed(2).replace('.', ',');
}

function formatBpsAndil(val: number | null): string {
  if (val === null || !Number.isFinite(val)) return '—';
  if (Math.abs(val) < 1e-6) return '0,00';
  if (Math.abs(val) < 0.005) return '~0';
  return val.toFixed(2).replace('.', ',');
}

function valueTextClass(val: number): string {
  if (val > 1e-6) return 'text-rose-700 font-semibold';
  if (val < -1e-6) return 'text-emerald-700 font-semibold';
  return 'text-slate-600';
}

export const BrsTabView: React.FC<BrsTabViewProps> = ({ records, filter }) => {
  const [activeSubTab, setActiveSubTab] = useState<BrsSubTab>('komoditas');
  const [commodityMetric, setCommodityMetric] = useState<CommodityMetric>(
    filter.indicator === 'MOM' ? 'MOM' : 'YOY'
  );
  const [selectedKelompok, setSelectedKelompok] = useState<string>('ALL');
  const [commodityLimit, setCommodityLimit] = useState<'5' | '10' | '20' | '50' | 'ALL'>('ALL');
  const [commoditySearch, setCommoditySearch] = useState('');
  const [kabSearch, setKabSearch] = useState('');

  const commoditySort = useTableSort<CommoditySortField>({
    initialKey: 'andil',
    initialDir: 'desc',
    ascByDefaultKeys: COMMODITY_ASC_KEYS,
  });

  useEffect(() => {
    setCommodityMetric(filter.indicator === 'MOM' ? 'MOM' : 'YOY');
  }, [filter.indicator]);

  const metricLabel = getMetricLabel(commodityMetric);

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

  const activeRegionMetaForMeta = regions.find((r) => r.kodeKota === activeRegion);
  const activeRegionLabelForMeta = activeRegionMetaForMeta?.namaKota ?? 'PROV KALIMANTAN BARAT';

  // Shared BRS release identity (persisted per region & period across Naskah BRS, Infografis & Full BRS)
  const metaStorageKey = `brs-release-meta-${activeRegion}-${filter.tahun}-${filter.bulan}`;
  const defaultNomorBrs = getDefaultNomorBrs(filter.tahun, filter.bulan);
  const defaultJudulBrs = getDefaultJudulBrs(
    filter.tahun,
    filter.bulan,
    activeRegion,
    activeRegionLabelForMeta
  );
  const [nomorBrs, setNomorBrs] = useState<string>(defaultNomorBrs);
  const [tanggalRilis, setTanggalRilis] = useState<string>('');
  const [judulBrs, setJudulBrs] = useState<string>('');
  const [customQrDataUrl, setCustomQrDataUrl] = useState<string | null>(null);
  const sharedQrInputRef = useRef<HTMLInputElement | null>(null);

  const loadedMetaKeyRef = useRef<string>('');

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(metaStorageKey);
      if (saved) {
        const parsed = JSON.parse(saved) as {
          nomorBrs?: string;
          tanggalRilis?: string;
          judulBrs?: string;
          customQrDataUrl?: string | null;
        };
        setNomorBrs(parsed.nomorBrs ?? defaultNomorBrs);
        setTanggalRilis(parsed.tanggalRilis ?? '');
        setJudulBrs(parsed.judulBrs ?? '');
        setCustomQrDataUrl(parsed.customQrDataUrl ?? null);
        loadedMetaKeyRef.current = metaStorageKey;
        return;
      }
    } catch {
      // Ignore storage errors
    }
    setNomorBrs(defaultNomorBrs);
    setTanggalRilis('');
    setJudulBrs('');
    setCustomQrDataUrl(null);
    loadedMetaKeyRef.current = metaStorageKey;
  }, [metaStorageKey, defaultNomorBrs]);

  useEffect(() => {
    if (loadedMetaKeyRef.current !== metaStorageKey) return;
    try {
      const payload = {
        nomorBrs,
        tanggalRilis,
        judulBrs,
        customQrDataUrl:
          customQrDataUrl && customQrDataUrl.length < 1_500_000 ? customQrDataUrl : null,
      };
      window.localStorage.setItem(metaStorageKey, JSON.stringify(payload));
    } catch {
      // Ignore storage quota errors
    }
  }, [metaStorageKey, nomorBrs, tanggalRilis, judulBrs, customQrDataUrl]);

  const handleSharedQrUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !file.type.startsWith('image/')) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setCustomQrDataUrl(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const brsSummary = useMemo(
    () => getBrsSummary(records, filter.tahun, filter.bulan, activeRegion, filter.indicator),
    [records, filter.tahun, filter.bulan, activeRegion, filter.indicator]
  );

  const tabel1Data = useMemo(
    () => getBrsTabel1Kelompok(records, filter.tahun, filter.bulan, activeRegion),
    [records, filter.tahun, filter.bulan, activeRegion]
  );

  const generalKabKota = useMemo(
    () => getBrsKabKotaGeneralTable(records, filter.tahun, filter.bulan, KALBAR_PROVINCE_CODE),
    [records, filter.tahun, filter.bulan]
  );

  const activeRegionMeta = regions.find((r) => r.kodeKota === activeRegion);
  const activeRegionLabel = activeRegionMeta?.namaKota ?? 'PROV KALIMANTAN BARAT';
  const periodLabel = formatFullBulanTahun(filter.tahun, filter.bulan);
  const prevYear = filter.tahun - 1;
  const prevYearPeriodLabel = formatFullBulanTahun(prevYear, filter.bulan);
  const prevMonthPeriodLabel =
    filter.bulan === 1
      ? formatFullBulanTahun(prevYear, 12)
      : formatFullBulanTahun(filter.tahun, filter.bulan - 1);
  const indLabel = filter.indicator === 'MOM' ? 'MtM' : 'YoY';

  const allCommodities = useMemo(
    () =>
      records.filter(
        (r) =>
          r.tahun === filter.tahun &&
          r.bulan === filter.bulan &&
          r.kodeKota === activeRegion &&
          r.flag === 3
      ),
    [records, filter.tahun, filter.bulan, activeRegion]
  );

  const kelompokOptions = useMemo(() => {
    const counts = new Map<string, number>();
    const fallbackNames = new Map<string, string>();
    for (const r of allCommodities) {
      if (!r.kelompokKode) continue;
      counts.set(r.kelompokKode, (counts.get(r.kelompokKode) ?? 0) + 1);
      if (!fallbackNames.has(r.kelompokKode)) fallbackNames.set(r.kelompokKode, r.kelompokNama);
    }

    const seen = new Set<string>();
    const list: Array<{ kelompokKode: string; kelompokNama: string; count: number }> = [];
    for (const k of tabel1Data.rows) {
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
  }, [tabel1Data.rows, allCommodities]);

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

  const matchingCommodities = useMemo(() => {
    const byKelompok =
      effectiveKelompok === 'ALL'
        ? allCommodities
        : allCommodities.filter((r) => r.kelompokKode === effectiveKelompok);
    const q = commoditySearch.trim().toLowerCase();
    return q
      ? byKelompok.filter(
          (r) =>
            r.namaKomoditas.toLowerCase().includes(q) ||
            r.kodeKomoditas.toLowerCase().includes(q) ||
            r.kelompokKode.toLowerCase().includes(q) ||
            r.kelompokNama.toLowerCase().includes(q)
        )
      : byKelompok;
  }, [allCommodities, effectiveKelompok, commoditySearch]);

  const sortedCommodities = useMemo(
    () =>
      sortCommodityRows(
        matchingCommodities,
        commodityMetric,
        commoditySort.sortKey,
        commoditySort.sortDir
      ),
    [matchingCommodities, commodityMetric, commoditySort.sortKey, commoditySort.sortDir]
  );

  const visibleCommodities = useMemo(
    () =>
      commodityLimit === 'ALL'
        ? sortedCommodities
        : sortedCommodities.slice(0, Number(commodityLimit)),
    [sortedCommodities, commodityLimit]
  );

  const highlightCounts = useMemo(() => {
    let pos = 0;
    let neg = 0;
    for (const r of matchingCommodities) {
      const val = getMetricAndil(r, commodityMetric);
      if (isAndilHighlightedPos(val)) pos += 1;
      else if (isAndilHighlightedNeg(val)) neg += 1;
    }
    return { pos, neg };
  }, [matchingCommodities, commodityMetric]);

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
    const rows: Array<Array<string | number>> = sortedCommodities.map((r, i) => {
      const rawAndil = getMetricAndil(r, commodityMetric);
      return [
        i + 1,
        r.kodeKomoditas,
        r.namaKomoditas,
        r.kelompokKode,
        r.kelompokNama,
        Number(r.ihk.toFixed(2)),
        Number(getMetricInf(r, commodityMetric).toFixed(2)),
        Number(rawAndil.toFixed(4)),
        roundAndilTwo(rawAndil),
      ];
    });
    const kelompokSuffix = selectedKelompokMeta ? `_Kel_${selectedKelompokMeta.kelompokKode}` : '';
    const kelompokInfo = selectedKelompokMeta
      ? ` · Kelompok: ${selectedKelompokMeta.kelompokKode} — ${selectedKelompokMeta.kelompokNama}`
      : ' · Semua Kelompok';
    const searchInfo = commoditySearch.trim() ? ` · Pencarian: "${commoditySearch.trim()}"` : '';
    const sortInfo = ` · Urut: ${getCommoditySortLabel(commoditySort.sortKey, commodityMetric)} (${
      commoditySort.sortDir === 'asc' ? 'Naik' : 'Turun'
    })`;
    exportTableToXlsx({
      fileName: `BRS_Andil_Komoditas_${metricLabel}_${activeRegion}${kelompokSuffix}_${filter.tahun}_${filter.bulan}.xlsx`,
      sheetName: `BRS_Andil_${metricLabel}`,
      title: `BRS — ANDIL KOMODITAS TOTAL ${metricLabel.toUpperCase()} (${activeRegionLabel})`,
      subtitle: `Periode: ${periodLabel} · Indikator: ${metricLabel}${sortInfo}${kelompokInfo}${searchInfo}`,
      headers: [
        'No',
        'Kode Komoditas',
        'Komoditas',
        'Kode Kelompok',
        'Kelompok Pengeluaran',
        'IHK',
        `Inf ${metricLabel} (%)`,
        `Andil ${metricLabel}`,
        `Andil ${metricLabel} (2 des)`,
      ],
      rows,
    });
  };

  const handleExportTabel1Kelompok = () => {
    const allRows = [...(tabel1Data.umum ? [tabel1Data.umum] : []), ...tabel1Data.rows];
    exportTableToXlsx({
      fileName: `BRS_Tabel1_IHK_Inflasi_Kelompok_${activeRegion}_${filter.tahun}_${filter.bulan}.xlsx`,
      sheetName: 'Tabel_1_Kelompok',
      title: `Tabel 1. IHK dan Tingkat Inflasi m-to-m, y-to-d, dan y-on-y ${activeRegionLabel} Menurut Kelompok Pengeluaran (2022=100), ${periodLabel}`,
      subtitle: `Keterangan: (1) m-to-m terhadap ${prevMonthPeriodLabel}; (2) y-to-d terhadap Desember ${prevYear}; (3) y-on-y terhadap ${prevYearPeriodLabel}; ~0 = Data sangat kecil mendekati nol`,
      headers: [
        'Kelompok Pengeluaran',
        `IHK ${prevYearPeriodLabel}`,
        `IHK ${periodLabel}`,
        `Tingkat Inflasi m-to-m ${periodLabel} (%)`,
        `Tingkat Inflasi y-to-d ${periodLabel} (%)`,
        `Tingkat Inflasi y-on-y ${periodLabel} (%)`,
        `Andil Inflasi m-to-m ${periodLabel} (%)`,
        `Andil Inflasi y-on-y ${periodLabel} (%)`,
      ],
      rows: allRows.map((r) => [
        r.kelompokNama,
        r.ihkPrevYear !== null ? Number(r.ihkPrevYear.toFixed(2)) : null,
        r.ihkCurr !== null ? Number(r.ihkCurr.toFixed(2)) : null,
        Number(r.infMom.toFixed(2)),
        Number(r.infYtd.toFixed(2)),
        Number(r.infYoy.toFixed(2)),
        Number(r.andilMom.toFixed(4)),
        Number(r.andilYoy.toFixed(4)),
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
    field: CommoditySortField,
    label: string,
    align: 'left' | 'right' = 'right'
  ) => {
    const active = commoditySort.isSorted(field);
    return (
      <th
        aria-sort={
          active ? (commoditySort.sortDir === 'asc' ? 'ascending' : 'descending') : 'none'
        }
        className={`px-2.5 py-2 font-semibold whitespace-nowrap ${
          align === 'left' ? 'text-left' : 'text-right'
        }`}
      >
        <button
          type="button"
          onClick={() => commoditySort.toggleSort(field)}
          title={`Urutkan berdasarkan ${label}`}
          className={`inline-flex items-center gap-1 transition-colors hover:text-slate-900 ${
            active ? 'text-slate-900 font-bold' : 'text-slate-600'
          } ${align === 'right' ? 'justify-end' : 'justify-start'}`}
        >
          <span>{label}</span>
          {renderSortIcon(active, commoditySort.sortDir)}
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
            { id: 'subkelompok', label: 'Andil Subkelompok' },
            { id: 'tabel_kelompok', label: 'IHK & Inflasi Kelompok' },
            { id: 'kabkota', label: 'Inflasi Umum Kab/Kota' },
            { id: 'naskah', label: 'Naskah BRS' },
            { id: 'infografis', label: 'Infografis' },
            { id: 'full_brs', label: 'Full BRS' },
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

      {/* Shared BRS Identity Bar (syncs Judul BRS, No. BRS, Tgl. Rilis, and QR Code across Naskah BRS, Infografis & Full BRS) */}
      <div className="bg-white border border-slate-200 rounded-lg px-3.5 py-2.5 flex flex-col gap-2">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-1.5 flex-1 min-w-[260px]">
            <label htmlFor="shared-brs-judul" className="text-[11px] font-bold text-slate-700 whitespace-nowrap">
              Judul BRS (Footer)
            </label>
            <input
              id="shared-brs-judul"
              type="text"
              value={judulBrs}
              onChange={(e) => setJudulBrs(e.target.value)}
              placeholder={defaultJudulBrs}
              className="h-8 flex-1 min-w-[200px] rounded-md border border-slate-300 bg-white px-2.5 text-xs text-slate-900 focus:border-purple-600 focus:outline-none"
            />
          </div>
          <span className="hidden 2xl:inline text-[11px] text-slate-500 whitespace-nowrap">
            Otomatis di footer tiap halaman Full BRS &amp; judul Naskah
          </span>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-1.5">
              <label htmlFor="shared-brs-nomor" className="text-[11px] font-bold text-slate-700 whitespace-nowrap">
                No. BRS
              </label>
              <input
                id="shared-brs-nomor"
                type="text"
                value={nomorBrs}
                onChange={(e) => setNomorBrs(e.target.value)}
                placeholder="Ketik nomor (mis. 73) atau lengkap"
                className="h-8 w-52 rounded-md border border-slate-300 bg-white px-2.5 text-xs text-slate-900 focus:border-purple-600 focus:outline-none"
              />
            </div>
            <div className="flex items-center gap-1.5">
              <label htmlFor="shared-brs-tgl" className="text-[11px] font-bold text-slate-700 whitespace-nowrap">
                Tgl. Rilis
              </label>
              <input
                id="shared-brs-tgl"
                type="text"
                value={tanggalRilis}
                onChange={(e) => setTanggalRilis(e.target.value)}
                placeholder="Otomatis tgl 1 bulan berikutnya"
                className="h-8 w-44 rounded-md border border-slate-300 bg-white px-2.5 text-xs text-slate-900 focus:border-purple-600 focus:outline-none"
              />
            </div>
            <span className="hidden xl:inline text-[11px] text-slate-500">
              Hasil: <strong className="text-slate-800">{formatNomorBrsInput(nomorBrs, filter.tahun, filter.bulan)}</strong>
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <input
              ref={sharedQrInputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp,image/svg+xml"
              className="hidden"
              onChange={handleSharedQrUpload}
            />
            {customQrDataUrl && (
              <img
                src={customQrDataUrl}
                alt="Preview QR Code"
                className="h-8 w-8 rounded border border-slate-200 bg-white object-contain p-0.5"
              />
            )}
            <button
              type="button"
              onClick={() => sharedQrInputRef.current?.click()}
              className="inline-flex h-8 items-center gap-1.5 rounded-md border border-slate-300 bg-white px-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 hover:text-slate-900 whitespace-nowrap"
            >
              <Upload className="h-3.5 w-3.5" />
              <span>{customQrDataUrl ? 'Ganti QR Code' : 'Upload QR Code'}</span>
            </button>
            {customQrDataUrl && (
              <button
                type="button"
                onClick={() => setCustomQrDataUrl(null)}
                title="Hapus QR kustom dan kembali ke default"
                className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-slate-300 bg-white text-slate-500 hover:bg-rose-50 hover:border-rose-200 hover:text-rose-700"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
            {(nomorBrs !== defaultNomorBrs || tanggalRilis !== '' || judulBrs !== '') && (
              <button
                type="button"
                onClick={() => {
                  setNomorBrs(defaultNomorBrs);
                  setTanggalRilis('');
                  setJudulBrs('');
                }}
                title="Reset Judul BRS, No. BRS & Tgl. Rilis ke default"
                className="inline-flex h-8 items-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-2 text-[11px] font-semibold text-slate-600 hover:bg-slate-100 hover:text-slate-900 whitespace-nowrap"
              >
                <RotateCcw className="h-3 w-3" />
                <span>Reset</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Sub-Tab 1: Andil Komoditas Total */}
      {activeSubTab === 'komoditas' && (
        <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <CompactToolbar
            title={`Andil Komoditas Total (${metricLabel}) — ${activeRegionLabel}`}
            subtitle={`${periodLabel} · ${
              visibleCommodities.length < matchingCommodities.length
                ? `${visibleCommodities.length}/${matchingCommodities.length}`
                : matchingCommodities.length
            } komoditas${
              selectedKelompokMeta
                ? ` · ${selectedKelompokMeta.kelompokKode} — ${selectedKelompokMeta.kelompokNama}`
                : ''
            }`}
            tooltip="Pilih indikator MtM, YtD, atau YoY untuk melihat inflasi dan andil per komoditas. Klik header kolom mana pun untuk mengurutkan."
            filters={
              <div className="flex flex-wrap items-center gap-2">
                <div
                  className="inline-flex h-8 items-center rounded-md border border-slate-300 bg-slate-100 p-0.5"
                  role="group"
                  aria-label="Filter indikator MtM, YtD, YoY"
                >
                  {(
                    [
                      { id: 'MOM', label: 'MtM' },
                      { id: 'YTD', label: 'YtD' },
                      { id: 'YOY', label: 'YoY' },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      aria-pressed={commodityMetric === opt.id}
                      onClick={() => setCommodityMetric(opt.id)}
                      className={`h-full rounded px-2.5 text-xs font-bold transition-colors whitespace-nowrap ${
                        commodityMetric === opt.id
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
                <select
                  aria-label="Filter kelompok pengeluaran"
                  value={effectiveKelompok}
                  onChange={(e) => setSelectedKelompok(e.target.value)}
                  className="h-8 max-w-[260px] rounded-md border border-slate-300 bg-white px-2.5 text-xs font-semibold text-slate-800 focus:border-slate-900 focus:outline-none"
                >
                  <option value="ALL">
                    Semua Kelompok ({allCommodities.length})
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
                  aria-label="Jumlah baris ditampilkan"
                  value={commodityLimit}
                  onChange={(e) =>
                    setCommodityLimit(e.target.value as '5' | '10' | '20' | '50' | 'ALL')
                  }
                  className="h-8 rounded-md border border-slate-300 bg-white px-2.5 text-xs font-semibold text-slate-800 focus:border-slate-900 focus:outline-none"
                >
                  <option value="ALL">Semua</option>
                  <option value="5">5 teratas</option>
                  <option value="10">10 teratas</option>
                  <option value="20">20 teratas</option>
                  <option value="50">50 teratas</option>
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

          <div className="bg-slate-50 border-b border-slate-200 px-4 py-1.5 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600">
            <div className="flex flex-wrap items-center gap-3">
              <span>
                Urut:{' '}
                <strong className="text-slate-900">
                  {getCommoditySortLabel(commoditySort.sortKey, commodityMetric)}
                </strong>{' '}
                ({commoditySort.sortDir === 'asc' ? 'naik' : 'turun'})
              </span>
              <span className="inline-flex items-center gap-1.5 text-amber-800 font-medium">
                <span className="inline-block h-2.5 w-2.5 rounded-xs bg-amber-300 border border-amber-500" />
                Andil {metricLabel} ≥ 0,0100 ({highlightCounts.pos})
              </span>
              <span className="inline-flex items-center gap-1.5 text-emerald-800 font-medium">
                <span className="inline-block h-2.5 w-2.5 rounded-xs bg-emerald-300 border border-emerald-500" />
                Andil {metricLabel} ≤ -0,0100 ({highlightCounts.neg})
              </span>
            </div>
            <span className="font-medium text-slate-600">
              Menampilkan{' '}
              <strong className="font-mono text-slate-900">{visibleCommodities.length}</strong>{' '}
              dari{' '}
              <strong className="font-mono text-slate-900">{matchingCommodities.length}</strong>{' '}
              komoditas
            </span>
          </div>

          <div className="overflow-x-auto max-h-[600px]">
            <table className="min-w-full text-xs border-collapse">
              <thead className="bg-slate-50 text-slate-600 sticky top-0 z-10 border-b border-slate-200">
                <tr>
                  <th className="px-2.5 py-2 text-center font-semibold w-10">#</th>
                  {renderCommodityHeader('kodeKomoditas', 'Kode', 'left')}
                  {renderCommodityHeader('namaKomoditas', 'Komoditas', 'left')}
                  {renderCommodityHeader('kelompokKode', 'Kelompok', 'left')}
                  {renderCommodityHeader('ihk', 'IHK')}
                  {renderCommodityHeader('inf', `Inf ${metricLabel}`)}
                  {renderCommodityHeader('andil', `Andil ${metricLabel}`)}
                  {renderCommodityHeader('andilRounded', `Andil ${metricLabel} (2 des)`)}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {visibleCommodities.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="px-4 py-8 text-center text-slate-500">
                      {selectedKelompokMeta || commoditySearch.trim()
                        ? 'Tidak ada komoditas yang sesuai filter.'
                        : 'Tidak ada data komoditas pada periode ini.'}
                    </td>
                  </tr>
                ) : (
                  visibleCommodities.map((r, idx) => {
                    const activeInf = getMetricInf(r, commodityMetric);
                    const activeAndil = getMetricAndil(r, commodityMetric);
                    const roundedAndil = roundAndilTwo(activeAndil);
                    const isPosHigh = isAndilHighlightedPos(activeAndil);
                    const isNegHigh = isAndilHighlightedNeg(activeAndil);

                    const rowClass = isPosHigh
                      ? 'bg-amber-50/80 hover:bg-amber-100/75'
                      : isNegHigh
                      ? 'bg-emerald-50/80 hover:bg-emerald-100/75'
                      : 'hover:bg-slate-50/80';

                    const indexCellClass = isPosHigh
                      ? 'text-amber-800 font-semibold shadow-[inset_3px_0_0_#f59e0b]'
                      : isNegHigh
                      ? 'text-emerald-800 font-semibold shadow-[inset_3px_0_0_#10b981]'
                      : 'text-slate-400';

                    return (
                      <tr key={`cmd-${r.kodeKomoditas}`} className={rowClass}>
                        <td
                          className={`px-2.5 py-2 text-center font-mono tabular-nums ${indexCellClass}`}
                        >
                          {idx + 1}
                        </td>
                        <td className="px-2.5 py-2 font-mono text-slate-500 whitespace-nowrap">
                          {r.kodeKomoditas}
                        </td>
                        <td className="px-2.5 py-2 font-semibold text-slate-900 whitespace-normal break-words leading-snug min-w-[160px] max-w-[280px]">
                          {r.namaKomoditas}
                        </td>
                        <td className="px-2.5 py-2 text-[11px] text-slate-600 whitespace-normal break-words leading-snug min-w-[150px] max-w-[260px]">
                          <span className="font-mono font-semibold text-slate-700">
                            {r.kelompokKode}
                          </span>{' '}
                          {r.kelompokNama}
                        </td>
                        <td className="px-2.5 py-2 text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                          {formatIndex(r.ihk, 2)}
                        </td>
                        <td
                          className={`px-2.5 py-2 text-right font-mono tabular-nums whitespace-nowrap ${valueTextClass(
                            activeInf
                          )}`}
                        >
                          {formatSignedPct(activeInf, 2)}
                        </td>
                        <td
                          className={`px-2.5 py-2 text-right font-mono tabular-nums whitespace-nowrap ${getAndilHighlightCellClass(
                            activeAndil
                          )}`}
                        >
                          {formatAndil(activeAndil, 4)}
                        </td>
                        <td
                          className={`px-2.5 py-2 text-right font-mono tabular-nums whitespace-nowrap ${
                            isPosHigh || isNegHigh ? 'font-bold' : 'text-slate-600'
                          } ${valueTextClass(roundedAndil)}`}
                        >
                          {formatAndil(roundedAndil, 2)}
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

      {/* Sub-Tab 1B: Andil Subkelompok Menurut Kelompok Pengeluaran */}
      {activeSubTab === 'subkelompok' && (
        <BrsSubKelompokView
          records={records}
          tahun={filter.tahun}
          bulan={filter.bulan}
          activeRegion={activeRegion}
          activeRegionLabel={activeRegionLabel}
          metric={commodityMetric}
          onMetricChange={setCommodityMetric}
          selectedKelompok={effectiveKelompok}
          onSelectedKelompokChange={setSelectedKelompok}
          onInspectSubKelompok={(kelompokKode, subKodePrefix) => {
            setSelectedKelompok(kelompokKode);
            setCommoditySearch(subKodePrefix);
            setActiveSubTab('komoditas');
          }}
        />
      )}

      {/* Sub-Tab 2: Tabel 1 IHK & Inflasi Menurut Kelompok Pengeluaran (Format BRS BPS) */}
      {activeSubTab === 'tabel_kelompok' && (
        <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <CompactToolbar
            title={`Tabel 1 · IHK dan Tingkat Inflasi Menurut Kelompok Pengeluaran — ${activeRegionLabel}`}
            subtitle={`m-to-m, y-to-d, dan y-on-y (2022=100) · ${periodLabel} · Klik baris untuk filter komoditas`}
            primaryAction={{
              label: 'Export Excel',
              icon: <Download className="h-3.5 w-3.5" />,
              tone: 'secondary',
              onClick: handleExportTabel1Kelompok,
            }}
          />

          <div className="px-4 py-3 overflow-x-auto">
            <table className="w-full min-w-[780px] text-xs border-collapse">
              <thead>
                <tr className="bg-orange-500 text-white">
                  <th className="px-3 py-3 text-left font-bold align-middle min-w-[240px] border-r border-white/25">
                    Kelompok Pengeluaran
                  </th>
                  <th className="px-2.5 py-3 text-center font-bold align-middle leading-tight border-r border-white/25 w-[105px]">
                    <div>IHK</div>
                    <div>{prevYearPeriodLabel}</div>
                  </th>
                  <th className="px-2.5 py-3 text-center font-bold align-middle leading-tight border-r border-white/25 w-[105px]">
                    <div>IHK</div>
                    <div>{periodLabel}</div>
                  </th>
                  <th className="px-2.5 py-3 text-center font-bold align-middle leading-tight border-r border-white/25 w-[112px]">
                    <div>Tingkat Inflasi</div>
                    <div>m-to-m</div>
                    <div>{periodLabel}¹⁾</div>
                    <div>(%)</div>
                  </th>
                  <th className="px-2.5 py-3 text-center font-bold align-middle leading-tight border-r border-white/25 w-[112px]">
                    <div>Tingkat Inflasi</div>
                    <div>y-to-d</div>
                    <div>{periodLabel}²⁾</div>
                    <div>(%)</div>
                  </th>
                  <th className="px-2.5 py-3 text-center font-bold align-middle leading-tight border-r border-white/25 w-[112px]">
                    <div>Tingkat Inflasi</div>
                    <div>y-on-y</div>
                    <div>{periodLabel}³⁾</div>
                    <div>(%)</div>
                  </th>
                  <th className="px-2.5 py-3 text-center font-bold align-middle leading-tight border-r border-white/25 w-[112px]">
                    <div>Andil Inflasi</div>
                    <div>m-to-m</div>
                    <div>{periodLabel}</div>
                    <div>(%)</div>
                  </th>
                  <th className="px-2.5 py-3 text-center font-bold align-middle leading-tight w-[112px]">
                    <div>Andil Inflasi</div>
                    <div>y-on-y</div>
                    <div>{periodLabel}</div>
                    <div>(%)</div>
                  </th>
                </tr>
                <tr className="bg-orange-100/80 text-slate-700 text-[11px] font-semibold border-b border-orange-200">
                  <th className="px-3 py-1 text-center">(1)</th>
                  <th className="px-2.5 py-1 text-center">(2)</th>
                  <th className="px-2.5 py-1 text-center">(3)</th>
                  <th className="px-2.5 py-1 text-center">(4)</th>
                  <th className="px-2.5 py-1 text-center">(5)</th>
                  <th className="px-2.5 py-1 text-center">(6)</th>
                  <th className="px-2.5 py-1 text-center">(7)</th>
                  <th className="px-2.5 py-1 text-center">(8)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-amber-200/70">
                {!tabel1Data.umum && tabel1Data.rows.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="px-4 py-8 text-center text-slate-500">
                      Tidak ada data kelompok pengeluaran pada {periodLabel}.
                    </td>
                  </tr>
                ) : (
                  <>
                    {tabel1Data.umum && (
                      <tr
                        onClick={() => {
                          setSelectedKelompok('ALL');
                          setActiveSubTab('komoditas');
                        }}
                        title="Klik untuk tampilkan semua komoditas"
                        className="cursor-pointer bg-white hover:bg-orange-100/60 font-bold text-slate-900 border-b border-amber-300/80"
                      >
                        <td className="px-3 py-2.5">{tabel1Data.umum.kelompokNama}</td>
                        <td className="px-2.5 py-2.5 text-right font-mono tabular-nums whitespace-nowrap">
                          {formatBpsNumber(tabel1Data.umum.ihkPrevYear)}
                        </td>
                        <td className="px-2.5 py-2.5 text-right font-mono tabular-nums whitespace-nowrap">
                          {formatBpsNumber(tabel1Data.umum.ihkCurr)}
                        </td>
                        <td className="px-2.5 py-2.5 text-right font-mono tabular-nums whitespace-nowrap">
                          {formatBpsNumber(tabel1Data.umum.infMom)}
                        </td>
                        <td className="px-2.5 py-2.5 text-right font-mono tabular-nums whitespace-nowrap">
                          {formatBpsNumber(tabel1Data.umum.infYtd)}
                        </td>
                        <td className="px-2.5 py-2.5 text-right font-mono tabular-nums whitespace-nowrap">
                          {formatBpsNumber(tabel1Data.umum.infYoy)}
                        </td>
                        <td className="px-2.5 py-2.5 text-right font-mono tabular-nums whitespace-nowrap">
                          {formatBpsAndil(tabel1Data.umum.andilMom)}
                        </td>
                        <td className="px-2.5 py-2.5 text-right font-mono tabular-nums whitespace-nowrap">
                          {formatBpsAndil(tabel1Data.umum.andilYoy)}
                        </td>
                      </tr>
                    )}
                    {tabel1Data.rows.map((r, idx) => (
                      <tr
                        key={`t1-${r.kelompokKode}`}
                        onClick={() => {
                          setSelectedKelompok(r.kelompokKode);
                          setActiveSubTab('komoditas');
                        }}
                        title="Klik untuk filter komoditas kelompok ini"
                        className={`cursor-pointer text-slate-900 transition-colors hover:bg-orange-100/60 ${
                          idx % 2 === 0 ? 'bg-amber-50/75' : 'bg-white'
                        }`}
                      >
                        <td className="px-3 py-2 font-medium leading-snug">{r.kelompokNama}</td>
                        <td className="px-2.5 py-2 text-right font-mono tabular-nums whitespace-nowrap">
                          {formatBpsNumber(r.ihkPrevYear)}
                        </td>
                        <td className="px-2.5 py-2 text-right font-mono tabular-nums whitespace-nowrap">
                          {formatBpsNumber(r.ihkCurr)}
                        </td>
                        <td className="px-2.5 py-2 text-right font-mono tabular-nums whitespace-nowrap">
                          {formatBpsNumber(r.infMom)}
                        </td>
                        <td className="px-2.5 py-2 text-right font-mono tabular-nums whitespace-nowrap">
                          {formatBpsNumber(r.infYtd)}
                        </td>
                        <td className="px-2.5 py-2 text-right font-mono tabular-nums whitespace-nowrap">
                          {formatBpsNumber(r.infYoy)}
                        </td>
                        <td className="px-2.5 py-2 text-right font-mono tabular-nums whitespace-nowrap">
                          {formatBpsAndil(r.andilMom)}
                        </td>
                        <td className="px-2.5 py-2 text-right font-mono tabular-nums whitespace-nowrap">
                          {formatBpsAndil(r.andilYoy)}
                        </td>
                      </tr>
                    ))}
                  </>
                )}
              </tbody>
            </table>

            <div className="mt-3 pt-2 border-t border-slate-200 text-[11px] leading-relaxed text-slate-600 space-y-0.5">
              <div className="font-semibold text-slate-700">Keterangan:</div>
              <div>
                ¹⁾ Persentase perubahan IHK {periodLabel} terhadap IHK {prevMonthPeriodLabel}
              </div>
              <div>
                ²⁾ Persentase perubahan IHK {periodLabel} terhadap IHK Desember {prevYear}
              </div>
              <div>
                ³⁾ Persentase perubahan IHK {periodLabel} terhadap IHK {prevYearPeriodLabel}
              </div>
              <div>~0 = Data sangat kecil mendekati nol</div>
            </div>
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

      {/* Sub-Tab 4: Naskah BRS */}
      {activeSubTab === 'naskah' && (
        <BrsNaskahView
          records={records}
          tahun={filter.tahun}
          bulan={filter.bulan}
          activeRegion={activeRegion}
          activeRegionLabel={activeRegionLabel}
          nomorBrs={nomorBrs}
          onNomorBrsChange={setNomorBrs}
          tanggalRilis={tanggalRilis}
          onTanggalRilisChange={setTanggalRilis}
          judulBrs={judulBrs}
          customQrDataUrl={customQrDataUrl}
        />
      )}

      {/* Sub-Tab 5: Infografis BRS */}
      {activeSubTab === 'infografis' && (
        <BrsInfografisView
          records={records}
          tahun={filter.tahun}
          bulan={filter.bulan}
          activeRegion={activeRegion}
          activeRegionLabel={activeRegionLabel}
          nomorBrs={nomorBrs}
          onNomorBrsChange={setNomorBrs}
          tanggalRilis={tanggalRilis}
          onTanggalRilisChange={setTanggalRilis}
          customQrDataUrl={customQrDataUrl}
          onCustomQrChange={setCustomQrDataUrl}
        />
      )}

      {/* Sub-Tab 6: Full BRS (Complete Official A4 PDF Template) */}
      {activeSubTab === 'full_brs' && (
        <BrsFullDocumentView
          records={records}
          tahun={filter.tahun}
          bulan={filter.bulan}
          activeRegion={activeRegion}
          activeRegionLabel={activeRegionLabel}
          nomorBrs={nomorBrs}
          tanggalRilis={tanggalRilis}
          judulBrs={judulBrs}
          customQrDataUrl={customQrDataUrl}
        />
      )}
    </div>
  );
};
