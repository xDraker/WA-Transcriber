/** Read only the selected voice note from an existing, same-origin WhatsApp cache.
 * Schema observed in Aero Wang's MIT project wa-voice-transcriber (see NOTICE).
 * No network fallback, playback, cache creation, or persistent extension storage.
 */
import type { AudioSource } from './audio-source';

const DB_NAME = 'model-storage';
const STORE = 'message';
const CACHE_NAME = 'lru-media-array-buffer-cache';
const MAX_KEYS = 5000;
const MAX_BYTES = 32 * 1024 * 1024;
const WAIT_MS = 5000;
const FULL_ID = /^(?:true|false)_[^\s_]+_[A-Za-z0-9]{8,128}$/;
const BARE_ID = /^[A-Za-z0-9]{8,128}$/;
const HASH = /^[A-Za-z0-9+/]{43}=$/;

export class CacheUnavailable extends Error {}
// Fixed classifications only. Never include keys, hashes, names or values.
export function newLookupTrace(domId: string, selectedId = domId) {
  const length = domId.length <= 16 ? '8–16' : domId.length <= 32 ? '17–32' : '33+';
  return {
    dom: (FULL_ID.test(domId) ? 'serializado' : BARE_ID.test(domId) ? 'corto' : 'otro') + ' (' + length + ')',
    selected: FULL_ID.test(selectedId) ? (domId === selectedId ? 'serializada propia' : 'serializada propietaria equivalente') : BARE_ID.test(selectedId) ? 'corta' : 'no compatible',
    primary: 'no consultada',
    internalId: 'no consultado',
    rowId: 'no consultado',
    scan: 'no consultado',
    cache: 'no consultada',
  };
}
export type LookupTrace = ReturnType<typeof newLookupTrace>;
export function formatLookupTrace(trace: LookupTrace): string {
  return [
    'ID DOM: ' + trace.dom, 'Clave usada: ' + trace.selected,
    'Clave primaria: ' + trace.primary, 'internalId: ' + trace.internalId,
    'rowId: ' + trace.rowId, 'Consulta limitada: ' + trace.scan,
    'Caché: ' + trace.cache,
  ].join('\n');
}

/** Only an exact serialized suffix from a selected DOM row is equivalent. */
export function sameSerializedId(full: string | null, bare: string | null): full is string {
  return !!full && !!bare && FULL_ID.test(full) && BARE_ID.test(bare) && full.endsWith('_' + bare);
}

export const cacheKeyFor = (hash: string) =>
  'https://_media_cache_v2_.whatsapp.com/' + CACHE_NAME + '_' + encodeURIComponent(hash);

function filehash(record: unknown): string {
  if (!record || typeof record !== 'object') throw new CacheUnavailable('No hay registro local de este audio.');
  const hash = (record as { filehash?: unknown }).filehash;
  if (typeof hash !== 'string' || !HASH.test(hash)) throw new CacheUnavailable('No se pudo verificar la identidad del audio.');
  return hash;
}

/** No upgrade: the enumeration is only for the named database, and the race
 * between enumeration and opening aborts rather than creating a database. */
async function existingDb(): Promise<IDBDatabase> {
  if (typeof indexedDB.databases !== 'function' ||
      !(await indexedDB.databases()).some(db => db.name === DB_NAME)) {
    throw new CacheUnavailable('El almacenamiento de WhatsApp aún no está disponible.');
  }
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME);
    let timedOut = false;
    const timer = setTimeout(() => { timedOut = true; reject(new CacheUnavailable('El almacenamiento local no respondió.')); }, WAIT_MS);
    const finish = () => { clearTimeout(timer); };
    // Even if the timer expired before open returned, close the late connection.
    const deadline = Date.now() + WAIT_MS;
    req.onupgradeneeded = () => req.transaction?.abort();
    req.onerror = () => { finish(); reject(new CacheUnavailable('No se pudo abrir el almacenamiento local.')); };
    req.onblocked = () => { timedOut = true; finish(); reject(new CacheUnavailable('El almacenamiento local está ocupado.')); };
    req.onsuccess = () => {
      finish();
      if (timedOut || Date.now() >= deadline) { req.result.close(); reject(new CacheUnavailable('El almacenamiento local no respondió.')); return; }
      resolve(req.result);
    };
  });
}

/** Full key: one direct get. Bare key: first try exact primary key, then
 * use observed unique internalId/rowId indexes if their schema matches, before a
 * bounded key-only scan. Never read unrelated records; reject mismatches. */
