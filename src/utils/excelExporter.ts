import * as XLSX from 'xlsx';
import type {
  AngkaSementaraRow,
  CommodityQualityAverageRow,
  PeriodSelection,
  PriceAggregationMethod,
  QualityPriceSummaryRow,
  RangeAggregationBasis,
  RegionCode,
  RegionLKResult,
  RespondentFrequency,
  RespondentPriceObservation,
  TabelJejerRow,
  UploadFileKind,
} from '../types/inflasi';
import {
  formatPeriodLabel,
  getCurrentMonthLabel,
  getPrevMonthLabel,
  JEJER_COLUMN_ORDER,
  REGIONS,
} from '../data/regions';
import {
  formatShortMonthYear,
  toPeriodKey,
  type QualityRespondentDetailRow,
} from './qualityAverageCalculator';

function buildLKSheetAoA(result: RegionLKResult, period: PeriodSelection): unknown[][] {
  const prevLabel = getPrevMonthLabel(period);
  const currLabel = getCurrentMonthLabel(period);
  const desLabel = `Des ${result.ytdBaselineYear}`;
  const { umum } = result;

  const summaryRow: unknown[] = [
    result.regionCode,
    `TOTAL ${result.regionName.toUpperCase()}`,
    Number(umum.nk0.toFixed(2)),
    Number(umum.nkPrev.toFixed(2)),
    Number(umum.nkCurrent.toFixed(2)),
    100,
    100,
    Number(umum.rhCurrent.toFixed(6)),
    Number(umum.andilInflasi.toFixed(6)),
    Number(umum.ihkPrev.toFixed(4)),
    Number(umum.ihkCurrent.toFixed(4)),
    Number(umum.inflasi.toFixed(6)),
    umum.nkDesPrev !== null ? Number(umum.nkDesPrev.toFixed(2)) : '',
    umum.ihkDesPrev !== null ? Number(umum.ihkDesPrev.toFixed(4)) : '',
    umum.andilYtd !== null ? Number(umum.andilYtd.toFixed(6)) : '',
    umum.inflasiYtd !== null ? Number(umum.inflasiYtd.toFixed(6)) : '',
  ];

  const headerRow: unknown[] = [
    'Kode',
    'Komoditas / Hierarki',
    'Level',
    'NK0=SBH',
    `NK ${prevLabel}`,
    `NK ${currLabel}`,
    `%NK Thd Total ${prevLabel}`,
    `%NK Thd Total ${currLabel}`,
    `RH ${currLabel}`,
    'Andil MtM (%)',
    `IHK ${prevLabel}`,
    `IHK ${currLabel}`,
    'Inflasi MtM (%)',
    `NK ${desLabel}`,
    `IHK ${desLabel}`,
    'Andil YtD (%)',
    'Inflasi YtD (%)',
  ];

  const levelLabel = (flag: number) => {
    if (flag === 0) return 'UMUM';
    if (flag === 1) return 'KELOMPOK';
    if (flag === 2) return 'SUBKELOMPOK';
    return 'KOMODITAS';
  };

  const dataRows = result.rows.map((r) => [
    r.kode,
    r.nama,
    levelLabel(r.flag),
    Number(r.nk0.toFixed(2)),
    Number(r.nkPrev.toFixed(2)),
    Number(r.nkCurrent.toFixed(2)),
    Number(r.pctNkPrev.toFixed(6)),
    Number(r.pctNkCurrent.toFixed(6)),
    Number(r.rhCurrent.toFixed(6)),
    Number(r.andilInflasi.toFixed(6)),
    Number(r.ihkPrev.toFixed(6)),
    Number(r.ihkCurrent.toFixed(6)),
    Number(r.inflasi.toFixed(6)),
    r.nkDesPrev !== null ? Number(r.nkDesPrev.toFixed(2)) : '',
    r.ihkDesPrev !== null ? Number(r.ihkDesPrev.toFixed(4)) : '',
    r.andilYtd !== null ? Number(r.andilYtd.toFixed(6)) : '',
    r.inflasiYtd !== null ? Number(r.inflasiYtd.toFixed(6)) : '',
  ]);

  return [
    [`LEMBAR KERJA PENGHITUNGAN INFLASI IHK (2022=100) — ${result.regionCode} ${result.regionName.toUpperCase()} — ${formatPeriodLabel(period).toUpperCase()}`],
    [summaryRow[0], summaryRow[1], 'RINGKASAN', ...summaryRow.slice(2)],
    headerRow,
    ...dataRows,
  ];
}

function applyColumnWidths(ws: XLSX.WorkSheet) {
  ws['!cols'] = [
    { wch: 12 },
    { wch: 46 },
    { wch: 13 },
    { wch: 18 },
    { wch: 18 },
    { wch: 18 },
    { wch: 16 },
    { wch: 16 },
    { wch: 14 },
    { wch: 14 },
    { wch: 14 },
    { wch: 14 },
    { wch: 14 },
    { wch: 18 },
    { wch: 14 },
    { wch: 15 },
    { wch: 15 },
  ];
}

export function exportSingleRegionWorkbook(result: RegionLKResult, period: PeriodSelection): void {
  const wb = XLSX.utils.book_new();
  const aoa = buildLKSheetAoA(result, period);
  const ws = XLSX.utils.aoa_to_sheet(aoa);
  applyColumnWidths(ws);

  const safeSheetName = `${result.regionCode}_${result.regionName.replace(/[^a-zA-Z0-9 ]/g, '').slice(0, 24)}`;
  XLSX.utils.book_append_sheet(wb, ws, safeSheetName);

  const slug = formatPeriodLabel(period).replace(/\s+/g, '_');
  XLSX.writeFile(wb, `LK_IHK_${result.regionCode}_${slug}.xlsx`);
}

