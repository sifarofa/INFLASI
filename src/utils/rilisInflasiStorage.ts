import { supabase } from '../lib/supabase';
import type {
  RilisDatabaseState,
  RilisInflasiRecord,
  RilisRegionLevel,
  RilisUploadLogItem,
} from '../types/rilisInflasi';

const IDB_NAME = 'kalbar_rilis_paparan_db';
const IDB_STORE = 'rilis_state';
const IDB_KEY = 'active_rilis_database_v1';

const SUPABASE_CHUNK_CHARS = 300_000;
const RILIS_META_PREFIX = 'RILIS_DB_META|';
const RILIS_CHUNK_PREFIX = 'RILIS_DB_CHUNK|';
const RILIS_CLEAR_PREFIX = 'RILIS_DB_CLEAR|';

export function createEmptyRilisDatabaseState(): RilisDatabaseState {
  return {
    version: 1,
    updatedAt: new Date().toISOString(),
    records: [],
    uploadLogs: [],
    lockedSbhCodes: [],
  };
}

function openDatabase(): Promise<IDBDatabase | null> {
  if (typeof window === 'undefined' || !window.indexedDB) {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    try {
      const request = window.indexedDB.open(IDB_NAME, 1);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(IDB_STORE)) {
          db.createObjectStore(IDB_STORE);
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function saveRilisDatabaseToIndexedDB(state: RilisDatabaseState): Promise<void> {
  const db = await openDatabase();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).put(state, IDB_KEY);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
    } catch {
      db.close();
      resolve();
    }
  });
}

export async function loadRilisDatabaseFromIndexedDB(): Promise<RilisDatabaseState | null> {
  const db = await openDatabase();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const req = tx.objectStore(IDB_STORE).get(IDB_KEY);
      req.onsuccess = () => {
        db.close();
        const res = req.result as RilisDatabaseState | undefined;
        if (res && Array.isArray(res.records)) {
          resolve({
            version: res.version ?? 1,
            updatedAt: res.updatedAt ?? new Date().toISOString(),
            records: res.records,
            uploadLogs: Array.isArray(res.uploadLogs) ? res.uploadLogs : [],
            lockedSbhCodes: Array.isArray(res.lockedSbhCodes) ? res.lockedSbhCodes : [],
          });
        } else {
          resolve(null);
        }
      };
      req.onerror = () => {
        db.close();
        resolve(null);
      };
    } catch {
      db.close();
      resolve(null);
    }
  });
}

export async function clearRilisDatabaseInIndexedDB(): Promise<void> {
  const db = await openDatabase();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).delete(IDB_KEY);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
    } catch {
      db.close();
      resolve();
    }
  });
}

// ============================================================================
// COMPACT GZIP SUPABASE SYNC (uses existing inflasi_upload_logs table)
// ============================================================================

interface CompactRilisPayload {
  v: 1;
  regions: Array<[string, string, string, string, string, RilisRegionLevel]>;
  commodities: Array<[string, string, string, 0 | 1 | 2 | 3, string, string]>;
  rows: Array<
    [
      number, // regionIdx
      number, // commIdx
      number, // tahun
      number, // bulan
      number | null, // nk
      number | null, // bobotSbh
      number, // ihk
      number, // infMom
      number, // infYtd
      number, // infYoy
      number, // andilMom
      number, // andilYtd
      number // andilYoy
    ]
  >;
  uploadLogs: RilisUploadLogItem[];
  lockedSbhCodes: string[];
}

interface RilisMetaHeader {
  updatedAt: string;
  rowCount: number;
  encoding: 'gzip-v1' | 'plain-v1';
}

function uint8ToBase64(bytes: Uint8Array): string {
  const SLICE = 0x8000;
  const parts: string[] = [];
  for (let i = 0; i < bytes.length; i += SLICE) {
    parts.push(String.fromCharCode(...bytes.subarray(i, i + SLICE)));
  }
  return btoa(parts.join(''));
}

function base64ToUint8(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    out[i] = bin.charCodeAt(i);
  }
  return out;
}

async function compressText(text: string): Promise<{ encoding: 'gzip-v1' | 'plain-v1'; payload: string }> {
  if (typeof CompressionStream !== 'undefined') {
    try {
      const encoded = new TextEncoder().encode(text);
      const copy = new Uint8Array(encoded.length);
      copy.set(encoded);
      const stream = new Blob([copy.buffer]).stream().pipeThrough(new CompressionStream('gzip'));
      const buf = await new Response(stream).arrayBuffer();
      return { encoding: 'gzip-v1', payload: uint8ToBase64(new Uint8Array(buf)) };
    } catch {
      // Fallback to plain JSON
    }
  }
  return { encoding: 'plain-v1', payload: text };
}

async function decompressText(payload: string, encoding: 'gzip-v1' | 'plain-v1'): Promise<string> {
  if (encoding === 'gzip-v1') {
    if (typeof DecompressionStream === 'undefined') {
      throw new Error('Browser tidak mendukung DecompressionStream untuk membaca snapshot Supabase.');
    }
    const bytes = base64ToUint8(payload);
    const copy = new Uint8Array(bytes.length);
    copy.set(bytes);
    const stream = new Blob([copy.buffer]).stream().pipeThrough(new DecompressionStream('gzip'));
    return await new Response(stream).text();
  }
  return payload;
}

