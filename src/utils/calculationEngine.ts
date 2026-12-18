import type {
  CommodityInputRow,
  HierarchyNodeMeta,
  KabKotaCode,
  LKCalculatedRow,
  PeriodSelection,
  RegionCode,
  RegionLKResult,
  TabelJejerCell,
  TabelJejerRow,
  YtdBaselineSource,
} from '../types/inflasi';
import { HIERARCHY_NODES } from '../data/masterHierarchy';
import { EXTRA_KALBAR_NODES, getRegionInfo, KAB_KOTA_CODES } from '../data/regions';

export function buildMergedHierarchy(
  customNodes: Record<string, HierarchyNodeMeta> = {}
): HierarchyNodeMeta[] {
  const byCode = new Map<string, HierarchyNodeMeta>();
  for (const n of HIERARCHY_NODES) {
    byCode.set(n.kode, n);
  }
  for (const n of EXTRA_KALBAR_NODES) {
    if (!byCode.has(n.kode)) byCode.set(n.kode, n);
  }
  for (const n of Object.values(customNodes)) {
    byCode.set(n.kode, n);
  }

  // Keep canonical hierarchy sort order by code ('0' first, then hierarchical lexicographical order)
  return Array.from(byCode.values()).sort((a, b) => {
    if (a.kode === '0') return -1;
    if (b.kode === '0') return 1;
    return a.kode.localeCompare(b.kode);
  });
}

export interface YtdCalculationContext {
  nkDesPrevMap: Record<string, number>;
  nkCurrForYtdMap: Record<string, number>;
  nk0ForYtdMap?: Record<string, number>;
  ytdRegionsReadyCount: number;
  ytdBaselineSource?: YtdBaselineSource;
}

export function isUninitializedRegionSkeleton(
  inputs: Record<string, CommodityInputRow>
): boolean {
  const rows = Object.values(inputs);
  if (rows.length === 0) return true;
  for (const item of rows) {
    if (item.nk0 <= 0) continue;
    const nkPrevDiff = Math.abs(item.nkPrev - item.nk0);
    const nkTol = Math.max(0.01, item.nk0 * 1e-6);
    const rhDiff = Math.abs(item.rhCurrent - 100);
    if (nkPrevDiff > nkTol || rhDiff > 1e-6) {
      return false;
    }
  }
  return true;
}