export function exportAllRegionsWorkbook(
  allResults: Record<RegionCode, RegionLKResult>,
  period: PeriodSelection
): void {
  const wb = XLSX.utils.book_new();
  const prevLabel = getPrevMonthLabel(period);
  const currLabel = getCurrentMonthLabel(period);
  const desYear = allResults['6100'].ytdBaselineYear;

  const summaryAoA: unknown[][] = [
    [`RINGKASAN MONITORING INFLASI KALIMANTAN BARAT (6100) & 5 KAB/KOTA — ${formatPeriodLabel(period).toUpperCase()}`],
    [],
    [
      'Kode Wilayah',
      'Nama Wilayah',
      'Status',
      'Jml Pakom',
      'NK0 (SBH 2022)',
      `NK ${prevLabel}`,
      `NK ${currLabel}`,
      `IHK ${prevLabel}`,
      `IHK ${currLabel}`,
      'RH Agregat',
      'Inflasi MtM (%)',
      `IHK Des ${desYear}`,
      'Prediksi Inflasi YtD (%)',
    ],
    ...REGIONS.map((reg) => {
      const res = allResults[reg.code];
      const u = res.umum;
      return [
        reg.code,
        reg.name,
        reg.isAggregated ? 'Agregasi Tertimbang Provinsi' : 'Kab/Kota IHK',
        res.pakomCount,
        Number(u.nk0.toFixed(2)),
        Number(u.nkPrev.toFixed(2)),
        Number(u.nkCurrent.toFixed(2)),
        Number(u.ihkPrev.toFixed(4)),
        Number(u.ihkCurrent.toFixed(4)),
        Number(u.rhCurrent.toFixed(6)),
        Number(u.inflasi.toFixed(6)),
        u.ihkDesPrev !== null ? Number(u.ihkDesPrev.toFixed(4)) : '',
        u.inflasiYtd !== null ? Number(u.inflasiYtd.toFixed(6)) : '',
      ];
    }),
  ];

  const summaryWs = XLSX.utils.aoa_to_sheet(summaryAoA);
  summaryWs['!cols'] = [
    { wch: 14 },
    { wch: 28 },
    { wch: 28 },
    { wch: 12 },
    { wch: 20 },
    { wch: 20 },
    { wch: 20 },
    { wch: 14 },
    { wch: 14 },
    { wch: 14 },
    { wch: 15 },
    { wch: 14 },
    { wch: 20 },
  ];
  XLSX.utils.book_append_sheet(wb, summaryWs, 'Ringkasan_Kalbar');

  for (const reg of REGIONS) {
    const res = allResults[reg.code];
    const ws = XLSX.utils.aoa_to_sheet(buildLKSheetAoA(res, period));
    applyColumnWidths(ws);
    const sheetTitle = `${reg.code}_${reg.shortName.replace(/\s+/g, '')}`.slice(0, 31);
    XLSX.utils.book_append_sheet(wb, ws, sheetTitle);
  }

  const slug = formatPeriodLabel(period).replace(/\s+/g, '_');
  XLSX.writeFile(wb, `LK_IHK_Kalbar_6100_Lengkap_${slug}.xlsx`);
}

export type JejerMetricExport =
  | 'andil'
  | 'andilBps'
  | 'inflasi'
  | 'andilYtd'
  | 'inflasiYtd'
  | 'rh'
  | 'ihk';