function encodeRilisState(state: RilisDatabaseState): CompactRilisPayload {
  const regMap = new Map<string, number>();
  const commMap = new Map<string, number>();
  const regions: CompactRilisPayload['regions'] = [];
  const commodities: CompactRilisPayload['commodities'] = [];
  const rows: CompactRilisPayload['rows'] = [];

  for (const r of state.records) {
    const rKey = `${r.kodeKota}|${r.namaKota}|${r.provinsiKode}|${r.regionLevel}`;
    let rIdx = regMap.get(rKey);
    if (rIdx === undefined) {
      rIdx = regions.length;
      regMap.set(rKey, rIdx);
      regions.push([
        r.kodeKota,
        r.rawKodeKota,
        r.namaKota,
        r.provinsiKode,
        r.provinsiNama,
        r.regionLevel,
      ]);
    }

    const cKey = `${r.flag}|${r.kodeKomoditas}|${r.namaKomoditas}`;
    let cIdx = commMap.get(cKey);
    if (cIdx === undefined) {
      cIdx = commodities.length;
      commMap.set(cKey, cIdx);
      commodities.push([
        r.kodeKomoditas,
        r.rawKodeKomoditas,
        r.namaKomoditas,
        r.flag,
        r.kelompokKode,
        r.kelompokNama,
      ]);
    }

    rows.push([
      rIdx,
      cIdx,
      r.tahun,
      r.bulan,
      r.nk,
      r.bobotSbh,
      r.ihk,
      r.infMom,
      r.infYtd,
      r.infYoy,
      r.andilMom,
      r.andilYtd,
      r.andilYoy,
    ]);
  }

  return {
    v: 1,
    regions,
    commodities,
    rows,
    uploadLogs: state.uploadLogs,
    lockedSbhCodes: state.lockedSbhCodes,
  };
}

function decodeRilisState(meta: RilisMetaHeader, compact: CompactRilisPayload): RilisDatabaseState {
  const records: RilisInflasiRecord[] = compact.rows.map((t) => {
    const reg = compact.regions[t[0]];
    const comm = compact.commodities[t[1]];
    return {
      kodeKota: reg?.[0] ?? '',
      rawKodeKota: reg?.[1] ?? '',
      namaKota: reg?.[2] ?? '',
      provinsiKode: reg?.[3] ?? '',
      provinsiNama: reg?.[4] ?? '',
      regionLevel: reg?.[5] ?? 'KABKOTA',
      kodeKomoditas: comm?.[0] ?? '',
      rawKodeKomoditas: comm?.[1] ?? '',
      namaKomoditas: comm?.[2] ?? '',
      flag: (comm?.[3] ?? 3) as 0 | 1 | 2 | 3,
      kelompokKode: comm?.[4] ?? '01',
      kelompokNama: comm?.[5] ?? '',
      tahun: t[2],
      bulan: t[3],
      nk: t[4],
      bobotSbh: t[5],
      ihk: t[6],
      infMom: t[7],
      infYtd: t[8],
      infYoy: t[9],
      andilMom: t[10],
      andilYtd: t[11],
      andilYoy: t[12],
    };
  });

  return {
    version: 1,
    updatedAt: meta.updatedAt,
    records,
    uploadLogs: Array.isArray(compact.uploadLogs) ? compact.uploadLogs : [],
    lockedSbhCodes: Array.isArray(compact.lockedSbhCodes) ? compact.lockedSbhCodes : [],
  };
}

export async function saveRilisDatabaseToSupabase(
  state: RilisDatabaseState
): Promise<{ totalChunks: number; rowCount: number }> {
  if (!supabase) {
    throw new Error('Supabase belum terhubung.');
  }

  const compact = encodeRilisState(state);
  const jsonText = JSON.stringify(compact);
  const { encoding, payload } = await compressText(jsonText);

  const chunks: string[] = [];
  for (let i = 0; i < payload.length; i += SUPABASE_CHUNK_CHARS) {
    chunks.push(payload.slice(i, i + SUPABASE_CHUNK_CHARS));
  }
  if (chunks.length === 0) chunks.push('');

  const batchId = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const now = new Date();
  const tahun = now.getFullYear();
  const bulan = now.getMonth() + 1;

  for (let i = 0; i < chunks.length; i++) {
    const { error: chunkErr } = await supabase.from('inflasi_upload_logs').insert({
      tahun,
      bulan,
      jenis_upload: `${RILIS_CHUNK_PREFIX}${batchId}|${i}|${chunks.length}`,
      nama_file: chunks[i],
      jumlah_baris: chunks[i].length,
    });
    if (chunkErr) {
      throw new Error(chunkErr.message || `Gagal menyimpan potongan data Rilis #${i + 1} ke Supabase.`);
    }
  }

  const metaHeader: RilisMetaHeader = {
    updatedAt: state.updatedAt,
    rowCount: state.records.length,
    encoding,
  };

  const { error: metaErr } = await supabase.from('inflasi_upload_logs').insert({
    tahun,
    bulan,
    jenis_upload: `${RILIS_META_PREFIX}${batchId}|${chunks.length}`,
    nama_file: JSON.stringify(metaHeader),
    jumlah_baris: state.records.length,
  });

  if (metaErr) {
    throw new Error(metaErr.message || 'Gagal menyimpan metadata Rilis & Paparan ke Supabase.');
  }

  try {
    await supabase
      .from('inflasi_upload_logs')
      .delete()
      .like('jenis_upload', 'RILIS_DB_%')
      .not('jenis_upload', 'like', `%${batchId}%`);
  } catch {
    // Ignore if RLS restricts DELETE
  }

  return { totalChunks: chunks.length, rowCount: state.records.length };
}

