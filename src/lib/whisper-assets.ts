import manifest from './whisper-models.json';

export type ModelId = 'small' | 'base' | 'tiny';
type Asset = { path: string; size: number; sha256: string };
type Model = { repository: string; revision: string; files: Asset[] };
export const models = manifest as Record<ModelId, Model>;
export const modelCache = 'wa-whisper-models-v1';
const hub = 'https://huggingface.co';
const allowedResponseOrigins = new Set([hub, 'https://cas-bridge.xethub.hf.co', 'https://us.aws.cdn.hf.co']);

export function modelUrl(model: ModelId, asset: Asset) {
  const descriptor = models[model];
  return hub + '/' + descriptor.repository + '/resolve/' + descriptor.revision + '/' + asset.path;
}

export function isModelId(value: unknown): value is ModelId {
  return value === 'small' || value === 'base' || value === 'tiny';
}

async function verify(bytes: ArrayBuffer, asset: Asset): Promise<boolean> {
  if (bytes.byteLength !== asset.size) return false;
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  const actual = Array.from(digest, byte => byte.toString(16).padStart(2, '0')).join('');
  return actual === asset.sha256;
}

async function matching(cache: Cache, model: ModelId, asset: Asset): Promise<ArrayBuffer | null> {
  const url = modelUrl(model, asset);
  const hit = await cache.match(url);
  if (!hit) return null;
  const bytes = await hit.arrayBuffer();
  if (await verify(bytes, asset)) return bytes;
  await cache.delete(url);
  return null;
}

export async function modelReady(model: ModelId): Promise<boolean> {
  const cache = await caches.open(modelCache);
  for (const asset of models[model].files) if (!(await matching(cache, model, asset))) return false;
  return true;
}

type Progress = (done: number, total: number) => void;

/** This is the only network path; it receives no file/audio/transcript data. */
export async function downloadModel(model: ModelId, signal: AbortSignal, progress: Progress): Promise<void> {
  const cache = await caches.open(modelCache);
  const files = models[model].files;
  const total = files.reduce((sum, asset) => sum + asset.size, 0);
  let done = 0;
  for (const asset of files) {
    signal.throwIfAborted();
    if (await matching(cache, model, asset)) { done += asset.size; progress(done, total); continue; }
    const url = modelUrl(model, asset);
    const response = await fetch(url, {
      method: 'GET', credentials: 'omit', referrerPolicy: 'no-referrer', signal,
    });
    if (!response.ok || response.status !== 200 || !response.body ||
        !allowedResponseOrigins.has(new URL(response.url).origin)) throw new Error('No se pudo descargar el modelo de la fuente permitida.');
    const reader = response.body.getReader();
    const bytes = new Uint8Array(asset.size);
    let offset = 0;
    try {
      for (;;) {
        const {done: complete, value} = await reader.read();
        if (complete) break;
        if (offset + value.byteLength > bytes.length) throw new Error('Tamaño de archivo de modelo no válido.');
        bytes.set(value, offset);
        offset += value.byteLength;
        progress(done + offset, total);
      }
    } finally { await reader.cancel().catch(() => {}); reader.releaseLock(); }
    signal.throwIfAborted();
    if (offset !== asset.size || !(await verify(bytes.buffer, asset))) throw new Error('El archivo descargado del modelo no supera la validación SHA-256.');
    const type = asset.path.endsWith('.onnx') ? 'application/octet-stream' : 'application/json';
    await cache.put(url, new Response(bytes, { headers: {'Content-Type': type} }));
    done += asset.size;
    progress(done, total);
  }
  signal.throwIfAborted();
}

/** Cache-only fetch adapter for Transformers.js. It cannot download anything. */
export function cacheOnlyFetch(model: ModelId): typeof fetch {
  return async (input, init) => {
    const request = input instanceof Request ? input : null;
    const url = request?.url ?? String(input);
    const method = init?.method ?? request?.method ?? 'GET';
    if (method.toUpperCase() !== 'GET' || init?.body != null || request?.body != null) throw new Error('Solicitud del modelo no permitida.');
    const asset = models[model].files.find(file => modelUrl(model, file) === url);
    if (!asset) throw new Error('Recurso del modelo no permitido.');
    const cache = await caches.open(modelCache);
    const bytes = await matching(cache, model, asset);
    if (!bytes) throw new Error('Modelo local ausente o dañado; vuelve a descargarlo.');
    const range = new Headers(init?.headers ?? request?.headers).get('Range');
    if (range === 'bytes=0-0') return new Response(bytes.slice(0,1), {status:206, headers: {
      'Content-Range': 'bytes 0-0/' + asset.size, 'Content-Length': '1',
    }});
    if (range) throw new Error('Rango de modelo no permitido.');
    return new Response(bytes, {headers: {
      'Content-Type': asset.path.endsWith('.onnx') ? 'application/octet-stream' : 'application/json',
      'Content-Length': String(asset.size),
    }});
  };
}
