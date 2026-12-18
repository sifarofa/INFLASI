import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  CommodityInputRow,
  HierarchyNodeMeta,
  KabKotaCode,
  Nk0RegionMeta,
  PeriodSelection,
  PersistedInflationState,
  RegionCode,
  RegionLKResult,
  RespondentFrequency,
  RespondentRHDataset,
  TabelJejerRow,
  UpdateHistoryEntry,
  UploadFileKind,
  YtdBaselineSource,
} from '../types/inflasi';
import { buildInitialKabKotaInputs, DEFAULT_PERIOD, KAB_KOTA_CODES } from '../data/regions';
import { calculateAllRegions } from '../utils/calculationEngine';
import {
  buildPreviousPeriodRespondentDataset,
  mergePreviousPeriodDataset,
  recalculateRespondentObservation,
  summarizeRespondentRH,
} from '../utils/excelParser';
import {
  applyAnnotationsToDataset,
  clearRespondentDatasets,
  listRespondentArchivePeriods,
  loadRespondentArchiveEntriesForRange,
  loadRespondentDatasets,
  saveObservationAnnotation,
  saveRespondentArchiveBatch,
  saveRespondentArchiveEntry,
  saveRespondentDatasets,
} from '../utils/respondentStorage';
import { isSupabaseConfigured, type SupabaseConnectionStatus } from '../lib/supabase';
import {
  buildRegionUpsertRows,
  fetchAvailablePeriodsFromSupabase,
  fetchAvailableRespondentPeriodsFromSupabase,
  fetchLatestNk0BaselineForRegions,
  fetchPeriodLKFromSupabase,
  fetchRespondentDatasetsForRangeFromSupabase,
  fetchRespondentDatasetsFromSupabase,
  fetchUploadLogsFromSupabase,
  insertUploadLogsToSupabase,
  rolloverPrevMonthFromSupabase,
  saveRespondentDatasetToSupabase,
  saveRespondentSnapshotToSupabase,
  upsertLKRowsBatchToSupabase,
} from '../utils/supabaseSync';
import {
  extractDesPrevBaselineFromRilis,
  loadLatestRilisDatabaseForBaseline,
  RILIS_DB_UPDATED_EVENT,
} from '../utils/rilisInflasiStorage';

const STORAGE_KEY = 'kalbar_ihk_monitoring_v2';

function buildInitialNk0Meta(
  inputs: Record<KabKotaCode, Record<string, CommodityInputRow>>
): Partial<Record<KabKotaCode, Nk0RegionMeta>> {
  return {
    '6107': {
      pakomCount: Object.keys(inputs['6107'] ?? {}).length,
      savedAt: 'Baseline SBH2022',
      fileName: 'nk0_6107.csv',
      isCustom: true,
    },
  };
}

function normalizeRespondentDatasetsMap(
  rawDs: Record<string, RespondentRHDataset> | undefined
): Record<string, RespondentRHDataset> {
  if (!rawDs || typeof rawDs !== 'object') return {};
  const normalized: Record<string, RespondentRHDataset> = {};
  for (const [key, val] of Object.entries(rawDs)) {
    if (!val) continue;
    const scopedKey = key.includes('_') ? key : `${val.regionCode}_${val.frequency}`;
    normalized[scopedKey] = applyAnnotationsToDataset(val);
  }
  return normalized;
}

function createInitialState(): PersistedInflationState {
  const inputs = buildInitialKabKotaInputs();
  return {
    version: 2,
    period: { ...DEFAULT_PERIOD },
    kabKotaInputs: inputs,
    nk0Meta: buildInitialNk0Meta(inputs),
    customHierarchyNodes: {},
    history: [],
    respondentDatasets: {},
  };
}

function loadPersistedState(): {
  state: PersistedInflationState;
  legacyRespondentDatasets: Record<string, RespondentRHDataset>;
  hasSavedPeriod: boolean;
} {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return { state: createInitialState(), legacyRespondentDatasets: {}, hasSavedPeriod: false };
    }
    const parsed = JSON.parse(raw) as PersistedInflationState;
    if (
      !parsed ||
      typeof parsed !== 'object' ||
      !parsed.kabKotaInputs ||
      !parsed.kabKotaInputs['6107']
    ) {
      return { state: createInitialState(), legacyRespondentDatasets: {}, hasSavedPeriod: false };
    }

    const legacyRespondentDatasets = normalizeRespondentDatasetsMap(parsed.respondentDatasets);

    const initialMeta = buildInitialNk0Meta(parsed.kabKotaInputs);
    const savedMeta = parsed.nk0Meta ?? {};
    const mergedMeta: Partial<Record<KabKotaCode, Nk0RegionMeta>> = { ...initialMeta };
    for (const code of KAB_KOTA_CODES) {
      if (savedMeta[code]) {
        mergedMeta[code] = savedMeta[code];
      } else {
        const prevNk0Log = (parsed.history ?? []).find(
          (h) => h.regionCode === code && h.kind === 'NK0'
        );
        if (prevNk0Log) {
          mergedMeta[code] = {
            pakomCount: Object.keys(parsed.kabKotaInputs[code] ?? {}).length,
            savedAt: prevNk0Log.timestamp,
            fileName: prevNk0Log.fileName,
            isCustom: true,
          };
        }
      }
    }

    const hasSavedPeriod = Boolean(
      parsed.period &&
        Number.isFinite(parsed.period.year) &&
        Number.isFinite(parsed.period.month)
    );

    return {
      state: {
        version: 2,
        period: parsed.period ?? { ...DEFAULT_PERIOD },
        kabKotaInputs: parsed.kabKotaInputs,
        nk0Meta: mergedMeta,
        customHierarchyNodes: parsed.customHierarchyNodes ?? {},
        history: Array.isArray(parsed.history) ? parsed.history : [],
        respondentDatasets: {},
      },
      legacyRespondentDatasets,
      hasSavedPeriod,
    };
  } catch {
    return { state: createInitialState(), legacyRespondentDatasets: {}, hasSavedPeriod: false };
  }
}