export function buildLKFromCommodityTotals(
  regionCode: RegionCode,
  period: PeriodSelection,
  commodityValues: Record<string, { nk0: number; nkPrev: number; nkCurrent: number }>,
  allNodes: HierarchyNodeMeta[],
  activeCommodityCodes: Set<string>,
  ytdContext?: YtdCalculationContext
): RegionLKResult {
  const regionInfo = getRegionInfo(regionCode);

  const subkelompokSums = new Map<string, { nk0: number; nkPrev: number; nkCurrent: number }>();
  const kelompokSums = new Map<string, { nk0: number; nkPrev: number; nkCurrent: number }>();
  const activeSubkelompok = new Set<string>();
  const activeKelompok = new Set<string>();

  const hasYtdBaseline = Boolean(ytdContext && ytdContext.ytdRegionsReadyCount > 0);
  const subkelompokYtdSums = new Map<string, { nkDesPrev: number; nkCurr: number; nk0: number }>();
  const kelompokYtdSums = new Map<string, { nkDesPrev: number; nkCurr: number; nk0: number }>();

  let totalNk0 = 0;
  let totalNkPrev = 0;
  let totalNkCurrent = 0;
  let totalNkDesPrev = 0;
  let totalNkCurrYtd = 0;
  let totalNk0Ytd = 0;

  for (const node of allNodes) {
    if (node.flag !== 3) continue;
    if (!activeCommodityCodes.has(node.kode)) continue;
    const val = commodityValues[node.kode] ?? { nk0: 0, nkPrev: 0, nkCurrent: 0 };

    totalNk0 += val.nk0;
    totalNkPrev += val.nkPrev;
    totalNkCurrent += val.nkCurrent;

    const nkDesVal = hasYtdBaseline ? (ytdContext!.nkDesPrevMap[node.kode] ?? 0) : 0;
    const nkCurrYtdVal =
      hasYtdBaseline && nkDesVal > 0 ? (ytdContext!.nkCurrForYtdMap[node.kode] ?? 0) : 0;
    const nk0YtdVal =
      hasYtdBaseline && nkDesVal > 0
        ? (ytdContext!.nk0ForYtdMap?.[node.kode] ?? val.nk0)
        : 0;

    if (nkDesVal > 0) {
      totalNkDesPrev += nkDesVal;
      totalNkCurrYtd += nkCurrYtdVal;
      totalNk0Ytd += nk0YtdVal;
    }

    if (node.subkelompokCode) {
      activeSubkelompok.add(node.subkelompokCode);
      const prevSub = subkelompokSums.get(node.subkelompokCode) ?? {
        nk0: 0,
        nkPrev: 0,
        nkCurrent: 0,
      };
      prevSub.nk0 += val.nk0;
      prevSub.nkPrev += val.nkPrev;
      prevSub.nkCurrent += val.nkCurrent;
      subkelompokSums.set(node.subkelompokCode, prevSub);

      if (nkDesVal > 0) {
        const prevSubYtd = subkelompokYtdSums.get(node.subkelompokCode) ?? {
          nkDesPrev: 0,
          nkCurr: 0,
          nk0: 0,
        };
        prevSubYtd.nkDesPrev += nkDesVal;
        prevSubYtd.nkCurr += nkCurrYtdVal;
        prevSubYtd.nk0 += nk0YtdVal;
        subkelompokYtdSums.set(node.subkelompokCode, prevSubYtd);
      }
    }

    if (node.kelompokCode) {
      activeKelompok.add(node.kelompokCode);
      const prevKel = kelompokSums.get(node.kelompokCode) ?? {
        nk0: 0,
        nkPrev: 0,
        nkCurrent: 0,
      };
      prevKel.nk0 += val.nk0;
      prevKel.nkPrev += val.nkPrev;
      prevKel.nkCurrent += val.nkCurrent;
      kelompokSums.set(node.kelompokCode, prevKel);

      if (nkDesVal > 0) {
        const prevKelYtd = kelompokYtdSums.get(node.kelompokCode) ?? {
          nkDesPrev: 0,
          nkCurr: 0,
          nk0: 0,
        };
        prevKelYtd.nkDesPrev += nkDesVal;
        prevKelYtd.nkCurr += nkCurrYtdVal;
        prevKelYtd.nk0 += nk0YtdVal;
        kelompokYtdSums.set(node.kelompokCode, prevKelYtd);
      }
    }
  }

  const computeRowMetrics = (
    node: HierarchyNodeMeta,
    nk0: number,
    nkPrev: number,
    nkCurrent: number,
    ytdVals?: { nkDesPrev: number; nkCurr: number; nk0: number }
  ): LKCalculatedRow => {
    const pctNkPrev = totalNkPrev > 0 ? (nkPrev / totalNkPrev) * 100 : 0;
    const pctNkCurrent = totalNkCurrent > 0 ? (nkCurrent / totalNkCurrent) * 100 : 0;
    const rhCurrent = nkPrev > 0 ? (nkCurrent / nkPrev) * 100 : 100;
    const ihkPrev = nk0 > 0 ? (nkPrev / nk0) * 100 : 0;
    const ihkCurrent = nk0 > 0 ? (nkCurrent / nk0) * 100 : 0;
    const inflasi = nkPrev > 0 ? ((nkCurrent / nkPrev) - 1) * 100 : 0;
    const andilInflasi = totalNkPrev > 0 ? ((nkCurrent - nkPrev) / totalNkPrev) * 100 : 0;

    const nkDesVal = ytdVals && ytdVals.nkDesPrev > 0 ? ytdVals.nkDesPrev : null;
    const ihkDesPrev =
      nkDesVal !== null && ytdVals && ytdVals.nk0 > 0 ? (nkDesVal / ytdVals.nk0) * 100 : null;
    const inflasiYtd =
      nkDesVal !== null && ytdVals ? ((ytdVals.nkCurr / nkDesVal) - 1) * 100 : null;
    const andilYtd =
      nkDesVal !== null && ytdVals && totalNkDesPrev > 0
        ? ((ytdVals.nkCurr - nkDesVal) / totalNkDesPrev) * 100
        : null;

    return {
      kode: node.kode,
      lkKode: node.lkKode,
      nama: node.nama,
      flag: node.flag,
      parentCode: node.parentCode,
      kelompokCode: node.kelompokCode,
      subkelompokCode: node.subkelompokCode,
      kuesioner: node.kuesioner,
      nk0,
      nkPrev,
      nkCurrent,
      pctNkPrev,
      pctNkCurrent,
      rhCurrent,
      andilInflasi,
      ihkPrev,
      ihkCurrent,
      inflasi,
      nkDesPrev: nkDesVal,
      ihkDesPrev,
      andilYtd,
      inflasiYtd,
    };
  };

  const rows: LKCalculatedRow[] = [];
  const commodities: LKCalculatedRow[] = [];
  const kelompokList: LKCalculatedRow[] = [];
  const subkelompokList: LKCalculatedRow[] = [];
  let umumRow: LKCalculatedRow | null = null;

  for (const node of allNodes) {
    let vals = { nk0: 0, nkPrev: 0, nkCurrent: 0 };
    let ytdVals: { nkDesPrev: number; nkCurr: number; nk0: number } | undefined;

    if (node.flag === 0) {
      vals = { nk0: totalNk0, nkPrev: totalNkPrev, nkCurrent: totalNkCurrent };
      if (hasYtdBaseline && totalNkDesPrev > 0) {
        ytdVals = { nkDesPrev: totalNkDesPrev, nkCurr: totalNkCurrYtd, nk0: totalNk0Ytd };
      }
    } else if (node.flag === 1) {
      if (!activeKelompok.has(node.kode)) continue;
      vals = kelompokSums.get(node.kode) ?? vals;
      if (hasYtdBaseline) ytdVals = kelompokYtdSums.get(node.kode);
    } else if (node.flag === 2) {
      if (!activeSubkelompok.has(node.kode)) continue;
      vals = subkelompokSums.get(node.kode) ?? vals;
      if (hasYtdBaseline) ytdVals = subkelompokYtdSums.get(node.kode);
    } else {
      if (!activeCommodityCodes.has(node.kode)) continue;
      vals = commodityValues[node.kode] ?? vals;
      if (hasYtdBaseline) {
        const d = ytdContext!.nkDesPrevMap[node.kode] ?? 0;
        if (d > 0) {
          ytdVals = {
            nkDesPrev: d,
            nkCurr: ytdContext!.nkCurrForYtdMap[node.kode] ?? 0,
            nk0: ytdContext!.nk0ForYtdMap?.[node.kode] ?? vals.nk0,
          };
        }
      }
    }

    const row = computeRowMetrics(node, vals.nk0, vals.nkPrev, vals.nkCurrent, ytdVals);
    rows.push(row);

    if (node.flag === 0) umumRow = row;
    else if (node.flag === 1) kelompokList.push(row);
    else if (node.flag === 2) subkelompokList.push(row);
    else commodities.push(row);
  }

  const positiveContributors = [...commodities]
    .filter((c) => c.andilInflasi > 0.0000001)
    .sort((a, b) => b.andilInflasi - a.andilInflasi)
    .slice(0, 5);

  const negativeContributors = [...commodities]
    .filter((c) => c.andilInflasi < -0.0000001)
    .sort((a, b) => a.andilInflasi - b.andilInflasi)
    .slice(0, 5);

  const fallbackRoot = allNodes.find((n) => n.flag === 0) ?? HIERARCHY_NODES[0];

  return {
    regionCode,
    regionName: regionInfo.name,
    period,
    umum:
      umumRow ??
      computeRowMetrics(
        fallbackRoot,
        totalNk0,
        totalNkPrev,
        totalNkCurrent,
        hasYtdBaseline && totalNkDesPrev > 0
          ? { nkDesPrev: totalNkDesPrev, nkCurr: totalNkCurrYtd, nk0: totalNk0Ytd }
          : undefined
      ),
    rows,
    commodities,
    kelompokList,
    subkelompokList,
    topInflation: positiveContributors,
    topDeflation: negativeContributors,
    pakomCount: activeCommodityCodes.size,
    hasYtdBaseline: hasYtdBaseline && totalNkDesPrev > 0,
    ytdBaselineYear: period.year - 1,
    ytdRegionsReadyCount: ytdContext?.ytdRegionsReadyCount ?? 0,
    ytdBaselineSource:
      hasYtdBaseline && totalNkDesPrev > 0 ? ytdContext?.ytdBaselineSource ?? 'LK' : 'NONE',
  };
}