export async function resolveCachedHash(id: string, trace = newLookupTrace(id)): Promise<string> {
  if (!FULL_ID.test(id) && !BARE_ID.test(id)) throw new CacheUnavailable('Identificador de audio no compatible.');
  const db = await existingDb();
  try {
    if (!db.objectStoreNames.contains(STORE)) throw new CacheUnavailable('Formato de almacenamiento no compatible.');
    return await new Promise<string>((resolve, reject) => {
      const tx = db.transaction(STORE, 'readonly');
      const store = tx.objectStore(STORE);
      let result: string | undefined;
      let error: Error | undefined;
      const fail = (message: string) => { error = new CacheUnavailable(message); tx.abort(); };
      const timer = setTimeout(() => { if (trace.scan === 'en curso') trace.scan = 'tiempo agotado'; fail('No se pudo localizar el audio de forma segura.'); }, WAIT_MS);
      tx.oncomplete = () => { clearTimeout(timer); result ? resolve(result) : reject(error ?? new CacheUnavailable('No hay registro local de este audio.')); };
      tx.onabort = tx.onerror = () => { clearTimeout(timer); reject(error ?? new CacheUnavailable('Error de lectura del almacenamiento local.')); };
      const read = (key: IDBValidKey, next?: () => void, primary = false) => {
        const req = store.get(key);
        req.onsuccess = () => {
          if (primary) trace.primary = req.result === undefined ? 'sin coincidencia' : 'coincidencia exacta';
          if (req.result === undefined && next) { next(); return; }
          try { result = filehash(req.result); } catch (e) { error = e as Error; }
        };
      };
      const scan = () => {
        trace.scan = 'en curso';
        let match: string | undefined;
        let count = 0;
        const req = store.openKeyCursor();
        req.onsuccess = () => {
          const cursor = req.result;
          if (!cursor) { trace.scan = match ? 'coincidencia única' : 'sin coincidencia'; if (match) read(match); return; }
          if (++count > MAX_KEYS) { trace.scan = 'límite alcanzado'; fail('No se pudo localizar el audio de forma segura.'); return; }
          const key = cursor.primaryKey;
          if (typeof key === 'string' && FULL_ID.test(key) && key.endsWith('_' + id)) {
            if (match) { trace.scan = 'ambigua'; fail('Hay más de un registro local para este audio.'); return; }
            match = key;
          }
          cursor.continue();
        };
      };
      const lookupIndex = (name: 'internalId' | 'rowId', next: () => void) => {
        // The owner supplied schema metadata for these two unique indexes.
        // The value type is unknown: query only the exact selected string.
        if (store.keyPath !== 'id' || !store.indexNames.contains(name)) {
          trace[name] = 'no compatible'; next(); return;
        }
        const index = store.index(name);
        if (index.keyPath !== name || !index.unique || index.multiEntry) {
          trace[name] = 'no compatible'; next(); return;
        }
        const req = index.getKey(IDBKeyRange.only(id));
        req.onsuccess = () => {
          const key = req.result;
          if (key === undefined) { trace[name] = 'sin coincidencia exacta'; next(); return; }
          if (typeof key !== 'string' || (key !== id && !sameSerializedId(key, id))) {
            trace[name] = typeof key === 'string' ? 'clave textual no equivalente' : 'clave no textual';
            fail('El índice local no coincide con el mensaje seleccionado.');
            return;
          }
          trace[name] = key === id ? 'clave corta verificada' : 'clave serializada verificada';
          read(key);
        };
      };
      // Full IDs must never use a partial match or fallback.
      if (FULL_ID.test(id)) read(id, undefined, true);
      else read(id, () => lookupIndex('internalId', () => lookupIndex('rowId', scan)), true);
    });
  } finally { db.close(); }
}

function isOggOpus(bytes: Uint8Array): boolean {
  // Ogg capture pattern and first packet OpusHead (page segment table length).
  if (bytes.length < 47 || bytes[0] !== 79 || bytes[1] !== 103 ||
      bytes[2] !== 103 || bytes[3] !== 83 || bytes[4] !== 0 || !(bytes[5] & 2)) return false;
  const offset = 27 + bytes[26];
  return bytes[26] > 0 && offset + 19 <= bytes.length && bytes[27] >= 19 &&
    String.fromCharCode(...bytes.subarray(offset, offset + 8)) === 'OpusHead';
}

export async function recoverCachedVoice(id: string, trace = newLookupTrace(id)): Promise<ArrayBuffer> {
  const hash = await resolveCachedHash(id, trace);
  // match() never creates a cache or fetches a URL.
  const hit = await caches.match(cacheKeyFor(hash), { cacheName: CACHE_NAME });
  trace.cache = hit && hit.ok && hit.body ? 'encontrada' : 'sin archivo';
  if (!hit || !hit.ok || !hit.body) throw new CacheUnavailable('Audio no disponible en la caché local.');
  const reader = hit.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_BYTES) throw new CacheUnavailable('El audio supera el límite de lectura local de 32 MB.');
      chunks.push(value);
    }
  } finally { await reader.cancel().catch(() => {}); reader.releaseLock(); }
  const bytes = new Uint8Array(size);
  let position = 0;
  for (const chunk of chunks) { bytes.set(chunk, position); position += chunk.byteLength; }
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  if (btoa(String.fromCharCode(...digest)) !== hash) { trace.cache = 'hash no coincide'; throw new CacheUnavailable('El audio local no coincide con su identidad.'); }
  if (!isOggOpus(bytes)) { trace.cache = 'formato incompatible'; throw new CacheUnavailable('El audio local no tiene un formato Ogg/Opus compatible.'); }
  trace.cache = 'verificada';
  return bytes.buffer;
}

export const cachedVoiceSource: AudioSource = { name: 'whatsapp-cache', getAudio: recoverCachedVoice };