export type FetchRilisDbResult =
  | { status: 'EMPTY' }
  | { status: 'CLEARED'; clearedAt: string }
  | { status: 'FOUND'; state: RilisDatabaseState; syncedAt: string };

export async function fetchRilisDatabaseFromSupabase(): Promise<FetchRilisDbResult> {
  if (!supabase) return { status: 'EMPTY' };

  const { data: metaRows, error: metaErr } = await supabase
    .from('inflasi_upload_logs')
    .select('id,tahun,bulan,jenis_upload,nama_file,jumlah_baris,created_at')
    .or(`jenis_upload.like.${RILIS_META_PREFIX}%,jenis_upload.like.${RILIS_CLEAR_PREFIX}%`)
    .order('created_at', { ascending: false })
    .limit(5);

  if (metaErr) {
    throw new Error(metaErr.message || 'Gagal memeriksa data Rilis & Paparan di Supabase.');
  }
  if (!metaRows || metaRows.length === 0) {
    return { status: 'EMPTY' };
  }

  for (const candidate of metaRows) {
    const jenis = String(candidate.jenis_upload ?? '');
    if (jenis.startsWith(RILIS_CLEAR_PREFIX)) {
      return {
        status: 'CLEARED',
        clearedAt: candidate.created_at ?? new Date().toISOString(),
      };
    }
    if (!jenis.startsWith(RILIS_META_PREFIX)) continue;

    const parts = jenis.split('|');
    const batchId = parts[1];
    const totalChunks = Number(parts[2] ?? 0);
    if (!batchId || !Number.isFinite(totalChunks) || totalChunks <= 0) continue;

    let meta: RilisMetaHeader;
    try {
      meta = JSON.parse(String(candidate.nama_file ?? '{}')) as RilisMetaHeader;
    } catch {
      continue;
    }

    const expectedKeys: string[] = [];
    for (let i = 0; i < totalChunks; i++) {
      expectedKeys.push(`${RILIS_CHUNK_PREFIX}${batchId}|${i}|${totalChunks}`);
    }

    const chunkMap = new Map<string, string>();
    for (let i = 0; i < expectedKeys.length; i += 15) {
      const batch = expectedKeys.slice(i, i + 15);
      const { data: chunkData, error: chunkErr } = await supabase
        .from('inflasi_upload_logs')
        .select('jenis_upload,nama_file')
        .in('jenis_upload', batch);
      if (chunkErr) {
        throw new Error(chunkErr.message || 'Gagal memuat potongan snapshot Rilis dari Supabase.');
      }
      for (const row of chunkData ?? []) {
        if (row.jenis_upload) {
          chunkMap.set(row.jenis_upload, String(row.nama_file ?? ''));
        }
      }
    }

    const chunkStrings: string[] = [];
    let missing = false;
    for (const k of expectedKeys) {
      const val = chunkMap.get(k);
      if (val === undefined) {
        missing = true;
        break;
      }
      chunkStrings.push(val);
    }
    if (missing) continue;

    const jsonText = await decompressText(chunkStrings.join(''), meta.encoding ?? 'plain-v1');
    const compact = JSON.parse(jsonText) as CompactRilisPayload;
    const state = decodeRilisState(meta, compact);

    return {
      status: 'FOUND',
      state,
      syncedAt: candidate.created_at ?? meta.updatedAt ?? new Date().toISOString(),
    };
  }

  return { status: 'EMPTY' };
}

export async function clearRilisDatabaseInSupabase(): Promise<void> {
  if (!supabase) return;
  const batchId = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const now = new Date();
  try {
    await supabase.from('inflasi_upload_logs').delete().like('jenis_upload', 'RILIS_DB_%');
  } catch {
    // Ignore if RLS restricts DELETE
  }

  const { error } = await supabase.from('inflasi_upload_logs').insert({
    tahun: now.getFullYear(),
    bulan: now.getMonth() + 1,
    jenis_upload: `${RILIS_CLEAR_PREFIX}${batchId}`,
    nama_file: JSON.stringify({ clearedAt: now.toISOString() }),
    jumlah_baris: 0,
  });
  if (error) {
    throw new Error(error.message || 'Gagal menghapus snapshot Rilis & Paparan di Supabase.');
  }
}
