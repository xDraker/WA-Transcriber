import { readManualLocalFile } from './local-audio';
export const sampleRate = 16000;
export const maxSeconds = 20 * 60;

/** Bound duration before decoding a compressed input. Reject chained streams. */
export function validateDuration(bytes: ArrayBuffer) {
  const data = new DataView(bytes);
  let at = 0, serial: number | undefined, maxGranule = 0n;
  while (at < data.byteLength) {
    if (data.byteLength - at < 27 || data.getUint32(at, false) !== 0x4f676753 ||
        data.getUint8(at + 4) !== 0) throw new Error('Archivo Ogg incompleto o no compatible.');
    const stream = data.getUint32(at + 14, true);
    if (serial === undefined) serial = stream;
    else if (serial !== stream) throw new Error('No se admiten archivos Ogg con varias pistas.');
    const granule = data.getBigUint64(at + 6, true);
    if (granule !== 0xffffffffffffffffn && granule > maxGranule) maxGranule = granule;
    if (maxGranule > BigInt(maxSeconds * 48000 + 5760)) throw new Error('El audio supera 20 minutos.');
    const segments = data.getUint8(at + 26);
    if (at + 27 + segments > data.byteLength) throw new Error('Archivo Ogg incompleto.');
    let body = 0;
    for (let i = 0; i < segments; i++) body += data.getUint8(at + 27 + i);
    at += 27 + segments + body;
    if (at > data.byteLength) throw new Error('Archivo Ogg incompleto.');
  }
  if (!maxGranule || at !== data.byteLength) throw new Error('El audio no presenta una duración válida.');
}

/** OfflineAudioContext decodes/resamples without connecting audio to speakers. */
export async function decodeLocalPcm(file: File): Promise<Float32Array> {
  const bytes = await readManualLocalFile(file);
  validateDuration(bytes);
  const context = new OfflineAudioContext(1, 1, sampleRate);
  const buffer = await context.decodeAudioData(bytes);
  if (buffer.sampleRate !== sampleRate || !buffer.length ||
      buffer.length > sampleRate * maxSeconds || buffer.numberOfChannels > 8) throw new Error('Duración o formato no compatible.');
  const pcm = new Float32Array(buffer.length);
  for (let ch = 0; ch < buffer.numberOfChannels; ch++) {
    const samples = buffer.getChannelData(ch);
    for (let i = 0; i < pcm.length; i++) pcm[i] += samples[i] / buffer.numberOfChannels;
  }
  return pcm;
}