export function exportTabelJejerWorkbook(
  rows: TabelJejerRow[],
  period: PeriodSelection,
  metric: JejerMetricExport,
  allowedRegion?: RegionCode
): void {
  const wb = XLSX.utils.book_new();
  const labelMap: Record<JejerMetricExport, string> = {
    andil: 'Andil Inflasi MtM (%)',
    andilBps: 'Andil Inflasi MtM (bps / ×100)',
    inflasi: 'Inflasi MtM (%)',
    andilYtd: 'Prediksi Andil YtD (%)',
    inflasiYtd: 'Prediksi Inflasi YtD (%)',
    rh: 'Relatif Harga (RH)',
    ihk: 'IHK Berjalan',
  };

  const columnsToExport: RegionCode[] =
    allowedRegion && allowedRegion !== '6100' ? [allowedRegion] : JEJER_COLUMN_ORDER;

  const filteredRows =
    allowedRegion && allowedRegion !== '6100'
      ? rows.filter((r) => r.cells[allowedRegion]?.inPakom)
      : rows;

  const isYtdMetric = metric === 'andilYtd' || metric === 'inflasiYtd';

  const getCellVal = (cell: TabelJejerRow['cells'][RegionCode]): string | number => {
    if (!cell.inPakom) return '-';
    if (metric === 'andil') return Number((cell.andilInflasi ?? 0).toFixed(6));
    if (metric === 'andilBps') return Number(((cell.andilInflasi ?? 0) * 100).toFixed(4));
    if (metric === 'inflasi') return Number((cell.inflasi ?? 0).toFixed(6));
    if (metric === 'andilYtd') return cell.andilYtd !== null ? Number(cell.andilYtd.toFixed(6)) : '-';
    if (metric === 'inflasiYtd') return cell.inflasiYtd !== null ? Number(cell.inflasiYtd.toFixed(6)) : '-';
    if (metric === 'rh') return Number((cell.rhCurrent ?? 100).toFixed(6));
    return Number((cell.ihkCurrent ?? 0).toFixed(4));
  };

  const aoa: unknown[][] = [
    [
      `TABEL RINGKASAN ${labelMap[metric].toUpperCase()} (${allowedRegion ?? '6100 KALBAR'}) — ${formatPeriodLabel(
        period
      ).toUpperCase()}`,
    ],
    allowedRegion && allowedRegion !== '6100'
      ? [
          'Kode',
          'Komoditas / Hierarki',
          'Level',
          'Andil MtM (%)',
          'Andil MtM (bps)',
          'Inflasi MtM (%)',
          'Andil YtD (%)',
          'Inflasi YtD (%)',
          'RH (N)',
          'IHK (N)',
        ]
      : [
          'Kode',
          'Komoditas / Hierarki',
          'Level',
          ...columnsToExport.map((c) => {
            const info = REGIONS.find((r) => r.code === c);
            return `${info?.shortName ?? c} (${c})`;
          }),
          'Kab Naik',
          'Kab Turun',
          'Kab Tetap',
        ],
    ...filteredRows.map((r) =>
      allowedRegion && allowedRegion !== '6100'
        ? [
            r.kode,
            r.nama,
            r.flag === 0 ? 'UMUM' : r.flag === 1 ? 'KELOMPOK' : r.flag === 2 ? 'SUBKELOMPOK' : 'KOMODITAS',
            Number((r.cells[allowedRegion]?.andilInflasi ?? 0).toFixed(6)),
            Number(((r.cells[allowedRegion]?.andilInflasi ?? 0) * 100).toFixed(4)),
            Number((r.cells[allowedRegion]?.inflasi ?? 0).toFixed(6)),
            r.cells[allowedRegion]?.andilYtd !== null && r.cells[allowedRegion]?.andilYtd !== undefined
              ? Number((r.cells[allowedRegion]!.andilYtd as number).toFixed(6))
              : '-',
            r.cells[allowedRegion]?.inflasiYtd !== null && r.cells[allowedRegion]?.inflasiYtd !== undefined
              ? Number((r.cells[allowedRegion]!.inflasiYtd as number).toFixed(6))
              : '-',
            Number((r.cells[allowedRegion]?.rhCurrent ?? 100).toFixed(6)),
            Number((r.cells[allowedRegion]?.ihkCurrent ?? 0).toFixed(4)),
          ]
        : [
            r.kode,
            r.nama,
            r.flag === 0 ? 'UMUM' : r.flag === 1 ? 'KELOMPOK' : r.flag === 2 ? 'SUBKELOMPOK' : 'KOMODITAS',
            ...columnsToExport.map((c) => getCellVal(r.cells[c])),
            isYtdMetric ? r.upCountYtd : r.upCount,
            isYtdMetric ? r.downCountYtd : r.downCount,
            isYtdMetric ? r.flatCountYtd : r.flatCount,
          ]
    ),
  ];

  const ws = XLSX.utils.aoa_to_sheet(aoa);
  ws['!cols'] = [
    { wch: 12 },
    { wch: 44 },
    { wch: 13 },
    { wch: 14 },
    { wch: 14 },
    { wch: 14 },
    { wch: 14 },
    { wch: 14 },
    { wch: 15 },
    { wch: 14 },
    { wch: 10 },
    { wch: 10 },
  ];
  XLSX.utils.book_append_sheet(wb, ws, 'Tabel_Ringkasan');
  const slug = formatPeriodLabel(period).replace(/\s+/g, '_');
  XLSX.writeFile(wb, `Ringkasan_${allowedRegion ?? 'Kalbar'}_${slug}.xlsx`);
}

export function exportRespondentAnalysisWorkbook(
  observations: RespondentPriceObservation[],
  period: PeriodSelection,
  frequency: RespondentFrequency,
  regionCode: string
): void {
  const wb = XLSX.utils.book_new();
  const prevHeaders =
    frequency === 'MINGGUAN'
      ? ['Prev M1', 'Prev M2', 'Prev M3', 'Prev M4', 'Prev M5']
      : frequency === 'DWIMINGGUAN'
      ? ['Prev M1', 'Prev M3']
      : ['Bulan Sebelum'];
  const currHeaders =
    frequency === 'MINGGUAN'
      ? ['Curr M1', 'Curr M2', 'Curr M3', 'Curr M4', 'Curr M5']
      : frequency === 'DWIMINGGUAN'
      ? ['Curr M1', 'Curr M3']
      : ['Bulan Berjalan'];

  const aoa: unknown[][] = [
    [`ANALISIS RH LEVEL RESPONDEN (${frequency}) — WILAYAH ${regionCode} — ${formatPeriodLabel(period).toUpperCase()}`],
    [
      'Kode Komoditas',
      'Komoditas',
      'Kode Kualitas',
      'Kualitas',
      'Bobot Kualitas',
      'Jenis Pasar',
      'Pasar',
      'Nama Responden',
      ...prevHeaders,
      ...currHeaders,
      'Rata2 Geometri N-1',
      'Rata2 Geometri N',
      'RH Responden',
      'Perubahan (%)',
      'Status Perbaikan',
      'Catatan',
    ],
    ...observations.map((o) => [
      o.kodeKomoditas,
      o.komoditas,
      o.kodeKualitas,
      o.kualitas,
      o.bobotKualitas,
      o.jenisPasar,
      o.pasar,
      o.namaResponden,
      ...o.prevPrices.map((p) => p ?? ''),
      ...o.currPrices.map((p) => p ?? ''),
      o.prevAvgPrice ? Number(o.prevAvgPrice.toFixed(2)) : '',
      o.currAvgPrice ? Number(o.currAvgPrice.toFixed(2)) : '',
      o.priceRelative ? Number(o.priceRelative.toFixed(4)) : '',
      o.priceRelative ? Number((o.priceRelative - 100).toFixed(4)) : '',
      o.hargaDiperbaiki && o.perluPerbaikan
        ? 'HARGA DIPERBAIKI + PERLU PERBAIKAN'
        : o.hargaDiperbaiki
        ? 'HARGA DIPERBAIKI'
        : o.perluPerbaikan
        ? 'PERLU PERBAIKAN'
        : 'Normal',
      o.catatan ?? '',
    ]),
  ];

  const ws = XLSX.utils.aoa_to_sheet(aoa);
  XLSX.utils.book_append_sheet(wb, ws, `RH_Responden_${frequency}`);
  const slug = formatPeriodLabel(period).replace(/\s+/g, '_');
  XLSX.writeFile(wb, `Analisis_RH_Responden_${frequency}_${regionCode}_${slug}.xlsx`);
}