export function useInflationStore() {
  const initialLoadRef = useRef<{
    state: PersistedInflationState;
    legacyRespondentDatasets: Record<string, RespondentRHDataset>;
    hasSavedPeriod: boolean;
  } | null>(null);
  if (!initialLoadRef.current) {
    initialLoadRef.current = loadPersistedState();
  }

  const [state, setState] = useState<PersistedInflationState>(initialLoadRef.current.state);
  const [respondentDatasets, setRespondentDatasetsState] = useState<
    Record<string, RespondentRHDataset>
  >(initialLoadRef.current.legacyRespondentDatasets);
  const respondentHydratedRef = useRef(false);
  const hasSavedPeriodRef = useRef(initialLoadRef.current.hasSavedPeriod);

  const stateRef = useRef(state);
  stateRef.current = state;
  const respondentDatasetsRef = useRef(respondentDatasets);
  respondentDatasetsRef.current = respondentDatasets;
  const snapshotSyncTimersRef = useRef<Record<string, ReturnType<typeof setTimeout>>>({});

  const [connectionStatus, setConnectionStatus] = useState<SupabaseConnectionStatus>(
    isSupabaseConfigured ? 'syncing' : 'local'
  );
  const [supabaseError, setSupabaseError] = useState<string | null>(null);
  const [availablePeriods, setAvailablePeriods] = useState<PeriodSelection[]>([]);
  const [availableRespondentPeriods, setAvailableRespondentPeriods] = useState<PeriodSelection[]>(
    []
  );
  const [currentPeriodHasSupabaseData, setCurrentPeriodHasSupabaseData] = useState<boolean | null>(
    null
  );
  const [desPrevNkState, setDesPrevNkState] = useState<{
    year: number;
    byRegion: Partial<Record<KabKotaCode, Record<string, number>>>;
    sourceByRegion: Partial<Record<KabKotaCode, YtdBaselineSource>>;
  }>(() => ({
    year: initialLoadRef.current!.state.period.year - 1,
    byRegion: {},
    sourceByRegion: {},
  }));
  const lastFetchedPeriodRef = useRef<string | null>(null);
  const refreshSeqRef = useRef(0);

  // Hydrate respondent datasets from IndexedDB (migrating any legacy localStorage copy)
  useEffect(() => {
    let active = true;
    Promise.all([loadRespondentDatasets(), listRespondentArchivePeriods()]).then(
      ([idbData, archivePeriods]) => {
        if (!active) return;
        const normalizedIdb = normalizeRespondentDatasetsMap(idbData);
        const legacy = initialLoadRef.current?.legacyRespondentDatasets ?? {};
        const merged = { ...legacy, ...normalizedIdb };
        setRespondentDatasetsState((current) => ({ ...merged, ...current }));
        respondentHydratedRef.current = true;
        if (Object.keys(legacy).length > 0 && Object.keys(normalizedIdb).length === 0) {
          void saveRespondentDatasets(merged);
        }
        const mergedArr = Object.values(merged).filter((d) => d.observations.length > 0);
        if (mergedArr.length > 0) {
          void saveRespondentArchiveBatch(mergedArr);
        }
        if (archivePeriods.length > 0) {
          setAvailableRespondentPeriods((prev) => {
            const map = new Map<string, PeriodSelection>();
            for (const p of [...prev, ...archivePeriods]) {
              map.set(`${p.year}-${p.month}`, p);
            }
            return Array.from(map.values()).sort((a, b) =>
              b.year !== a.year ? b.year - a.year : b.month - a.month
            );
          });
        }
      }
    );
    return () => {
      active = false;
    };
  }, []);

  // Persist compact NK0/NK/RH & hierarchy data to localStorage
  useEffect(() => {
    try {
      const compactState: PersistedInflationState = {
        ...state,
        respondentDatasets: {},
      };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(compactState));
    } catch {
      // Ignore storage quota errors
    }
  }, [state]);

  // Persist respondentDatasets safely in IndexedDB
  useEffect(() => {
    if (!respondentHydratedRef.current && Object.keys(respondentDatasets).length === 0) return;
    void saveRespondentDatasets(respondentDatasets);
  }, [respondentDatasets]);

  // Load data from Supabase when mounted or when active period (tahun/bulan) changes
  const refreshFromSupabase = useCallback(async (targetPeriod: PeriodSelection, isPeriodSwitch: boolean) => {
    const seq = ++refreshSeqRef.current;
    const baselineYear = targetPeriod.year - 1;

    if (!isSupabaseConfigured) {
      setConnectionStatus('local');
      const [localPeriodEntries, rilisDbState] = await Promise.all([
        isPeriodSwitch
          ? loadRespondentArchiveEntriesForRange({
              regionCodes: KAB_KOTA_CODES,
              startPeriod: targetPeriod,
              endPeriod: targetPeriod,
              frequencies: ['MINGGUAN', 'DWIMINGGUAN', 'BULANAN'],
            })
          : Promise.resolve(null),
        loadLatestRilisDatabaseForBaseline().catch(() => null),
      ]);
      if (refreshSeqRef.current !== seq) return;

      if (localPeriodEntries) {
        const nextMap: Record<string, RespondentRHDataset> = {};
        for (const ds of localPeriodEntries) {
          nextMap[`${ds.regionCode}_${ds.frequency}`] = ds;
        }
        setRespondentDatasetsState(nextMap);
      }

      const rilisDes = extractDesPrevBaselineFromRilis(rilisDbState, baselineYear);
      const nextDesMap: Partial<Record<KabKotaCode, Record<string, number>>> = {};
      const nextSourceMap: Partial<Record<KabKotaCode, YtdBaselineSource>> = {};
      for (const code of KAB_KOTA_CODES) {
        const brsNk = rilisDes.nkByRegion[code];
        const brsIhk = rilisDes.ihkByRegion[code];
        const currRegionInputs = stateRef.current.kabKotaInputs[code] ?? {};
        const regMap: Record<string, number> = {};
        const allKeys = new Set<string>([
          ...Object.keys(brsNk ?? {}),
          ...Object.keys(brsIhk ?? {}),
        ]);
        for (const kode of allKeys) {
          const nkVal = brsNk?.[kode];
          if (nkVal !== undefined && Number.isFinite(nkVal) && nkVal > 0) {
            regMap[kode] = nkVal;
          } else {
            const ihkVal = brsIhk?.[kode];
            const nk0 = currRegionInputs[kode]?.nk0 ?? 0;
            if (ihkVal !== undefined && Number.isFinite(ihkVal) && ihkVal > 0 && nk0 > 0) {
              regMap[kode] = nk0 * (ihkVal / 100);
            }
          }
        }
        if (Object.keys(regMap).length > 0) {
          nextDesMap[code] = regMap;
          nextSourceMap[code] = 'BRS';
        }
      }
      setDesPrevNkState({ year: baselineYear, byRegion: nextDesMap, sourceByRegion: nextSourceMap });
      return;
    }

    setConnectionStatus('syncing');
    setSupabaseError(null);

    try {
      const [
        lkResult,
        rilisDbState,
        desPrevLkResult,
        logsResult,
        respResult,
        localArchiveList,
        periodsResult,
        respPeriodsResult,
      ] = await Promise.all([
        fetchPeriodLKFromSupabase(targetPeriod),
        loadLatestRilisDatabaseForBaseline().catch(() => null),
        fetchPeriodLKFromSupabase({ year: baselineYear, month: 12 }).catch(() => ({
          byRegion: {} as Partial<Record<KabKotaCode, Record<string, CommodityInputRow>>>,
          totalRows: 0,
          extraNames: {},
        })),
        fetchUploadLogsFromSupabase(targetPeriod).catch(() => null),
        fetchRespondentDatasetsFromSupabase(
          targetPeriod,
          stateRef.current.customHierarchyNodes
        ).catch(() => null),
        loadRespondentArchiveEntriesForRange({
          regionCodes: KAB_KOTA_CODES,
          startPeriod: targetPeriod,
          endPeriod: targetPeriod,
          frequencies: ['MINGGUAN', 'DWIMINGGUAN', 'BULANAN'],
        }).catch(() => [] as RespondentRHDataset[]),
        fetchAvailablePeriodsFromSupabase().catch(() => [] as PeriodSelection[]),
        fetchAvailableRespondentPeriodsFromSupabase().catch(() => [] as PeriodSelection[]),
      ]);

      if (refreshSeqRef.current !== seq) return;

      setAvailablePeriods(periodsResult);
      if (respPeriodsResult.length > 0) {
        const localPeriods = await listRespondentArchivePeriods().catch(() => [] as PeriodSelection[]);
        const combined = new Map<string, PeriodSelection>();
        for (const p of [...respPeriodsResult, ...localPeriods]) {
          combined.set(`${p.year}-${p.month}`, p);
        }
        setAvailableRespondentPeriods(
          Array.from(combined.values()).sort((a, b) =>
            b.year !== a.year ? b.year - a.year : b.month - a.month
          )
        );
      }

      const regionsFound = KAB_KOTA_CODES.filter(
        (code) => lkResult.byRegion[code] && Object.keys(lkResult.byRegion[code]!).length > 0
      );

      // Jika device baru (belum ada periode tersimpan di localStorage) dan periode default kosong,
      // otomatis lompat ke periode terbaru yang memiliki data di Supabase.
      if (
        regionsFound.length === 0 &&
        !hasSavedPeriodRef.current &&
        periodsResult.length > 0 &&
        (periodsResult[0].year !== targetPeriod.year || periodsResult[0].month !== targetPeriod.month)
      ) {
        hasSavedPeriodRef.current = true;
        setState((prev) => ({
          ...prev,
          period: periodsResult[0],
        }));
        return;
      }

      setCurrentPeriodHasSupabaseData(regionsFound.length > 0);
      const missingRegions = KAB_KOTA_CODES.filter((code) => !regionsFound.includes(code));

      // Carry forward NK0 Pakom from latest stored Supabase period for regions not yet uploaded this month
      const latestNk0Map =
        missingRegions.length > 0
          ? await fetchLatestNk0BaselineForRegions(missingRegions).catch(() => ({} as Partial<Record<KabKotaCode, Record<string, CommodityInputRow>>>))
          : ({} as Partial<Record<KabKotaCode, Record<string, CommodityInputRow>>>);

      if (refreshSeqRef.current !== seq) return;

      // Resolve December T-1 baseline: prioritize Final BRS & Paparan DB, fallback to LK Des T-1
      const rilisDes = extractDesPrevBaselineFromRilis(rilisDbState, baselineYear);
      const nextDesMap: Partial<Record<KabKotaCode, Record<string, number>>> = {};
      const nextSourceMap: Partial<Record<KabKotaCode, YtdBaselineSource>> = {};

      for (const code of KAB_KOTA_CODES) {
        const brsNk = rilisDes.nkByRegion[code];
        const brsIhk = rilisDes.ihkByRegion[code];
        const lkDesRows = desPrevLkResult.byRegion[code];
        const refRegionInputs =
          lkResult.byRegion[code] ?? latestNk0Map[code] ?? stateRef.current.kabKotaInputs[code] ?? {};

        const candidateCodes = new Set<string>([
          ...Object.keys(brsNk ?? {}),
          ...Object.keys(brsIhk ?? {}),
          ...Object.keys(lkDesRows ?? {}),
        ]);

        const regMap: Record<string, number> = {};
        let usedBrs = false;
        let usedLk = false;

        for (const kode of candidateCodes) {
          const rawBrsNk = brsNk?.[kode];
          if (rawBrsNk !== undefined && Number.isFinite(rawBrsNk) && rawBrsNk > 0) {
            regMap[kode] = rawBrsNk;
            usedBrs = true;
            continue;
          }

          const rawBrsIhk = brsIhk?.[kode];
          const refNk0 = refRegionInputs[kode]?.nk0 ?? lkDesRows?.[kode]?.nk0 ?? 0;
          if (rawBrsIhk !== undefined && Number.isFinite(rawBrsIhk) && rawBrsIhk > 0 && refNk0 > 0) {
            regMap[kode] = refNk0 * (rawBrsIhk / 100);
            usedBrs = true;
            continue;
          }

          const lkItem = lkDesRows?.[kode];
          if (lkItem) {
            const nkDes = lkItem.nkPrev * (lkItem.rhCurrent / 100);
            if (Number.isFinite(nkDes) && nkDes > 0) {
              regMap[kode] = nkDes;
              usedLk = true;
            }
          }
        }

        if (Object.keys(regMap).length > 0) {
          nextDesMap[code] = regMap;
          nextSourceMap[code] = usedBrs && usedLk ? 'MIXED' : usedBrs ? 'BRS' : 'LK';
        }
      }

      setDesPrevNkState({
        year: baselineYear,
        byRegion: nextDesMap,
        sourceByRegion: nextSourceMap,
      });

      setState((prev) => {
        const nextInputs = { ...prev.kabKotaInputs };
        const nextNk0Meta = { ...(prev.nk0Meta ?? {}) };
        const nextCustomNodes = { ...prev.customHierarchyNodes };

        for (const [kode, nama] of Object.entries(lkResult.extraNames)) {
          if (!nextCustomNodes[kode] && kode.length === 7) {
            nextCustomNodes[kode] = {
              kode,
              lkKode: kode.startsWith('0') ? kode.slice(1) : kode,
              nama,
              flag: 3,
              parentCode: kode.slice(0, 3),
              kelompokCode: kode.slice(0, 2),
              subkelompokCode: kode.slice(0, 3),
              kuesioner: 'HK-1.2',
            };
          }
        }

        for (const code of KAB_KOTA_CODES) {
          const sbRegionRows = lkResult.byRegion[code];
          if (sbRegionRows && Object.keys(sbRegionRows).length > 0) {
            nextInputs[code] = sbRegionRows;
            nextNk0Meta[code] = {
              pakomCount: Object.keys(sbRegionRows).length,
              savedAt: new Date().toISOString(),
              fileName: `Supabase (${String(targetPeriod.month).padStart(2, '0')}/${targetPeriod.year})`,
              isCustom: true,
            };
          } else if (latestNk0Map[code] && Object.keys(latestNk0Map[code]!).length > 0) {
            nextInputs[code] = latestNk0Map[code]!;
            nextNk0Meta[code] = {
              pakomCount: Object.keys(latestNk0Map[code]!).length,
              savedAt: new Date().toISOString(),
              fileName: 'Pakom NK0 (Supabase)',
              isCustom: true,
            };
          } else if (isPeriodSwitch && prev.kabKotaInputs[code]) {
            // Preserve permanent NK0 Pakom locally while clearing previous month's RH/NK deltas on new period
            const resetRows: Record<string, CommodityInputRow> = {};
            for (const [k, item] of Object.entries(prev.kabKotaInputs[code])) {
              resetRows[k] = {
                kode: item.kode,
                nk0: item.nk0,
                nkPrev: item.nk0,
                rhCurrent: 100,
              };
            }
            nextInputs[code] = resetRows;
          }
        }

        return {
          ...prev,
          kabKotaInputs: nextInputs,
          nk0Meta: nextNk0Meta,
          customHierarchyNodes: nextCustomNodes,
          history: logsResult !== null ? logsResult : prev.history,
        };
      });

      const archiveForTarget: Record<string, RespondentRHDataset> = {};
      for (const ds of localArchiveList) {
        archiveForTarget[`${ds.regionCode}_${ds.frequency}`] = ds;
      }

      if (respResult !== null) {
        respondentHydratedRef.current = true;
        const backfillTargets: RespondentRHDataset[] = [];
        const currentLocal = respondentDatasetsRef.current;
        const nextMerged: Record<string, RespondentRHDataset> = isPeriodSwitch ? {} : { ...currentLocal };

        const samePeriodLocal: Record<string, RespondentRHDataset> = { ...archiveForTarget };
        for (const [k, ds] of Object.entries(currentLocal)) {
          if (
            ds.period.year === targetPeriod.year &&
            ds.period.month === targetPeriod.month &&
            ds.observations.length > 0
          ) {
            samePeriodLocal[k] = ds;
          }
        }

        for (const [k, remoteDs] of Object.entries(respResult)) {
          const isFallbackSummary = remoteDs.fileName === 'Supabase (inflasi_harga_responden)';
          const localDs = samePeriodLocal[k];
          const hasSamePeriodFullLocal =
            Boolean(localDs) &&
            Boolean(localDs.fileName) &&
            localDs.fileName !== 'Supabase (inflasi_harga_responden)';

          if (isFallbackSummary && hasSamePeriodFullLocal && localDs) {
            nextMerged[k] = localDs;
            backfillTargets.push(localDs);
          } else if (isFallbackSummary) {
            nextMerged[k] = applyAnnotationsToDataset(remoteDs);
          } else {
            nextMerged[k] = remoteDs;
          }
        }

        // Jika masih ada dataset lokal/arsip penuh untuk periode aktif yang belum masuk Supabase, backfill otomatis
        for (const [k, localDs] of Object.entries(samePeriodLocal)) {
          if (!respResult[k] && localDs.observations.length > 0) {
            nextMerged[k] = localDs;
            backfillTargets.push(localDs);
          }
        }

        setRespondentDatasetsState(nextMerged);
        void saveRespondentArchiveBatch(Object.values(nextMerged));

        if (backfillTargets.length > 0) {
          void (async () => {
            for (const ds of backfillTargets) {
              try {
                await saveRespondentSnapshotToSupabase(ds);
              } catch {
                // Abaikan jika gagal backfill latar belakang
              }
            }
          })();
        }
      } else if (isPeriodSwitch) {
        setRespondentDatasetsState(archiveForTarget);
      }

      setConnectionStatus('connected');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal terhubung ke Supabase.';
      setSupabaseError(msg);
      setConnectionStatus('local');
      if (isPeriodSwitch) {
        const localFallback = await loadRespondentArchiveEntriesForRange({
          regionCodes: KAB_KOTA_CODES,
          startPeriod: targetPeriod,
          endPeriod: targetPeriod,
          frequencies: ['MINGGUAN', 'DWIMINGGUAN', 'BULANAN'],
        }).catch(() => [] as RespondentRHDataset[]);
        const nextMap: Record<string, RespondentRHDataset> = {};
        for (const ds of localFallback) {
          nextMap[`${ds.regionCode}_${ds.frequency}`] = ds;
        }
        setRespondentDatasetsState(nextMap);
      }
    }
  }, []);

  useEffect(() => {
    const key = `${state.period.year}-${state.period.month}`;
    const isPeriodSwitch =
      lastFetchedPeriodRef.current !== null && lastFetchedPeriodRef.current !== key;
    lastFetchedPeriodRef.current = key;
    void refreshFromSupabase(state.period, isPeriodSwitch);
  }, [state.period.year, state.period.month, refreshFromSupabase]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handleRilisUpdated = () => {
      void refreshFromSupabase(stateRef.current.period, false);
    };
    window.addEventListener(RILIS_DB_UPDATED_EVENT, handleRilisUpdated);
    return () => {
      window.removeEventListener(RILIS_DB_UPDATED_EVENT, handleRilisUpdated);
    };
  }, [refreshFromSupabase]);

  const activeDesPrevByRegion = useMemo(
    () => (desPrevNkState.year === state.period.year - 1 ? desPrevNkState.byRegion : {}),
    [desPrevNkState, state.period.year]
  );

  const activeDesPrevSourceByRegion = useMemo(
    () => (desPrevNkState.year === state.period.year - 1 ? desPrevNkState.sourceByRegion : {}),
    [desPrevNkState, state.period.year]
  );

  const computed: {
    allNodes: HierarchyNodeMeta[];
    results: Record<RegionCode, RegionLKResult>;
    jejerRows: TabelJejerRow[];
  } = useMemo(
    () =>
      calculateAllRegions(
        state.period,
        state.kabKotaInputs,
        state.customHierarchyNodes,
        activeDesPrevByRegion,
        activeDesPrevSourceByRegion
      ),
    [
      state.period,
      state.kabKotaInputs,
      state.customHierarchyNodes,
      activeDesPrevByRegion,
      activeDesPrevSourceByRegion,
    ]
  );

  const setPeriod = useCallback((period: PeriodSelection) => {
    hasSavedPeriodRef.current = true;
    setState((prev) => ({
      ...prev,
      period,
    }));
  }, []);

  const applyMonthlyUpload = useCallback(
    async (params: {
      regionCode: KabKotaCode;
      period: PeriodSelection;
      nk0Update?: {
        pakomCodes: string[];
        updatesMap: Record<string, number>;
        newHierarchyNodes?: HierarchyNodeMeta[];
        fileName?: string;
      };
      nkUpdates?: Record<string, number>;
      nkPrevPakomSync?: {
        pakomCodes: string[];
        derivedNk0Map: Record<string, number>;
        newHierarchyNodes?: HierarchyNodeMeta[];
        fileName?: string;
      };
      rhUpdates?: Record<string, number>;
      logs: Array<{
        kind: UpdateHistoryEntry['kind'];
        fileName: string;
        matchedCount: number;
        unmatchedCount: number;
      }>;
    }): Promise<{ syncedToSupabase: boolean; savedRows: number; error?: string }> => {
      const { regionCode, period, nk0Update, nkUpdates, nkPrevPakomSync, rhUpdates, logs } = params;

      // Build next region map synchronously from latest ref so both React state and Supabase get identical rows
      const currentRegionMap = stateRef.current.kabKotaInputs[regionCode] ?? {};
      let nextRegionMap: Record<string, CommodityInputRow> = { ...currentRegionMap };

      if (nk0Update) {
        const rebuiltMap: Record<string, CommodityInputRow> = {};
        for (const kode of nk0Update.pakomCodes) {
          const newNk0 = nk0Update.updatesMap[kode] ?? 0;
          const prevRow = nextRegionMap[kode];
          rebuiltMap[kode] = prevRow
            ? { ...prevRow, nk0: newNk0 }
            : {
                kode,
                nk0: newNk0,
                nkPrev: newNk0,
                rhCurrent: 100,
              };
        }
        nextRegionMap = rebuiltMap;
      } else if (nkPrevPakomSync) {
        const rebuiltMap: Record<string, CommodityInputRow> = {};
        for (const kode of nkPrevPakomSync.pakomCodes) {
          const prevRow = nextRegionMap[kode];
          const nk0Val = prevRow?.nk0 ?? nkPrevPakomSync.derivedNk0Map[kode] ?? 0;
          rebuiltMap[kode] = prevRow
            ? { ...prevRow, nk0: nk0Val }
            : {
                kode,
                nk0: nk0Val,
                nkPrev: nkUpdates?.[kode] ?? nk0Val,
                rhCurrent: 100,
              };
        }
        nextRegionMap = rebuiltMap;
      }

      if (nkUpdates) {
        for (const [kode, nkPrev] of Object.entries(nkUpdates)) {
          if (nextRegionMap[kode]) {
            nextRegionMap[kode] = { ...nextRegionMap[kode], nkPrev };
          }
        }
      }

      if (rhUpdates) {
        for (const [kode, rhCurrent] of Object.entries(rhUpdates)) {
          if (nextRegionMap[kode]) {
            nextRegionMap[kode] = { ...nextRegionMap[kode], rhCurrent };
          }
        }
      }

      setState((prev) => {
        const nextCustomNodes = { ...prev.customHierarchyNodes };
        const nextNk0Meta = { ...(prev.nk0Meta ?? {}) };

        if (nk0Update) {
          if (nk0Update.newHierarchyNodes) {
            for (const node of nk0Update.newHierarchyNodes) {
              nextCustomNodes[node.kode] = node;
            }
          }
          nextNk0Meta[regionCode] = {
            pakomCount: nk0Update.pakomCodes.length,
            savedAt: new Date().toISOString(),
            fileName:
              nk0Update.fileName ??
              logs.find((l) => l.kind === 'NK0')?.fileName ??
              `nk0_${regionCode}.xlsx`,
            isCustom: true,
          };
        } else if (nkPrevPakomSync) {
          if (nkPrevPakomSync.newHierarchyNodes) {
            for (const node of nkPrevPakomSync.newHierarchyNodes) {
              nextCustomNodes[node.kode] = node;
            }
          }
          nextNk0Meta[regionCode] = {
            pakomCount: nkPrevPakomSync.pakomCodes.length,
            savedAt: new Date().toISOString(),
            fileName:
              nkPrevPakomSync.fileName ??
              logs.find((l) => l.kind === 'NK_PREV')?.fileName ??
              `pakom_${regionCode}.xlsx`,
            isCustom: true,
          };
        }

        const newHistoryEntries: UpdateHistoryEntry[] = logs.map((l, idx) => ({
          id: `${Date.now()}-${idx}`,
          timestamp: new Date().toISOString(),
          regionCode,
          period,
          kind: l.kind,
          fileName: l.fileName,
          matchedCount: l.matchedCount,
          unmatchedCount: l.unmatchedCount,
        }));

        return {
          ...prev,
          period,
          nk0Meta: nextNk0Meta,
          customHierarchyNodes: nextCustomNodes,
          kabKotaInputs: {
            ...prev.kabKotaInputs,
            [regionCode]: nextRegionMap,
          },
          history: [...newHistoryEntries, ...prev.history].slice(0, 60),
        };
      });

      if (!isSupabaseConfigured) {
        return { syncedToSupabase: false, savedRows: Object.keys(nextRegionMap).length };
      }

      setConnectionStatus('syncing');
      setSupabaseError(null);
      try {
        const mergedCustomNodes = { ...stateRef.current.customHierarchyNodes };
        for (const n of nk0Update?.newHierarchyNodes ?? []) mergedCustomNodes[n.kode] = n;
        for (const n of nkPrevPakomSync?.newHierarchyNodes ?? []) mergedCustomNodes[n.kode] = n;

        const upsertRows = buildRegionUpsertRows(
          period,
          regionCode,
          nextRegionMap,
          mergedCustomNodes
        );
        const savedRows = await upsertLKRowsBatchToSupabase(upsertRows);
        await insertUploadLogsToSupabase(
          logs.map((l) => ({
            regionCode,
            period,
            kind: l.kind,
            fileName: l.fileName,
            matchedCount: l.matchedCount,
            unmatchedCount: l.unmatchedCount,
          }))
        );
        setCurrentPeriodHasSupabaseData(true);
        setAvailablePeriods((prev) => {
          const exists = prev.some((p) => p.year === period.year && p.month === period.month);
          if (exists) return prev;
          return [period, ...prev].sort((a, b) => (b.year !== a.year ? b.year - a.year : b.month - a.month));
        });
        setConnectionStatus('connected');
        return { syncedToSupabase: true, savedRows };
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Gagal sinkronisasi ke Supabase.';
        setSupabaseError(msg);
        setConnectionStatus('local');
        return { syncedToSupabase: false, savedRows: Object.keys(nextRegionMap).length, error: msg };
      }
    },
    []
  );

  const updateCommodityInput = useCallback(
    (
      regionCode: KabKotaCode,
      kode: string,
      field: 'nkPrev' | 'rhCurrent',
      value: number
    ) => {
      if (!Number.isFinite(value) || value < 0) return;
      const prevRow = stateRef.current.kabKotaInputs[regionCode]?.[kode];
      if (!prevRow) return;
      const updatedRow: CommodityInputRow = { ...prevRow, [field]: value };
      const activePeriod = stateRef.current.period;

      setState((prev) => {
        const currentRegionMap = prev.kabKotaInputs[regionCode];
        if (!currentRegionMap || !currentRegionMap[kode]) return prev;
        return {
          ...prev,
          kabKotaInputs: {
            ...prev.kabKotaInputs,
            [regionCode]: {
              ...currentRegionMap,
              [kode]: {
                ...currentRegionMap[kode],
                [field]: value,
              },
            },
          },
        };
      });

      if (isSupabaseConfigured) {
        const regionMap = stateRef.current.kabKotaInputs[regionCode] ?? {};
        const totalNk0 = Object.values(regionMap).reduce(
          (acc, it) => acc + (Number.isFinite(it.nk0) ? it.nk0 : 0),
          0
        );
        const [singleRow] = buildRegionUpsertRows(
          activePeriod,
          regionCode,
          { [kode]: updatedRow },
          stateRef.current.customHierarchyNodes
        );
        if (singleRow) {
          singleRow.bobot = totalNk0 > 0 ? (updatedRow.nk0 / totalNk0) * 100 : 0;
          setConnectionStatus('syncing');
          void upsertLKRowsBatchToSupabase([singleRow])
            .then(() => {
              setSupabaseError(null);
              setConnectionStatus('connected');
            })
            .catch((err) => {
              const msg =
                err instanceof Error ? err.message : 'Gagal menyimpan edit inline ke Supabase.';
              setSupabaseError(msg);
              setConnectionStatus('local');
            });
        }
      }
    },
    []
  );

  const rolloverPrevMonthNK = useCallback(
    async (
      targetRegions: KabKotaCode[]
    ): Promise<{
      totalRolledRows: number;
      prevPeriod: PeriodSelection;
      perRegionCounts: Partial<Record<KabKotaCode, number>>;
    }> => {
      const currentPeriod = stateRef.current.period;
      setConnectionStatus('syncing');
      setSupabaseError(null);
      try {
        const res = await rolloverPrevMonthFromSupabase({
          targetPeriod: currentPeriod,
          targetRegions,
          currentInputs: stateRef.current.kabKotaInputs,
          customNodes: stateRef.current.customHierarchyNodes,
        });

        setState((prev) => {
          const nextInputs = { ...prev.kabKotaInputs };
          const nextNk0Meta = { ...(prev.nk0Meta ?? {}) };
          const newLogs: UpdateHistoryEntry[] = [];

          for (const [reg, map] of Object.entries(res.updatedRegions)) {
            const kCode = reg as KabKotaCode;
            if (!map) continue;
            nextInputs[kCode] = map;
            nextNk0Meta[kCode] = {
              pakomCount: Object.keys(map).length,
              savedAt: new Date().toISOString(),
              fileName: `Rollover ${String(res.prevPeriod.month).padStart(2, '0')}/${res.prevPeriod.year}`,
              isCustom: true,
            };
            newLogs.push({
              id: `${Date.now()}-${kCode}-rollover`,
              timestamp: new Date().toISOString(),
              regionCode: kCode,
              period: currentPeriod,
              kind: 'ROLLOVER',
              fileName: `Tarik NK (N) ${String(res.prevPeriod.month).padStart(2, '0')}/${res.prevPeriod.year} → NK (N-1)`,
              matchedCount: res.perRegionCounts[kCode] ?? Object.keys(map).length,
              unmatchedCount: 0,
            });
          }

          return {
            ...prev,
            kabKotaInputs: nextInputs,
            nk0Meta: nextNk0Meta,
            history: [...newLogs, ...prev.history].slice(0, 60),
          };
        });

        setCurrentPeriodHasSupabaseData(true);
        setAvailablePeriods((prev) => {
          const exists = prev.some(
            (p) => p.year === currentPeriod.year && p.month === currentPeriod.month
          );
          if (exists) return prev;
          return [currentPeriod, ...prev].sort((a, b) =>
            b.year !== a.year ? b.year - a.year : b.month - a.month
          );
        });
        setConnectionStatus('connected');
        return {
          totalRolledRows: res.totalRolledRows,
          prevPeriod: res.prevPeriod,
          perRegionCounts: res.perRegionCounts,
        };
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Gagal menarik data bulan lalu.';
        setSupabaseError(msg);
        setConnectionStatus(isSupabaseConfigured ? 'connected' : 'local');
        throw err;
      }
    },
    []
  );

  const setRespondentDataset = useCallback(
    async (
      frequency: RespondentFrequency,
      dataset: RespondentRHDataset,
      options?: { syncPrevMonth?: boolean }
    ): Promise<{
      syncedToSupabase: boolean;
      savedRows: number;
      error?: string;
      prevPeriodResult?: {
        period: PeriodSelection;
        savedRows: number;
        status: 'CREATED' | 'UPDATED_AUTO' | 'MERGED_EXISTING';
        syncedToSupabase: boolean;
        error?: string;
      };
    }> => {
      const scopedKey = `${dataset.regionCode}_${frequency}`;
      respondentHydratedRef.current = true;
      respondentDatasetsRef.current = {
        ...respondentDatasetsRef.current,
        [scopedKey]: dataset,
      };
      setRespondentDatasetsState((prev) => ({
        ...prev,
        [scopedKey]: dataset,
      }));
      void saveRespondentArchiveEntry(dataset);

      const periodsToRegister: PeriodSelection[] = [dataset.period];

      let currSynced = false;
      let currSavedRows = dataset.observations.length;
      let currError: string | undefined;

      if (isSupabaseConfigured) {
        setConnectionStatus('syncing');
        setSupabaseError(null);
        try {
          currSavedRows = await saveRespondentDatasetToSupabase(dataset);
          currSynced = true;
          setConnectionStatus('connected');
        } catch (err) {
          currError = err instanceof Error ? err.message : 'Gagal menyimpan harga responden ke Supabase.';
          setSupabaseError(currError);
          setConnectionStatus('local');
        }
      }

      let prevPeriodResult:
        | {
            period: PeriodSelection;
            savedRows: number;
            status: 'CREATED' | 'UPDATED_AUTO' | 'MERGED_EXISTING';
            syncedToSupabase: boolean;
            error?: string;
          }
        | undefined;

      if (options?.syncPrevMonth) {
        const incomingPrev = buildPreviousPeriodRespondentDataset(dataset);
        if (incomingPrev) {
          const localPrevMatches = await loadRespondentArchiveEntriesForRange({
            regionCodes: [dataset.regionCode],
            startPeriod: incomingPrev.period,
            endPeriod: incomingPrev.period,
            frequencies: [frequency],
          }).catch(() => [] as RespondentRHDataset[]);

          let existingPrev: RespondentRHDataset | null = localPrevMatches[0] ?? null;

          if (
            isSupabaseConfigured &&
            (!existingPrev || existingPrev.fileName === 'Supabase (inflasi_harga_responden)')
          ) {
            const remotePrevMap = await fetchRespondentDatasetsFromSupabase(
              incomingPrev.period,
              stateRef.current.customHierarchyNodes
            ).catch(() => null);
            const remoteCandidate = remotePrevMap?.[scopedKey];
            if (remoteCandidate && remoteCandidate.observations.length > 0) {
              existingPrev = remoteCandidate;
            }
          }

          const { merged: mergedPrev, status } = mergePreviousPeriodDataset(
            incomingPrev,
            existingPrev
          );

          await saveRespondentArchiveEntry(mergedPrev);
          periodsToRegister.push(mergedPrev.period);

          let prevSynced = false;
          let prevSavedRows = mergedPrev.observations.length;
          let prevError: string | undefined;

          if (isSupabaseConfigured) {
            try {
              prevSavedRows = await saveRespondentDatasetToSupabase(mergedPrev);
              prevSynced = true;
              setConnectionStatus('connected');
            } catch (err) {
              prevError =
                err instanceof Error
                  ? err.message
                  : 'Gagal menyimpan harga bulan lalu (N-1) ke Supabase.';
            }
          }

          prevPeriodResult = {
            period: mergedPrev.period,
            savedRows: prevSavedRows,
            status,
            syncedToSupabase: prevSynced,
            error: prevError,
          };
        }
      }

      setAvailableRespondentPeriods((prev) => {
        const map = new Map<string, PeriodSelection>();
        for (const p of [...prev, ...periodsToRegister]) {
          map.set(`${p.year}-${p.month}`, p);
        }
        return Array.from(map.values()).sort((a, b) =>
          b.year !== a.year ? b.year - a.year : b.month - a.month
        );
      });

      return {
        syncedToSupabase: currSynced,
        savedRows: currSavedRows,
        error: currError,
        prevPeriodResult,
      };
    },
    []
  );

  const scheduleRespondentSnapshotSync = useCallback((dataset: RespondentRHDataset) => {
    if (!isSupabaseConfigured || dataset.observations.length === 0) return;
    const key = `${dataset.regionCode}_${dataset.frequency}`;
    const existingTimer = snapshotSyncTimersRef.current[key];
    if (existingTimer) clearTimeout(existingTimer);
    snapshotSyncTimersRef.current[key] = setTimeout(() => {
      delete snapshotSyncTimersRef.current[key];
      void saveRespondentSnapshotToSupabase(dataset).catch(() => {
        // Edit tetap tersimpan aman secara lokal jika koneksi sementara terputus
      });
    }, 650);
  }, []);

  const updateRespondentAnnotation = useCallback(
    (
      regionCode: KabKotaCode,
      frequency: RespondentFrequency,
      observationId: string,
      patch: { catatan?: string; perluPerbaikan?: boolean }
    ) => {
      const scopedKey = `${regionCode}_${frequency}`;
      const ds = respondentDatasetsRef.current[scopedKey];
      if (!ds) return;
      let updatedTarget: typeof ds.observations[number] | null = null;
      const nextObservations = ds.observations.map((obs) => {
        if (obs.id !== observationId) return obs;
        updatedTarget = {
          ...obs,
          catatan: patch.catatan !== undefined ? patch.catatan : obs.catatan,
          perluPerbaikan:
            patch.perluPerbaikan !== undefined ? patch.perluPerbaikan : obs.perluPerbaikan,
        };
        return updatedTarget;
      });
      if (!updatedTarget) return;
      saveObservationAnnotation(ds.period, regionCode, frequency, updatedTarget, patch);
      const nextDs: RespondentRHDataset = {
        ...ds,
        observations: nextObservations,
      };
      respondentHydratedRef.current = true;
      setRespondentDatasetsState((prev) => ({
        ...prev,
        [scopedKey]: nextDs,
      }));
      void saveRespondentArchiveEntry(nextDs);
      scheduleRespondentSnapshotSync(nextDs);
    },
    [scheduleRespondentSnapshotSync]
  );

  const updateRespondentPrice = useCallback(
    (
      regionCode: KabKotaCode,
      frequency: RespondentFrequency,
      observationId: string,
      priceIndex: number,
      nextValue: number | null
    ) => {
      const scopedKey = `${regionCode}_${frequency}`;
      const ds = respondentDatasetsRef.current[scopedKey];
      if (!ds) return;
      let updatedTarget: typeof ds.observations[number] | null = null;
      const nextObservations = ds.observations.map((obs) => {
        if (obs.id !== observationId) return obs;
        const nextCurrPrices = [...obs.currPrices];
        if (priceIndex < 0 || priceIndex >= nextCurrPrices.length) return obs;
        nextCurrPrices[priceIndex] =
          nextValue !== null && Number.isFinite(nextValue) && nextValue > 0 ? nextValue : null;
        updatedTarget = recalculateRespondentObservation(obs, nextCurrPrices);
        return updatedTarget;
      });
      if (!updatedTarget) return;
      const targetObs: typeof ds.observations[number] = updatedTarget;
      saveObservationAnnotation(ds.period, regionCode, frequency, targetObs, {
        currPrices: targetObs.currPrices,
        originalCurrPrices: targetObs.originalCurrPrices,
        hargaDiperbaiki: Boolean(targetObs.hargaDiperbaiki),
      });
      const nextDs: RespondentRHDataset = {
        ...ds,
        observations: nextObservations,
        commoditySummaries: summarizeRespondentRH(nextObservations, frequency),
      };
      respondentHydratedRef.current = true;
      respondentDatasetsRef.current = {
        ...respondentDatasetsRef.current,
        [scopedKey]: nextDs,
      };
      setRespondentDatasetsState((prev) => ({
        ...prev,
        [scopedKey]: nextDs,
      }));
      void saveRespondentArchiveEntry(nextDs);
      scheduleRespondentSnapshotSync(nextDs);
    },
    [scheduleRespondentSnapshotSync]
  );

  const resetRespondentPrice = useCallback(
    (regionCode: KabKotaCode, frequency: RespondentFrequency, observationId: string) => {
      const scopedKey = `${regionCode}_${frequency}`;
      const ds = respondentDatasetsRef.current[scopedKey];
      if (!ds) return;
      let updatedTarget: typeof ds.observations[number] | null = null;
      const nextObservations = ds.observations.map((obs) => {
        if (obs.id !== observationId || !obs.originalCurrPrices) return obs;
        updatedTarget = recalculateRespondentObservation(obs, obs.originalCurrPrices);
        return updatedTarget;
      });
      if (!updatedTarget) return;
      const targetObs: typeof ds.observations[number] = updatedTarget;
      saveObservationAnnotation(ds.period, regionCode, frequency, targetObs, {
        currPrices: targetObs.currPrices,
        originalCurrPrices: undefined,
        hargaDiperbaiki: false,
      });
      const nextDs: RespondentRHDataset = {
        ...ds,
        observations: nextObservations,
        commoditySummaries: summarizeRespondentRH(nextObservations, frequency),
      };
      respondentHydratedRef.current = true;
      respondentDatasetsRef.current = {
        ...respondentDatasetsRef.current,
        [scopedKey]: nextDs,
      };
      setRespondentDatasetsState((prev) => ({
        ...prev,
        [scopedKey]: nextDs,
      }));
      void saveRespondentArchiveEntry(nextDs);
      scheduleRespondentSnapshotSync(nextDs);
    },
    [scheduleRespondentSnapshotSync]
  );

  const loadRespondentDatasetsForRange = useCallback(
    async (params: {
      regionCodes: KabKotaCode[];
      startPeriod: PeriodSelection;
      endPeriod: PeriodSelection;
      frequencies: RespondentFrequency[];
    }): Promise<RespondentRHDataset[]> => {
      const regSet = new Set<string>(params.regionCodes);
      const freqSet = new Set<RespondentFrequency>(params.frequencies);
      const minS = Math.min(
        params.startPeriod.year * 12 + (params.startPeriod.month - 1),
        params.endPeriod.year * 12 + (params.endPeriod.month - 1)
      );
      const maxS = Math.max(
        params.startPeriod.year * 12 + (params.startPeriod.month - 1),
        params.endPeriod.year * 12 + (params.endPeriod.month - 1)
      );

      const mergedByKey = new Map<string, RespondentRHDataset>();

      // 1. Muat arsip lokal (IndexedDB) sebagai baseline offline/instan
      const localArchive = await loadRespondentArchiveEntriesForRange(params).catch(
        () => [] as RespondentRHDataset[]
      );
      for (const ds of localArchive) {
        mergedByKey.set(`${ds.period.year}-${ds.period.month}_${ds.regionCode}_${ds.frequency}`, ds);
      }

      // 2. Muat data aktif yang sedang berada di memori (jika masuk rentang)
      for (const ds of Object.values(respondentDatasetsRef.current)) {
        if (!ds || !ds.period || ds.observations.length === 0) continue;
        if (!regSet.has(ds.regionCode) || !freqSet.has(ds.frequency)) continue;
        const s = ds.period.year * 12 + (ds.period.month - 1);
        if (s < minS || s > maxS) continue;
        mergedByKey.set(`${ds.period.year}-${ds.period.month}_${ds.regionCode}_${ds.frequency}`, ds);
      }

      // 3. Jika Supabase terhubung, tarik seluruh periode dalam rentang dari Supabase dan utamakan data terlengkap
      if (isSupabaseConfigured) {
        const remoteList = await fetchRespondentDatasetsForRangeFromSupabase({
          regionCodes: params.regionCodes,
          startPeriod: params.startPeriod,
          endPeriod: params.endPeriod,
          frequencies: params.frequencies,
          customNodes: stateRef.current.customHierarchyNodes,
        });

        for (const remoteDs of remoteList) {
          const k = `${remoteDs.period.year}-${remoteDs.period.month}_${remoteDs.regionCode}_${remoteDs.frequency}`;
          const existing = mergedByKey.get(k);
          const isFallback = remoteDs.fileName === 'Supabase (inflasi_harga_responden)';
          const hasFullLocal =
            Boolean(existing) &&
            Boolean(existing?.fileName) &&
            existing?.fileName !== 'Supabase (inflasi_harga_responden)';

          if (isFallback && hasFullLocal && existing) {
            mergedByKey.set(k, existing);
          } else {
            mergedByKey.set(k, applyAnnotationsToDataset(remoteDs));
          }
        }
      }

      const result = Array.from(mergedByKey.values()).sort((a, b) => {
        const sa = a.period.year * 12 + (a.period.month - 1);
        const sb = b.period.year * 12 + (b.period.month - 1);
        if (sa !== sb) return sa - sb;
        if (a.regionCode !== b.regionCode) return a.regionCode.localeCompare(b.regionCode);
        return a.frequency.localeCompare(b.frequency);
      });

      if (result.length > 0) {
        void saveRespondentArchiveBatch(result);
      }

      return result;
    },
    []
  );

  const resetToInitialData = useCallback(() => {
    const fresh = createInitialState();
    setState(fresh);
    respondentHydratedRef.current = true;
    setRespondentDatasetsState({});
    setAvailableRespondentPeriods([]);
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch {
      // Ignore
    }
    void clearRespondentDatasets();
  }, []);

  return {
    period: state.period,
    kabKotaInputs: state.kabKotaInputs,
    nk0Meta: state.nk0Meta ?? {},
    allNodes: computed.allNodes,
    results: computed.results,
    jejerRows: computed.jejerRows,
    history: state.history,
    respondentDatasets,
    connectionStatus,
    supabaseError,
    availablePeriods,
    availableRespondentPeriods,
    currentPeriodHasSupabaseData,
    setPeriod,
    applyMonthlyUpload,
    updateCommodityInput,
    rolloverPrevMonthNK,
    setRespondentDataset,
    updateRespondentAnnotation,
    updateRespondentPrice,
    resetRespondentPrice,
    loadRespondentDatasetsForRange,
    resetToInitialData,
    refreshFromSupabase: () => refreshFromSupabase(stateRef.current.period, false),
  };
}
