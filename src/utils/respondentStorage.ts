import type {
  KabKotaCode,
  PeriodSelection,
  RespondentFrequency,
  RespondentPriceObservation,
  RespondentRHDataset,
} from '../types/inflasi';
import { recalculateRespondentObservation, summarizeRespondentRH } from './excelParser';

const DB_NAME = 'kalbar_ihk_respondent_db';
const STORE_NAME = 'datasets';
const RECORD_KEY = 'all_respondent_datasets_v1';
const ARCHIVE_RECORD_KEY = 'respondent_archive_by_period_v1';
const ANNOTATIONS_STORAGE_KEY = 'kalbar_ihk_respondent_annotations_v1';

export interface RespondentObservationAnnotation {
  catatan?: string;
  perluPerbaikan?: boolean;
  currPrices?: (number | null)[];
  originalCurrPrices?: (number | null)[];
  hargaDiperbaiki?: boolean;
  updatedAt?: string;
}

type AnnotationStoreMap = Record<string, Record<string, RespondentObservationAnnotation>>;

export function buildDatasetAnnotationScopeKey(
  period: PeriodSelection,
  regionCode: string,
  frequency: RespondentFrequency
): string {
  return `${period.year}-${period.month}_${regionCode}_${frequency}`;
}

export function buildObservationAnnotationKey(
  obs: Pick<RespondentPriceObservation, 'kodeKomoditas' | 'kodeKualitas' | 'namaResponden' | 'pasar'>
): string {
  return `${obs.kodeKomoditas}|${obs.kodeKualitas}|${obs.namaResponden.trim()}|${obs.pasar.trim()}`;
}

function readAllAnnotations(): AnnotationStoreMap {
  try {
    const raw = localStorage.getItem(ANNOTATIONS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as AnnotationStoreMap;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export function saveObservationAnnotation(
  period: PeriodSelection,
  regionCode: string,
  frequency: RespondentFrequency,
  obs: RespondentPriceObservation,
  patch: {
    catatan?: string;
    perluPerbaikan?: boolean;
    currPrices?: (number | null)[];
    originalCurrPrices?: (number | null)[];
    hargaDiperbaiki?: boolean;
  }
): void {
  try {
    const all = readAllAnnotations();
    const scopeKey = buildDatasetAnnotationScopeKey(period, regionCode, frequency);
    const obsKey = buildObservationAnnotationKey(obs);
    const currentScope = { ...(all[scopeKey] ?? {}) };
    const existing = currentScope[obsKey];

    const rawCatatan = patch.catatan !== undefined ? patch.catatan : (obs.catatan ?? existing?.catatan ?? '');
    const nextCatatanTrimmed = rawCatatan.trim();
    const nextFlag =
      patch.perluPerbaikan !== undefined
        ? Boolean(patch.perluPerbaikan)
        : Boolean(obs.perluPerbaikan ?? existing?.perluPerbaikan);
    const nextHargaDiperbaiki =
      patch.hargaDiperbaiki !== undefined
        ? Boolean(patch.hargaDiperbaiki)
        : Boolean(obs.hargaDiperbaiki ?? existing?.hargaDiperbaiki);

    if (!nextCatatanTrimmed && !nextFlag && !nextHargaDiperbaiki) {
      delete currentScope[obsKey];
    } else {
      const nextCurrPrices = nextHargaDiperbaiki
        ? (patch.currPrices ?? obs.currPrices ?? existing?.currPrices)
        : undefined;
      const nextOrigPrices = nextHargaDiperbaiki
        ? (patch.originalCurrPrices ?? obs.originalCurrPrices ?? existing?.originalCurrPrices)
        : undefined;
      currentScope[obsKey] = {
        ...(rawCatatan ? { catatan: rawCatatan } : {}),
        ...(nextFlag ? { perluPerbaikan: true } : {}),
        ...(nextHargaDiperbaiki && nextCurrPrices
          ? {
              hargaDiperbaiki: true,
              currPrices: nextCurrPrices,
              originalCurrPrices: nextOrigPrices,
            }
          : {}),
        updatedAt: new Date().toISOString(),
      };
    }

    if (Object.keys(currentScope).length === 0) {
      delete all[scopeKey];
    } else {
      all[scopeKey] = currentScope;
    }
    localStorage.setItem(ANNOTATIONS_STORAGE_KEY, JSON.stringify(all));
  } catch {
    // Ignore storage quota errors
  }
}

export function applyAnnotationsToDataset(
  dataset: RespondentRHDataset
): RespondentRHDataset {
  const all = readAllAnnotations();
  const scopeKey = buildDatasetAnnotationScopeKey(
    dataset.period,
    dataset.regionCode,
    dataset.frequency
  );
  const scopeMap = all[scopeKey];
  if (!scopeMap || Object.keys(scopeMap).length === 0) return dataset;

  let changed = false;
  let pricesChanged = false;
  const nextObs = dataset.observations.map((obs) => {
    const ann = scopeMap[buildObservationAnnotationKey(obs)];
    if (!ann) return obs;
    changed = true;

    let updated: RespondentPriceObservation = {
      ...obs,
      catatan: ann.catatan ?? obs.catatan ?? '',
      perluPerbaikan: ann.perluPerbaikan ?? obs.perluPerbaikan ?? false,
    };

    if (
      ann.hargaDiperbaiki &&
      Array.isArray(ann.currPrices) &&
      ann.currPrices.length === obs.currPrices.length
    ) {
      pricesChanged = true;
      updated = recalculateRespondentObservation(
        {
          ...updated,
          originalCurrPrices:
            ann.originalCurrPrices ?? obs.originalCurrPrices ?? [...obs.currPrices],
        },
        ann.currPrices
      );
    }

    return updated;
  });

  if (!changed) return dataset;
  return {
    ...dataset,
    observations: nextObs,
    commoditySummaries: pricesChanged
      ? summarizeRespondentRH(nextObs, dataset.frequency)
      : dataset.commoditySummaries,
  };
}

function openDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function loadRespondentDatasets(): Promise<Record<string, RespondentRHDataset>> {
  const db = await openDb();
  if (!db) return {};
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(RECORD_KEY);
      req.onsuccess = () => {
        const res = req.result as Record<string, RespondentRHDataset> | undefined;
        resolve(res && typeof res === 'object' ? res : {});
      };
      req.onerror = () => resolve({});
    } catch {
      resolve({});
    }
  });
}