export function exportUploadTemplateWorkbook(
  kind: UploadFileKind,
  regionLK: RegionLKResult,
  period: PeriodSelection
): void {
  const wb = XLSX.utils.book_new();
  const cityLabel = regionLK.regionName
    .replace(/^(KABUPATEN|KOTA)\s+/i, '')
    .toUpperCase();

  if (kind === 'NK0') {
    const aoa: unknown[][] = [
      ['Kode Kota', 'Kota', 'Kel', 'Kelompok', 'IN', 'GAB', 'NK0=SBH2022'],
      ...regionLK.rows.map((r) => [
        regionLK.regionCode,
        cityLabel,
        r.kode,
        r.nama,
        r.flag,
        `${regionLK.regionCode}${r.flag}`,
        Number(r.nk0.toFixed(2)),
      ]),
    ];
    const ws = XLSX.utils.aoa_to_sheet(aoa);
    ws['!cols'] = [
      { wch: 11 },
      { wch: 18 },
      { wch: 12 },
      { wch: 44 },
      { wch: 6 },
      { wch: 10 },
      { wch: 22 },
    ];
    XLSX.utils.book_append_sheet(wb, ws, `Template_NK0_${regionLK.regionCode}`);
    XLSX.writeFile(wb, `Template_NK0_${regionLK.regionCode}.xlsx`);
    return;
  }

  if (kind === 'NK_PREV') {
    const prevMonthNum = period.month === 1 ? 12 : period.month - 1;
    const prevYear = period.month === 1 ? period.year - 1 : period.year;
    const prevMonthStr = String(prevMonthNum).padStart(2, '0');

    const aoa: unknown[][] = [
      ['', '', '', 'Tabel Indeks Jejer Inflasi (2022=100)'],
      [],
      ['Tahun', 'Bulan', 'Kode Kota', 'Nama Kota', 'Kode Komoditas', 'Nama Komoditas', 'Flag', 'NK'],
      ...regionLK.rows.map((r) => [
        prevYear,
        prevMonthStr,
        regionLK.regionCode,
        cityLabel,
        r.kode,
        r.nama,
        r.flag,
        Number(r.nkPrev.toFixed(2)),
      ]),
    ];
    const ws = XLSX.utils.aoa_to_sheet(aoa);
    ws['!cols'] = [
      { wch: 8 },
      { wch: 8 },
      { wch: 11 },
      { wch: 18 },
      { wch: 16 },
      { wch: 44 },
      { wch: 8 },
      { wch: 22 },
    ];
    XLSX.utils.book_append_sheet(wb, ws, `Template_NK_${regionLK.regionCode}`);
    XLSX.writeFile(wb, `Template_NK_${regionLK.regionCode}_${prevYear}_${prevMonthStr}.xlsx`);
    return;
  }

  const currMonthLabel = getCurrentMonthLabel(period);
  const aoa: unknown[][] = [
    ['Tabel RH per Komoditas'],
    ['Kuesioner', 'Kode Komoditas', 'Nama Komoditas', 'Bulan Sebelum', currMonthLabel, 'RH'],
    ...regionLK.commodities.map((c) => [
      c.kuesioner ?? 'HK-1.1',
      c.kode,
      c.nama,
      '',
      '',
      Number(c.rhCurrent.toFixed(6)),
    ]),
  ];
  const ws = XLSX.utils.aoa_to_sheet(aoa);
  ws['!cols'] = [
    { wch: 12 },
    { wch: 16 },
    { wch: 44 },
    { wch: 16 },
    { wch: 16 },
    { wch: 16 },
  ];
  XLSX.utils.book_append_sheet(wb, ws, `Template_RH_${regionLK.regionCode}`);
  const slug = formatPeriodLabel(period).replace(/\s+/g, '_');
  XLSX.writeFile(wb, `Template_RH_${regionLK.regionCode}_${slug}.xlsx`);
}