export function calculateRegionLK(
  regionCode: KabKotaCode,
  period: PeriodSelection,
  inputs: Record<string, CommodityInputRow>,
  allNodes: HierarchyNodeMeta[],
  desPrevNkMap?: Record<string, number>,
  ytdBaselineSource: YtdBaselineSource = 'LK'
): RegionLKResult {
  const commodityValues: Record<string, { nk0: number; nkPrev: number; nkCurrent: number }> = {};
  const activeCodes = new Set<string>();
  const nkDesPrevMap: Record<string, number> = {};
  const nkCurrForYtdMap: Record<string, number> = {};
  const isSkeleton = isUninitializedRegionSkeleton(inputs);
  let hasDesData = false;

  for (const node of allNodes) {
    if (node.flag !== 3) continue;
    const item = inputs[node.kode];
    if (!item) continue;
    activeCodes.add(node.kode);
    const nkCurr = item.nkPrev * (item.rhCurrent / 100);
    commodityValues[node.kode] = {
      nk0: item.nk0,
      nkPrev: item.nkPrev,
      nkCurrent: nkCurr,
    };

    if (!isSkeleton) {
      const desVal = desPrevNkMap?.[node.kode];
      if (desVal !== undefined && Number.isFinite(desVal) && desVal > 0) {
        hasDesData = true;
        nkDesPrevMap[node.kode] = desVal;
        nkCurrForYtdMap[node.kode] = nkCurr;
      }
    }
  }

  return buildLKFromCommodityTotals(
    regionCode,
    period,
    commodityValues,
    allNodes,
    activeCodes,
    hasDesData
      ? {
          nkDesPrevMap,
          nkCurrForYtdMap,
          ytdRegionsReadyCount: 1,
          ytdBaselineSource,
        }
      : undefined
  );
}

