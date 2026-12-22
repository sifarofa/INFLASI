import type { HierarchyNodeMeta, RegionCode } from '../types/inflasi';

export type PriceDirection = 'Naik' | 'Turun' | 'Stabil';

export const HARMONISASI_REGION_ORDER: RegionCode[] = [
  '6106', // Ketapang
  '6107', // Sintang
  '6111', // Kayong Utara
  '6171', // Pontianak
  '6172', // Singkawang
  '6100', // Kalbar
];

export const HARMONISASI_KABKOTA_ORDER: RegionCode[] = [
  '6106',
  '6107',
  '6111',
  '6171',
  '6172',
];

export const HARMONISASI_REGION_LABELS: Record<RegionCode, string> = {
  '6106': 'Ketapang',
  '6107': 'Sintang',
  '6111': 'Kayong Utara',
  '6171': 'Pontianak',
  '6172': 'Singkawang',
  '6100': 'Kalbar',
};

export interface HarmonisasiCommodityItem {
  no: number;
  nama: string;
  /** Verified 7-digit commodity code in masterHierarchy (Flag 3), or null if absent in base master */
  kode: string | null;
  /** Normalized alias strings used to match dynamically if uploaded via custom NK0 */
  aliases?: string[];
  /** Reference directions from attached file: Harmonisasi_Harga_Kalbar_M4_Desember_2026 */
  refDirections: Partial<Record<RegionCode, PriceDirection>>;
}

export const HARMONISASI_REFERENCE_LABEL = 'M4 Des 2026 (CSV)';

export const HARMONISASI_CSV_URL =
  '/assets/aistudio/Harmonisasi_Harga_Kalbar_M4_Desember_2026_60b3a471.csv';

/** Tolerance around RH = 100 to distinguish genuine change from floating-point noise */
export const RH_DIRECTION_EPSILON = 0.001;

export function classifyRhDirection(rh: number | null | undefined): PriceDirection | null {
  if (rh === null || rh === undefined || !Number.isFinite(rh) || rh <= 0) return null;
  if (rh > 100 + RH_DIRECTION_EPSILON) return 'Naik';
  if (rh < 100 - RH_DIRECTION_EPSILON) return 'Turun';
  return 'Stabil';
}

function normalizeName(input: string): string {
  return input.toUpperCase().replace(/[^A-Z0-9]/g, '');
}

/**
 * Exact 38 commodities from Harmonisasi_Harga_Kalbar_M4_Desember_2026_60b3a471.csv (rows 5–42),
 * preserving the original file order and verified master hierarchy codes.
 */