export function exportRespondentTemplateWorkbook(frequency: RespondentFrequency): void {
  const wb = XLSX.utils.book_new();
  const titleMap: Record<RespondentFrequency, string> = {
    MINGGUAN: 'Tabel Harga per Responden (Mingguan)',
    DWIMINGGUAN: 'Tabel Harga per Responden (Dwimingguan)',
    BULANAN: 'Tabel Harga per Responden (Bulanan)',
  };
  const periodHeaders =
    frequency === 'MINGGUAN'
      ? ['M1', 'M2', 'M3', 'M4', 'M5', 'M1', 'M2', 'M3', 'M4', 'M5']
      : frequency === 'DWIMINGGUAN'
      ? ['M1', 'M3', 'M1', 'M3']
      : ['Bulan Sebelum', 'Bulan Berjalan'];

  const sampleRow =
    frequency === 'MINGGUAN'
      ? ['0111001', 'BERAS', '0111001263', '0.00', 'CONTOH KUALITAS 1 KG', '1.00', 'Tradisional', '0.50', 'PASAR UTAMA', 'TOKO CONTOH', 18000, 18000, 18000, 18000, '', 18200, 18200, 18200, 18200, '']
      : frequency === 'DWIMINGGUAN'
      ? ['0111047', 'MIE KERING INSTANT', '0111047030', '0.00', 'CONTOH MIE 75 GR', '1.00', 'Tradisional', '0.50', 'PASAR UTAMA', 'TOKO CONTOH', 3300, 3300, 3400, 3400]
      : ['0111013', 'BISKUIT', '0111013009', '0.33', 'CONTOH BISKUIT 140 GR', '0.50', 'Modern/Swalayan', '0.00', 'SWALAYAN CONTOH', 'Toko Contoh', 8500, 8600];

  const aoa: unknown[][] = [
    [titleMap[frequency]],
    [
      'Kode Komoditas',
      'Komoditas',
      'Kode Kualitas',
      'Bobot Kualitas',
      'Kualitas',
      'Bobot Jenis Pasar',
      'Jenis Pasar',
      'Bobot Pasar',
      'Pasar',
      'Nama Responden',
      ...periodHeaders,
    ],
    sampleRow,
  ];
  const ws = XLSX.utils.aoa_to_sheet(aoa);
  XLSX.utils.book_append_sheet(wb, ws, `Template_${frequency}`);
  XLSX.writeFile(wb, `Template_Harga_Responden_${frequency}.xlsx`);
}

export interface ExportRankingRow {
  rank: number;
  row: AngkaSementaraRow;
  rankLevelLabel: string;
  rankAllLabel: string;
}

export function exportAngkaSementaraRankingWorkbook(params: {
  title: string;
  commodityLabel: string;
  scopeLabel: string;
  rows: ExportRankingRow[];
  kalbarRows: ExportRankingRow[];
}): void {
  const wb = XLSX.utils.book_new();

  const kalbarSheetAoA: unknown[][] = [
    [`DETEKSI RANKING KALBAR — ${params.commodityLabel.toUpperCase()}`],
    [params.title],
    ['Rank Lingkup', 'Rank Gabungan', 'Kd.Kota', 'Nama Wilayah', 'Flag Kalbar', 'Kode', 'Komoditas', 'IHK', 'INF(MOM)', 'INF(YTD)', 'INF(YOY)', 'ANDIL(MOM)', 'ANDIL(YTD)', 'ANDIL(YOY)'],
    ...params.kalbarRows.map((item) => [
      item.rankLevelLabel,
      item.rankAllLabel,
      item.row.kdKota,
      item.row.namaKota,
      item.row.kalbarFlag === 'PROV_KALBAR' ? 'Provinsi Kalimantan Barat' : 'Kab/Kota Kalimantan Barat',
      item.row.kode,
      item.row.nama,
      item.row.ihk,
      item.row.infMom,
      item.row.infYtd,
      item.row.infYoy,
      item.row.andilMom,
      item.row.andilYtd,
      item.row.andilYoy,
    ]),
  ];
  const wsKalbar = XLSX.utils.aoa_to_sheet(kalbarSheetAoA);
  XLSX.utils.book_append_sheet(wb, wsKalbar, 'Kalbar_Highlight');

  const fullSheetAoA: unknown[][] = [
    [`PERINGKAT ${params.scopeLabel.toUpperCase()} — ${params.commodityLabel.toUpperCase()}`],
    [params.title],
    ['No. Urut', 'Rank Lingkup', 'Rank Gabungan', 'Kd.Kota', 'Nama Wilayah', 'Tingkat', 'Flag Kalbar', 'Kode', 'Nama', 'Flag', 'IHK', 'INF(MOM)', 'INF(YTD)', 'INF(YOY)', 'ANDIL(MOM)', 'ANDIL(YTD)', 'ANDIL(YOY)'],
    ...params.rows.map((item) => [
      item.rank,
      item.rankLevelLabel,
      item.rankAllLabel,
      item.row.kdKota,
      item.row.namaKota,
      item.row.regionLevel,
      item.row.kalbarFlag === 'PROV_KALBAR'
        ? 'Provinsi Kalbar'
        : item.row.kalbarFlag === 'KABKOTA_KALBAR'
          ? 'Kab/Kota Kalbar'
          : 'Luar Kalbar',
      item.row.kode,
      item.row.nama,
      item.row.flag,
      item.row.ihk,
      item.row.infMom,
      item.row.infYtd,
      item.row.infYoy,
      item.row.andilMom,
      item.row.andilYtd,
      item.row.andilYoy,
    ]),
  ];
  const wsFull = XLSX.utils.aoa_to_sheet(fullSheetAoA);
  XLSX.utils.book_append_sheet(wb, wsFull, 'Ranking_INF_MOM');

  const safeSlug = params.commodityLabel.replace(/[^a-zA-Z0-9]+/g, '_').slice(0, 32);
  XLSX.writeFile(wb, `Ranking_INF_MOM_${safeSlug}.xlsx`);
}