export function calculateProvince6100(
  period: PeriodSelection,
  kabKotaInputs: Record<KabKotaCode, Record<string, CommodityInputRow>>,
  allNodes: HierarchyNodeMeta[],
  desPrevNkByRegion: Partial<Record<KabKotaCode, Record<string, number>>> = {},
  ytdBaselineSourceByRegion: Partial<Record<KabKotaCode, YtdBaselineSource>> = {}
): RegionLKResult {
  const aggregatedCommodities: Record<string, { nk0: number; nkPrev: number; nkCurrent: number }> =
    {};
  const unionCodes = new Set<string>();

  const readyYtdRegions = KAB_KOTA_CODES.filter((code) => {
    const regInputs = kabKotaInputs[code] ?? {};
    if (isUninitializedRegionSkeleton(regInputs)) return false;
    const m = desPrevNkByRegion[code];
    return Boolean(m && Object.keys(m).length > 0);
  });
  const readyYtdSet = new Set<KabKotaCode>(readyYtdRegions);

  const readySourceSet = new Set<YtdBaselineSource>();
  for (const code of readyYtdRegions) {
    const src = ytdBaselineSourceByRegion[code] ?? 'LK';
    if (src !== 'NONE') readySourceSet.add(src);
  }
  const provinceBaselineSource: YtdBaselineSource =
    readyYtdRegions.length === 0
      ? 'NONE'
      : readySourceSet.size === 1
      ? Array.from(readySourceSet)[0]
      : 'MIXED';

  const nkDesPrevMap: Record<string, number> = {};
  const nkCurrForYtdMap: Record<string, number> = {};
  const nk0ForYtdMap: Record<string, number> = {};

  for (const node of allNodes) {
    if (node.flag !== 3) continue;
    let sumNk0 = 0;
    let sumNkPrev = 0;
    let sumNkCurrent = 0;
    let hasAny = false;

    let sumDesPrev = 0;
    let sumCurrYtd = 0;
    let sumNk0Ytd = 0;

    for (const code of KAB_KOTA_CODES) {
      const item = kabKotaInputs[code]?.[node.kode];
      if (item) {
        hasAny = true;
        const nkCurr = item.nkPrev * (item.rhCurrent / 100);
        sumNk0 += item.nk0;
        sumNkPrev += item.nkPrev;
        sumNkCurrent += nkCurr;

        if (readyYtdSet.has(code)) {
          const desVal = desPrevNkByRegion[code]?.[node.kode] ?? 0;
          if (desVal > 0) {
            sumDesPrev += desVal;
            sumCurrYtd += nkCurr;
            sumNk0Ytd += item.nk0;
          }
        }
      }
    }

    if (hasAny) {
      unionCodes.add(node.kode);
      aggregatedCommodities[node.kode] = {
        nk0: sumNk0,
        nkPrev: sumNkPrev,
        nkCurrent: sumNkCurrent,
      };
      if (sumDesPrev > 0) {
        nkDesPrevMap[node.kode] = sumDesPrev;
        nkCurrForYtdMap[node.kode] = sumCurrYtd;
        nk0ForYtdMap[node.kode] = sumNk0Ytd;
      }
    }
  }

  return buildLKFromCommodityTotals(
    '6100',
    period,
    aggregatedCommodities,
    allNodes,
    unionCodes,
    readyYtdRegions.length > 0
      ? {
          nkDesPrevMap,
          nkCurrForYtdMap,
          nk0ForYtdMap,
          ytdRegionsReadyCount: readyYtdRegions.length,
          ytdBaselineSource: provinceBaselineSource,
        }
      : undefined
  );
}