export const HARMONISASI_COMMODITIES: HarmonisasiCommodityItem[] = [
  {
    no: 1,
    nama: 'BAHAN BAKAR RUMAH TANGGA',
    kode: '0342002',
    refDirections: { '6106': 'Turun', '6107': 'Turun', '6111': 'Turun', '6171': 'Stabil', '6172': 'Naik', '6100': 'Turun' },
  },
  {
    no: 2,
    nama: 'BAWANG MERAH',
    kode: '0117137',
    refDirections: { '6106': 'Naik', '6107': 'Naik', '6111': 'Naik', '6171': 'Naik', '6172': 'Naik', '6100': 'Naik' },
  },
  {
    no: 3,
    nama: 'BAWANG PUTIH',
    kode: '0117138',
    refDirections: { '6106': 'Turun', '6107': 'Turun', '6111': 'Turun', '6171': 'Turun', '6172': 'Turun', '6100': 'Turun' },
  },
  {
    no: 4,
    nama: 'BENSIN',
    kode: '0622002',
    refDirections: { '6106': 'Stabil', '6107': 'Stabil', '6111': 'Stabil', '6171': 'Stabil', '6172': 'Stabil', '6100': 'Stabil' },
  },
  {
    no: 5,
    nama: 'BERAS',
    kode: '0111001',
    refDirections: { '6106': 'Turun', '6107': 'Turun', '6111': 'Naik', '6171': 'Naik', '6172': 'Naik', '6100': 'Turun' },
  },
  {
    no: 6,
    nama: 'CABAI MERAH',
    kode: '0117104',
    refDirections: { '6106': 'Naik', '6107': 'Turun', '6111': 'Naik', '6171': 'Turun', '6172': 'Turun', '6100': 'Naik' },
  },
  {
    no: 7,
    nama: 'CABAI RAWIT',
    kode: '0117105',
    refDirections: { '6106': 'Turun', '6107': 'Turun', '6111': 'Turun', '6171': 'Turun', '6172': 'Turun', '6100': 'Turun' },
  },
  {
    no: 8,
    nama: 'CAT TEMBOK',
    kode: '0321006',
    refDirections: { '6106': 'Stabil', '6107': 'Stabil', '6111': 'Naik', '6171': 'Naik', '6172': 'Stabil', '6100': 'Naik' },
  },
  {
    no: 9,
    nama: 'DAGING AYAM RAS',
    kode: '0112003',
    refDirections: { '6106': 'Turun', '6107': 'Turun', '6111': 'Stabil', '6171': 'Turun', '6172': 'Turun', '6100': 'Turun' },
  },
  {
    no: 10,
    nama: 'DAGING SAPI',
    kode: '0112008',
    refDirections: { '6106': 'Naik', '6107': 'Stabil', '6111': 'Stabil', '6171': 'Stabil', '6172': 'Stabil', '6100': 'Naik' },
  },
  {
    no: 11,
    nama: 'EMAS PERHIASAN',
    kode: '1121001',
    refDirections: { '6106': 'Turun', '6107': 'Naik', '6111': 'Turun', '6171': 'Turun', '6172': 'Turun', '6100': 'Turun' },
  },
  {
    no: 12,
    nama: 'GULA PASIR',
    kode: '0118001',
    refDirections: { '6106': 'Naik', '6107': 'Naik', '6111': 'Naik', '6171': 'Naik', '6172': 'Naik', '6100': 'Naik' },
  },
  {
    no: 13,
    nama: 'IKAN KEMBUNG',
    kode: '0113024',
    aliases: ['IKANKEMBUNG', 'IKANKEMBUNGIKANGEMBUNGIKANBANYARIKANGEMBOLOIKANASOASO'],
    refDirections: { '6106': 'Naik', '6107': 'Naik', '6111': 'Naik', '6171': 'Naik', '6172': 'Turun', '6100': 'Naik' },
  },
  {
    no: 14,
    nama: 'IKAN TONGKOL/ IKAN AMBU-AMBU',
    kode: '0113053',
    refDirections: { '6106': 'Naik', '6107': 'Naik', '6111': 'Naik', '6171': 'Naik', '6172': 'Turun', '6100': 'Naik' },
  },
  {
    no: 15,
    nama: 'JAGUNG MANIS',
    kode: '0117097',
    refDirections: { '6107': 'Naik', '6111': 'Stabil', '6171': 'Naik', '6172': 'Naik', '6100': 'Naik' },
  },
  {
    no: 16,
    nama: 'JERUK',
    kode: '0116050',
    refDirections: { '6106': 'Stabil', '6107': 'Stabil', '6111': 'Naik', '6171': 'Naik', '6172': 'Stabil', '6100': 'Naik' },
  },
  {
    no: 17,
    nama: 'KARET',
    kode: null,
    aliases: ['KARET', 'GETAHKARET'],
    refDirections: {},
  },
  {
    no: 18,
    nama: 'MIE KERING INSTANT',
    kode: '0111047',
    refDirections: { '6106': 'Naik', '6107': 'Stabil', '6111': 'Stabil', '6171': 'Stabil', '6172': 'Naik', '6100': 'Naik' },
  },
  {
    no: 19,
    nama: 'MINYAK GORENG',
    kode: '0115002',
    refDirections: { '6106': 'Turun', '6107': 'Naik', '6111': 'Turun', '6171': 'Turun', '6172': 'Turun', '6100': 'Turun' },
  },
  {
    no: 20,
    nama: 'PEMELIHARAAN/SERVICE',
    kode: '0623001',
    refDirections: { '6106': 'Stabil', '6107': 'Stabil', '6171': 'Stabil', '6172': 'Stabil', '6100': 'Stabil' },
  },
  {
    no: 21,
    nama: 'PISANG',
    kode: '0116007',
    refDirections: { '6106': 'Naik', '6107': 'Stabil', '6111': 'Stabil', '6171': 'Stabil', '6172': 'Stabil', '6100': 'Naik' },
  },
  {
    no: 22,
    nama: 'SAWI HIJAU',
    kode: '0117015',
    refDirections: { '6106': 'Turun', '6107': 'Turun', '6111': 'Turun', '6171': 'Naik', '6172': 'Turun', '6100': 'Turun' },
  },
  {
    no: 23,
    nama: 'SAWI PUTIH/PECAY/PITSAI',
    kode: null,
    aliases: ['SAWIPUTIHPECAYPITSAI', 'SAWIPUTIH', 'PECAY', 'PITSAI', 'POKCOY', 'PAKCOY'],
    refDirections: { '6171': 'Turun', '6172': 'Turun', '6100': 'Turun' },
  },
  {
    no: 24,
    nama: 'SAWIT',
    kode: null,
    aliases: ['SAWIT', 'KELAPASAWIT', 'TBSSAWIT'],
    refDirections: {},
  },
  {
    no: 25,
    nama: 'SEMEN',
    kode: '0321020',
    refDirections: { '6106': 'Stabil', '6107': 'Stabil', '6111': 'Naik', '6171': 'Naik', '6172': 'Naik', '6100': 'Naik' },
  },
  {
    no: 26,
    nama: 'SENG',
    kode: '0321029',
    refDirections: { '6106': 'Naik', '6107': 'Stabil', '6111': 'Stabil', '6171': 'Naik', '6172': 'Naik', '6100': 'Naik' },
  },
  {
    no: 27,
    nama: 'SIGARET KRETEK MESIN (SKM)',
    kode: '0141002',
    refDirections: { '6106': 'Naik', '6107': 'Naik', '6111': 'Naik', '6171': 'Naik', '6172': 'Naik', '6100': 'Naik' },
  },
  {
    no: 28,
    nama: 'SIGARET KRETEK TANGAN (SKT)',
    kode: '0141001',
    refDirections: { '6106': 'Turun', '6107': 'Turun', '6111': 'Naik', '6171': 'Naik', '6172': 'Naik', '6100': 'Naik' },
  },
  {
    no: 29,
    nama: 'SIGARET PUTIH MESIN (SPM)',
    kode: '0141003',
    refDirections: { '6106': 'Turun', '6107': 'Turun', '6111': 'Stabil', '6171': 'Stabil', '6172': 'Naik', '6100': 'Naik' },
  },
  {
    no: 30,
    nama: 'SUSU BUBUK',
    kode: '0114005',
    refDirections: { '6106': 'Turun', '6107': 'Turun', '6111': 'Stabil', '6171': 'Turun', '6172': 'Naik', '6100': 'Turun' },
  },
  {
    no: 31,
    nama: 'SUSU BUBUK UNTUK BALITA',
    kode: '0119039',
    refDirections: { '6106': 'Turun', '6107': 'Turun', '6111': 'Stabil', '6171': 'Turun', '6172': 'Naik', '6100': 'Turun' },
  },
  {
    no: 32,
    nama: 'TAHU MENTAH',
    kode: '0117174',
    refDirections: { '6107': 'Turun', '6111': 'Stabil', '6171': 'Stabil', '6172': 'Stabil', '6100': 'Turun' },
  },
  {
    no: 33,
    nama: 'TARIF GUNTING RAMBUT PRIA',
    kode: '1113002',
    refDirections: { '6106': 'Turun', '6107': 'Turun', '6111': 'Stabil', '6171': 'Stabil', '6172': 'Stabil', '6100': 'Stabil' },
  },
  {
    no: 34,
    nama: 'TELUR AYAM RAS',
    kode: '0114018',
    refDirections: { '6107': 'Turun', '6111': 'Naik', '6171': 'Turun', '6172': 'Turun', '6100': 'Turun' },
  },
  {
    no: 35,
    nama: 'TEMPE',
    kode: '0117176',
    refDirections: { '6106': 'Turun', '6107': 'Turun', '6111': 'Stabil', '6171': 'Stabil', '6172': 'Stabil', '6100': 'Naik' },
  },
  {
    no: 36,
    nama: 'TEPUNG TERIGU',
    kode: '0111008',
    refDirections: { '6107': 'Turun', '6111': 'Naik', '6171': 'Naik', '6172': 'Naik', '6100': 'Naik' },
  },
  {
    no: 37,
    nama: 'TOMAT',
    kode: '0117103',
    refDirections: { '6106': 'Turun', '6107': 'Turun', '6111': 'Naik', '6171': 'Naik', '6172': 'Naik', '6100': 'Naik' },
  },
  {
    no: 38,
    nama: 'UDANG BASAH',
    kode: '0113314',
    refDirections: { '6106': 'Turun', '6107': 'Turun', '6111': 'Stabil', '6171': 'Naik', '6172': 'Naik', '6100': 'Naik' },
  },
];

/**
 * Resolve a harmonisasi commodity against active hierarchy nodes (including custom NK0 nodes).
 */
export function resolveHarmonisasiNode(
  item: HarmonisasiCommodityItem,
  allNodes: HierarchyNodeMeta[]
): HierarchyNodeMeta | null {
  const flag3 = allNodes.filter((n) => n.flag === 3);
  if (item.kode) {
    const byCode = flag3.find((n) => n.kode === item.kode);
    if (byCode) return byCode;
  }

  const targets = [normalizeName(item.nama), ...(item.aliases ?? []).map(normalizeName)].filter(
    Boolean
  );

  for (const t of targets) {
    const exact = flag3.find((n) => normalizeName(n.nama) === t);
    if (exact) return exact;
  }

  for (const t of targets) {
    if (t.length < 5) continue;
    const partial = flag3.find((n) => normalizeName(n.nama).includes(t));
    if (partial) return partial;
  }

  return null;
}