function makePriceCell(val: number | null, formula?: string): unknown {
  if (val === null || !Number.isFinite(val)) {
    return '';
  }
  const rounded = Number(val.toFixed(2));
  if (formula) {
    return { t: 'n', v: rounded, f: formula, z: '#,##0.00' };
  }
  return { t: 'n', v: rounded, z: '#,##0.00' };
}

export function exportQualityAverageWorkbook(params: {
  regionLabel: string;
  marketTypeLabel?: string;
  startPeriod: PeriodSelection;
  endPeriod: PeriodSelection;
  periods: PeriodSelection[];
  method: PriceAggregationMethod;
  basis: RangeAggregationBasis;
  qualityRows: QualityPriceSummaryRow[];
  commodityRows: CommodityQualityAverageRow[];
  detailRows: QualityRespondentDetailRow[];
}): void {
  const {
    regionLabel,
    marketTypeLabel,
    startPeriod,
    endPeriod,
    periods,
    method,
    basis,
    qualityRows,
    commodityRows,
    detailRows,
  } = params;

  const wb = XLSX.utils.book_new();
  const methodLabel = method === 'GEOMETRIC' ? 'Rata-Rata Geometrik (BPS)' : 'Rata-Rata Aritmatika';
  const basisLabel =
    basis === 'MONTHLY_AVERAGE'
      ? 'Rata-Rata antar Bulan (Bobot Bulan Sama)'
      : 'Rata-Rata Seluruh Observasi Responden';
  const marketLabel = marketTypeLabel && marketTypeLabel !== 'ALL' ? marketTypeLabel : 'Semua Jenis Pasar';
  const periodRangeLabel = `${formatShortMonthYear(startPeriod)} s.d. ${formatShortMonthYear(endPeriod)}`;
  const monthHeaders = periods.map((p) => formatShortMonthYear(p));
  const excelAggFn = method === 'GEOMETRIC' ? 'GEOMEAN' : 'AVERAGE';

  const firstMonthColIdx = 8; // 0-based index: cols 0..7 are fixed descriptors
  const lastMonthColIdx = firstMonthColIdx + Math.max(0, periods.length - 1);
  const firstMonthCol = XLSX.utils.encode_col(firstMonthColIdx);
  const lastMonthCol = XLSX.utils.encode_col(lastMonthColIdx);

  // Sheet 1: Rata2_per_Kualitas
  const qualAoA: unknown[][] = [
    [`REKAPITULASI RATA-RATA HARGA BERDASARKAN KUALITAS KOMODITAS — ${regionLabel.toUpperCase()}`],
    [
      `Rentang Periode: ${periodRangeLabel} | Jenis Pasar: ${marketLabel} | Metode: ${methodLabel} | Basis: ${basisLabel} | Kualitas Terpilih: ${qualityRows.length} | Komoditas: ${commodityRows.length}`,
    ],
    [],
    [
      'No',
      'Kode Wilayah',
      'Wilayah',
      'Frekuensi',
      'Kode Komoditas',
      'Komoditas',
      'Kode Kualitas',
      'Kualitas',
      ...monthHeaders,
      'Jml Bulan Aktif',
      'Jml Observasi',
      'Rata-Rata Harga',
      'Min Bulanan',
      'Maks Bulanan',
      'Perubahan Awal-Akhir (%)',
    ],
    ...qualityRows.map((row, idx) => {
      const excelRow = 5 + idx; // 1-indexed Excel row number
      const monthCells = periods.map((p) => {
        const cell = row.monthlyMap[toPeriodKey(p)];
        return makePriceCell(cell?.avgPrice ?? null);
      });
      const rangeFormula =
        basis === 'MONTHLY_AVERAGE' && periods.length > 0
          ? `IFERROR(${excelAggFn}(${firstMonthCol}${excelRow}:${lastMonthCol}${excelRow}),"")`
          : undefined;
      const minFormula =
        periods.length > 0
          ? `IFERROR(MIN(${firstMonthCol}${excelRow}:${lastMonthCol}${excelRow}),"")`
          : undefined;
      const maxFormula =
        periods.length > 0
          ? `IFERROR(MAX(${firstMonthCol}${excelRow}:${lastMonthCol}${excelRow}),"")`
          : undefined;

      return [
        idx + 1,
        row.regionCode,
        row.regionName,
        row.frequency,
        row.kodeKomoditas,
        row.komoditas,
        row.kodeKualitas,
        row.kualitas,
        ...monthCells,
        row.activeMonthCount,
        row.totalObsCount,
        makePriceCell(row.rangeAvgPrice, rangeFormula),
        makePriceCell(row.minPrice, minFormula),
        makePriceCell(row.maxPrice, maxFormula),
        row.pctChange !== null ? { t: 'n', v: Number(row.pctChange.toFixed(2)), z: '0.00' } : '',
      ];
    }),
  ];

  const wsQual = XLSX.utils.aoa_to_sheet(qualAoA);
  wsQual['!cols'] = [
    { wch: 5 },
    { wch: 12 },
    { wch: 14 },
    { wch: 13 },
    { wch: 14 },
    { wch: 30 },
    { wch: 14 },
    { wch: 34 },
    ...periods.map(() => ({ wch: 14 })),
    { wch: 14 },
    { wch: 14 },
    { wch: 18 },
    { wch: 15 },
    { wch: 15 },
    { wch: 20 },
  ];
  XLSX.utils.book_append_sheet(wb, wsQual, 'Rata2_per_Kualitas');

  // Sheet 2: Rata2_per_Komoditas (dihitung hanya dari kualitas yang dipilih)
  const commAoA: unknown[][] = [
    [`REKAPITULASI RATA-RATA HARGA PER KOMODITAS (KUALITAS TERPILIH) — ${regionLabel.toUpperCase()}`],
    [
      `Rentang Periode: ${periodRangeLabel} | Jenis Pasar: ${marketLabel} | Metode: ${methodLabel} | Basis: ${basisLabel} | Komoditas: ${commodityRows.length}`,
    ],
    [],
    [
      'No',
      'Kode Wilayah',
      'Wilayah',
      'Frekuensi',
      'Kode Komoditas',
      'Komoditas',
      'Jml Kualitas Terpilih',
      'Daftar Kualitas Terpilih',
      ...monthHeaders,
      'Jml Bulan Aktif',
      'Jml Observasi',
      'Rata-Rata Harga',
      'Min Bulanan',
      'Maks Bulanan',
      'Perubahan Awal-Akhir (%)',
    ],
    ...commodityRows.map((row, idx) => {
      const excelRow = 5 + idx;
      const monthCells = periods.map((p) => {
        const cell = row.monthlyMap[toPeriodKey(p)];
        return makePriceCell(cell?.avgPrice ?? null);
      });
      const rangeFormula =
        basis === 'MONTHLY_AVERAGE' && periods.length > 0
          ? `IFERROR(${excelAggFn}(${firstMonthCol}${excelRow}:${lastMonthCol}${excelRow}),"")`
          : undefined;
      const minFormula =
        periods.length > 0
          ? `IFERROR(MIN(${firstMonthCol}${excelRow}:${lastMonthCol}${excelRow}),"")`
          : undefined;
      const maxFormula =
        periods.length > 0
          ? `IFERROR(MAX(${firstMonthCol}${excelRow}:${lastMonthCol}${excelRow}),"")`
          : undefined;

      return [
        idx + 1,
        row.regionCode,
        row.regionName,
        row.frequency,
        row.kodeKomoditas,
        row.komoditas,
        row.selectedQualityCount,
        row.selectedQualityNames.join('; '),
        ...monthCells,
        row.activeMonthCount,
        row.totalObsCount,
        makePriceCell(row.rangeAvgPrice, rangeFormula),
        makePriceCell(row.minPrice, minFormula),
        makePriceCell(row.maxPrice, maxFormula),
        row.pctChange !== null ? { t: 'n', v: Number(row.pctChange.toFixed(2)), z: '0.00' } : '',
      ];
    }),
  ];

  const wsComm = XLSX.utils.aoa_to_sheet(commAoA);
  wsComm['!cols'] = [
    { wch: 5 },
    { wch: 12 },
    { wch: 14 },
    { wch: 13 },
    { wch: 14 },
    { wch: 30 },
    { wch: 18 },
    { wch: 44 },
    ...periods.map(() => ({ wch: 14 })),
    { wch: 14 },
    { wch: 14 },
    { wch: 18 },
    { wch: 15 },
    { wch: 15 },
    { wch: 20 },
  ];
  XLSX.utils.book_append_sheet(wb, wsComm, 'Rata2_per_Komoditas');

  // Sheet 3: Rincian_Responden (Audit trail observasi untuk kualitas terpilih)
  const detailAoA: unknown[][] = [
    [`RINCIAN OBSERVASI RESPONDEN (KUALITAS TERPILIH) — ${regionLabel.toUpperCase()}`],
    [`Rentang Periode: ${periodRangeLabel} | Jenis Pasar: ${marketLabel} | Total Observasi: ${detailRows.length}`],
    [],
    [
      'Periode',
      'Kode Wilayah',
      'Wilayah',
      'Frekuensi',
      'Kode Komoditas',
      'Komoditas',
      'Kode Kualitas',
      'Kualitas',
      'Jenis Pasar',
      'Pasar',
      'Nama Responden',
      'Harga Rata2',
      'Curr 1',
      'Curr 2',
      'Curr 3',
      'Curr 4',
      'Curr 5',
      'Status Perbaikan',
      'Catatan',
    ],
    ...detailRows.map((d) => [
      d.periodLabel,
      d.regionCode,
      d.regionName,
      d.frequency,
      d.kodeKomoditas,
      d.komoditas,
      d.kodeKualitas,
      d.kualitas,
      d.jenisPasar,
      d.pasar,
      d.namaResponden,
      makePriceCell(d.price),
      makePriceCell(d.weeklyPrices[0] ?? null),
      makePriceCell(d.weeklyPrices[1] ?? null),
      makePriceCell(d.weeklyPrices[2] ?? null),
      makePriceCell(d.weeklyPrices[3] ?? null),
      makePriceCell(d.weeklyPrices[4] ?? null),
      d.hargaDiperbaiki ? 'Harga Diedit' : d.perluPerbaikan ? 'Perlu Perbaikan' : 'Normal',
      d.catatan,
    ]),
  ];

  const wsDetail = XLSX.utils.aoa_to_sheet(detailAoA);
  wsDetail['!cols'] = [
    { wch: 12 },
    { wch: 12 },
    { wch: 14 },
    { wch: 13 },
    { wch: 14 },
    { wch: 28 },
    { wch: 14 },
    { wch: 32 },
    { wch: 16 },
    { wch: 22 },
    { wch: 24 },
    { wch: 15 },
    { wch: 12 },
    { wch: 12 },
    { wch: 12 },
    { wch: 12 },
    { wch: 12 },
    { wch: 16 },
    { wch: 30 },
  ];
  XLSX.utils.book_append_sheet(wb, wsDetail, 'Rincian_Responden');

  const regSlug = regionLabel.replace(/[^a-zA-Z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 20);
  const marketSlug =
    marketTypeLabel && marketTypeLabel !== 'ALL'
      ? `_${marketTypeLabel.replace(/[^a-zA-Z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 16)}`
      : '';
  const startSlug = `${startPeriod.year}-${String(startPeriod.month).padStart(2, '0')}`;
  const endSlug = `${endPeriod.year}-${String(endPeriod.month).padStart(2, '0')}`;
  XLSX.writeFile(wb, `Rata2_Harga_Kualitas_${regSlug}${marketSlug}_${startSlug}_sd_${endSlug}.xlsx`);
}

export interface ExportHarmonisasiRow {
  no: number;
  kode: string;
  nama: string;
  statusPakom: string;
  regions: Record<
    RegionCode,
    {
      inPakom: boolean;
      rh: number | null;
      direction: 'Naik' | 'Turun' | 'Stabil' | null;
      refDirection: 'Naik' | 'Turun' | 'Stabil' | null;
    }
  >;
  naikCount: number;
  turunCount: number;
  stabilCount: number;
}

export function exportHarmonisasiMatrixWorkbook(params: {
  period: PeriodSelection;
  regionOrder: RegionCode[];
  regionLabels: Record<RegionCode, string>;
  rows: ExportHarmonisasiRow[];
  includeCsvRef?: boolean;
}): void {
  const { period, regionOrder, regionLabels, rows, includeCsvRef = false } = params;
  const wb = XLSX.utils.book_new();
  const periodLabel = formatPeriodLabel(period);

  // Sheet 1: Matriks RH + Arah (live)
  const aoa: unknown[][] = [
    [`MATRIKS RH & ARAH PERUBAHAN HARGA (HARMONISASI) — ${periodLabel.toUpperCase()}`],
    [
      'Keterangan: Naik jika RH > 100,001 | Turun jika RH < 99,999 | Stabil jika RH ≈ 100,000 | Kosong jika tidak ada di Pakom wilayah',
    ],
    [],
    [
      'No.',
      'Kode',
      'Komoditas',
      ...regionOrder.flatMap((code) => [
        `${regionLabels[code]} (${code}) RH`,
        `${regionLabels[code]} (${code}) Arah`,
      ]),
      'Kab Naik',
      'Kab Turun',
      'Kab Stabil',
      'Catatan',
    ],
    ...rows.map((r) => [
      r.no,
      r.kode || '-',
      r.nama,
      ...regionOrder.flatMap((code) => {
        const cell = r.regions[code];
        if (!cell?.inPakom || cell.rh === null) return ['', ''];
        return [Number(cell.rh.toFixed(4)), cell.direction ?? ''];
      }),
      r.naikCount,
      r.turunCount,
      r.stabilCount,
      r.statusPakom,
    ]),
  ];

  // Summary count rows
  const countRow = (label: string, target: 'Naik' | 'Turun' | 'Stabil') => [
    '',
    '',
    label,
    ...regionOrder.flatMap((code) => [
      '',
      rows.filter((r) => r.regions[code]?.direction === target).length,
    ]),
    '',
    '',
    '',
    '',
  ];
  aoa.push(
    [],
    countRow('JUMLAH NAIK', 'Naik'),
    countRow('JUMLAH TURUN', 'Turun'),
    countRow('JUMLAH STABIL', 'Stabil')
  );

  const wsMatrix = XLSX.utils.aoa_to_sheet(aoa);
  wsMatrix['!cols'] = [
    { wch: 5 },
    { wch: 10 },
    { wch: 32 },
    ...regionOrder.flatMap(() => [{ wch: 12 }, { wch: 10 }]),
    { wch: 10 },
    { wch: 10 },
    { wch: 10 },
    { wch: 22 },
  ];
  XLSX.utils.book_append_sheet(wb, wsMatrix, 'Matriks_RH_Arah');

  // Sheet 2: Format Ringkas Arah (menyerupai format CSV harmonisasi)
  const dirAoA: unknown[][] = [
    [`ARAH PERUBAHAN HARGA — ${periodLabel.toUpperCase()}`],
    [],
    [
      'No.',
      'Komoditi',
      ...regionOrder.map((code) => regionLabels[code]),
      ...(includeCsvRef ? regionOrder.map((code) => `CSV Ref ${regionLabels[code]}`) : []),
      'Keterangan',
    ],
    ...rows.map((r) => [
      r.no,
      r.nama,
      ...regionOrder.map((code) => r.regions[code]?.direction ?? ''),
      ...(includeCsvRef ? regionOrder.map((code) => r.regions[code]?.refDirection ?? '') : []),
      r.statusPakom,
    ]),
  ];
  const wsDir = XLSX.utils.aoa_to_sheet(dirAoA);
  wsDir['!cols'] = [
    { wch: 5 },
    { wch: 32 },
    ...regionOrder.map(() => ({ wch: 14 })),
    ...(includeCsvRef ? regionOrder.map(() => ({ wch: 16 })) : []),
    { wch: 24 },
  ];
  XLSX.utils.book_append_sheet(wb, wsDir, 'Arah_Ringkas');

  const slug = periodLabel.replace(/\s+/g, '_');
  XLSX.writeFile(wb, `Matriks_RH_Harmonisasi_${slug}.xlsx`);
}
