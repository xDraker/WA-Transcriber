/** Local-only recovery from the exact selected native player, or a manual file.
 * No media playback, remote download, intercepted hooks or persisted content.
 */
const MAX_BYTES = 32 * 1024 * 1024;
const MEDIA_ROW = '[data-id]';

export class LocalAudioUnavailable extends Error {}

function validateOggOpus(bytes: Uint8Array): ArrayBuffer {
  if (bytes.length < 47 || bytes[0] !== 79 || bytes[1] !== 103 ||
      bytes[2] !== 103 || bytes[3] !== 83 || bytes[4] !== 0 || !(bytes[5] & 2)) {
    throw new LocalAudioUnavailable('Audio local incompatible: se requiere Ogg/Opus.');
  }
  const offset = 27 + bytes[26];
  if (!bytes[26] || offset + 19 > bytes.length || bytes[27] < 19 ||
      String.fromCharCode(...bytes.subarray(offset, offset + 8)) !== 'OpusHead') {
    throw new LocalAudioUnavailable('Audio local incompatible: se requiere Ogg/Opus.');
  }
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
}

function exactLocalSource(row: HTMLElement, id: string, player: HTMLElement | null) {
  if (!row.isConnected || row.getAttribute('data-id') !== id ||
      !row.closest('#main') || row.parentElement?.closest(MEDIA_ROW) ||
      !player || !row.contains(player) || player.closest(MEDIA_ROW) !== row) {
    throw new LocalAudioUnavailable('No hay un reproductor local asociado a esta nota.');
  }
  const audios = Array.from(row.querySelectorAll<HTMLAudioElement>('audio'))
    .filter(audio => audio.closest(MEDIA_ROW) === row);
  if (audios.length !== 1 || !player.contains(audios[0]) || audios[0].srcObject) {
    throw new LocalAudioUnavailable('No hay un audio local único asociado a esta nota.');
  }
  const audio = audios[0];
  const declared = [audio.getAttribute('src'), ...Array.from(audio.querySelectorAll('source'),
    source => source.getAttribute('src'))].filter((value): value is string => !!value);
  if (declared.length !== 1 || (audio.currentSrc && audio.currentSrc !== declared[0])) {
    throw new LocalAudioUnavailable('El reproductor no tiene una fuente local inequívoca.');
  }
  let url: URL;
  try { url = new URL(declared[0]); }
  catch { throw new LocalAudioUnavailable('El reproductor no tiene una fuente local inequívoca.'); }
  if (url.protocol !== 'blob:' || url.origin !== row.ownerDocument.location.origin) {
    throw new LocalAudioUnavailable('La fuente no es un audio local disponible.');
  }
  return { audio, url: url.href };
}

/** Only an existing origin-local blob in the selected player can be read. */
export async function recoverPlayerAudio(row: HTMLElement, id: string, player: HTMLElement | null): Promise<ArrayBuffer> {
  const selected = exactLocalSource(row, id, player);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    // A blob URL has no HTTP fetch; prohibit redirects and credentials.
    const response = await fetch(selected.url, {
      signal: controller.signal, credentials: 'omit', redirect: 'error',
    });
    if (!response.ok || !response.body) throw new LocalAudioUnavailable('El audio local ya no está disponible.');
    const reader = response.body.getReader();
    const chunks: Uint8Array[] = [];
    let size = 0;
    try {
      for (;;) {
        const {done, value} = await reader.read();
        if (done) break;
        size += value.byteLength;
        if (size > MAX_BYTES) throw new LocalAudioUnavailable('El audio supera el límite local de 32 MB.');
        chunks.push(value);
      }
    } finally { await reader.cancel().catch(() => {}); reader.releaseLock(); }
    const current = exactLocalSource(row, id, player);
    if (current.audio !== selected.audio || current.url !== selected.url) {
      throw new LocalAudioUnavailable('El reproductor cambió durante la comprobación.');
    }
    const bytes = new Uint8Array(size);
    let offset = 0;
    for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
    return validateOggOpus(bytes);
  } catch (error) {
    if (error instanceof LocalAudioUnavailable) throw error;
    throw new LocalAudioUnavailable('El audio local ya no está disponible.');
  } finally { clearTimeout(timer); }
}

/** Explicit, standalone local file. It is NOT associated with any WhatsApp ID. */
export async function readManualLocalFile(file: File): Promise<ArrayBuffer> {
  if (file.size > MAX_BYTES) throw new LocalAudioUnavailable('El archivo supera el límite local de 32 MB.');
  return validateOggOpus(new Uint8Array(await file.arrayBuffer()));
}