export function calculateAllRegions(
  period: PeriodSelection,
  kabKotaInputs: Record<KabKotaCode, Record<string, CommodityInputRow>>,
  customHierarchyNodes: Record<string, HierarchyNodeMeta> = {},
  desPrevNkByRegion: Partial<Record<KabKotaCode, Record<string, number>>> = {},
  ytdBaselineSourceByRegion: Partial<Record<KabKotaCode, YtdBaselineSource>> = {}
): {
  allNodes: HierarchyNodeMeta[];
  results: Record<RegionCode, RegionLKResult>;
  jejerRows: TabelJejerRow[];
} {
  const allNodes = buildMergedHierarchy(customHierarchyNodes);
  const results = {} as Record<RegionCode, RegionLKResult>;

  for (const code of KAB_KOTA_CODES) {
    results[code] = calculateRegionLK(
      code,
      period,
      kabKotaInputs[code] ?? {},
      allNodes,
      desPrevNkByRegion[code],
      ytdBaselineSourceByRegion[code] ?? 'LK'
    );
  }
  results['6100'] = calculateProvince6100(
    period,
    kabKotaInputs,
    allNodes,
    desPrevNkByRegion,
    ytdBaselineSourceByRegion
  );

  // Build lookup maps per region for Tabel Jejer
  const rowMaps: Record<RegionCode, Map<string, LKCalculatedRow>> = {
    '6100': new Map(results['6100'].rows.map((r) => [r.kode, r])),
    '6106': new Map(results['6106'].rows.map((r) => [r.kode, r])),
    '6107': new Map(results['6107'].rows.map((r) => [r.kode, r])),
    '6111': new Map(results['6111'].rows.map((r) => [r.kode, r])),
    '6171': new Map(results['6171'].rows.map((r) => [r.kode, r])),
    '6172': new Map(results['6172'].rows.map((r) => [r.kode, r])),
  };

  const emptyCell: TabelJejerCell = {
    inPakom: false,
    andilInflasi: null,
    inflasi: null,
    rhCurrent: null,
    ihkCurrent: null,
    nkCurrent: null,
    andilYtd: null,
    inflasiYtd: null,
  };

  const allRegionsList: RegionCode[] = ['6106', '6107', '6111', '6171', '6172', '6100'];
  const jejerRows: TabelJejerRow[] = [];

  for (const provRow of results['6100'].rows) {
    const cells = {} as Record<RegionCode, TabelJejerCell>;
    let upCount = 0;
    let downCount = 0;
    let flatCount = 0;
    let upCountYtd = 0;
    let downCountYtd = 0;
    let flatCountYtd = 0;
    let activeRegionCount = 0;

    for (const rCode of allRegionsList) {
      const match = rowMaps[rCode].get(provRow.kode);
      if (!match) {
        cells[rCode] = { ...emptyCell };
      } else {
        cells[rCode] = {
          inPakom: true,
          andilInflasi: match.andilInflasi,
          inflasi: match.inflasi,
          rhCurrent: match.rhCurrent,
          ihkCurrent: match.ihkCurrent,
          nkCurrent: match.nkCurrent,
          andilYtd: match.andilYtd,
          inflasiYtd: match.inflasiYtd,
        };
        if (rCode !== '6100') {
          activeRegionCount++;
          if (match.inflasi > 0.0001) upCount++;
          else if (match.inflasi < -0.0001) downCount++;
          else flatCount++;

          if (match.inflasiYtd !== null) {
            if (match.inflasiYtd > 0.0001) upCountYtd++;
            else if (match.inflasiYtd < -0.0001) downCountYtd++;
            else flatCountYtd++;
          }
        }
      }
    }

    jejerRows.push({
      kode: provRow.kode,
      nama: provRow.nama,
      flag: provRow.flag,
      kelompokCode: provRow.kelompokCode,
      subkelompokCode: provRow.subkelompokCode,
      cells,
      upCount,
      downCount,
      flatCount,
      upCountYtd,
      downCountYtd,
      flatCountYtd,
      activeRegionCount,
    });
  }

  return { allNodes, results, jejerRows };
}