export async function saveRespondentDatasets(
  datasets: Record<string, RespondentRHDataset>
): Promise<void> {
  const db = await openDb();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      store.put(datasets, RECORD_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function clearRespondentDatasets(): Promise<void> {
  try {
    localStorage.removeItem(ANNOTATIONS_STORAGE_KEY);
  } catch {
    // Ignore
  }
  const db = await openDb();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      store.delete(RECORD_KEY);
      store.delete(ARCHIVE_RECORD_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

function buildArchiveKey(
  period: PeriodSelection,
  regionCode: string,
  frequency: RespondentFrequency
): string {
  return `${period.year}-${period.month}_${regionCode}_${frequency}`;
}

function toMonthSerial(p: PeriodSelection): number {
  return p.year * 12 + (p.month - 1);
}

async function readArchiveMap(db: IDBDatabase): Promise<Record<string, RespondentRHDataset>> {
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(ARCHIVE_RECORD_KEY);
      req.onsuccess = () => {
        const res = req.result as Record<string, RespondentRHDataset> | undefined;
        resolve(res && typeof res === 'object' ? res : {});
      };
      req.onerror = () => resolve({});
    } catch {
      resolve({});
    }
  });
}

async function writeArchiveMap(
  db: IDBDatabase,
  map: Record<string, RespondentRHDataset>
): Promise<void> {
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      store.put(map, ARCHIVE_RECORD_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function saveRespondentArchiveBatch(
  datasets: RespondentRHDataset[]
): Promise<void> {
  if (datasets.length === 0) return;
  const db = await openDb();
  if (!db) return;
  try {
    const existing = await readArchiveMap(db);
    let updated = false;
    for (const ds of datasets) {
      if (!ds || !ds.period || ds.observations.length === 0) continue;
      const key = buildArchiveKey(ds.period, ds.regionCode, ds.frequency);
      existing[key] = ds;
      updated = true;
    }
    if (updated) {
      await writeArchiveMap(db, existing);
    }
  } catch {
    // Ignore storage errors
  }
}

export async function saveRespondentArchiveEntry(dataset: RespondentRHDataset): Promise<void> {
  await saveRespondentArchiveBatch([dataset]);
}

export async function loadRespondentArchiveEntriesForRange(params: {
  regionCodes: KabKotaCode[];
  startPeriod: PeriodSelection;
  endPeriod: PeriodSelection;
  frequencies: RespondentFrequency[];
}): Promise<RespondentRHDataset[]> {
  const db = await openDb();
  if (!db) return [];
  const archive = await readArchiveMap(db);
  const minS = toMonthSerial(params.startPeriod);
  const maxS = toMonthSerial(params.endPeriod);
  const regSet = new Set<string>(params.regionCodes);
  const freqSet = new Set<RespondentFrequency>(params.frequencies);

  const matched: RespondentRHDataset[] = [];
  for (const ds of Object.values(archive)) {
    if (!ds || !ds.period || !Array.isArray(ds.observations)) continue;
    if (!regSet.has(ds.regionCode)) continue;
    if (!freqSet.has(ds.frequency)) continue;
    const s = toMonthSerial(ds.period);
    if (s < minS || s > maxS) continue;
    matched.push(applyAnnotationsToDataset(ds));
  }
  return matched;
}

export async function listRespondentArchivePeriods(
  regionCodes?: KabKotaCode[]
): Promise<PeriodSelection[]> {
  const db = await openDb();
  if (!db) return [];
  const archive = await readArchiveMap(db);
  const regSet = regionCodes ? new Set<string>(regionCodes) : null;
  const uniq = new Map<string, PeriodSelection>();

  for (const ds of Object.values(archive)) {
    if (!ds || !ds.period || ds.observations.length === 0) continue;
    if (regSet && !regSet.has(ds.regionCode)) continue;
    const p = ds.period;
    uniq.set(`${p.year}-${p.month}`, { year: p.year, month: p.month });
  }

  return Array.from(uniq.values()).sort((a, b) =>
    b.year !== a.year ? b.year - a.year : b.month - a.month
  );
}

