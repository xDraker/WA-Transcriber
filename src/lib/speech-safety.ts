export const MAX_FILE_BYTES = 12 * 1024 * 1024;
export const MAX_SECONDS = 120;

export function isSupportedDesktopChrome(userAgent: string): boolean {
  if (/Mobile|Android|CriOS|Edg\/|OPR\//i.test(userAgent)) return false;
  const version = /(?:Chrome|HeadlessChrome)\/(\d+)\./.exec(userAgent);
  return !!version && Number(version[1]) >= 135;
}

/** A preliminary duration check based on the final Ogg granule; decoding
 * subsequently confirms duration. Scope: ordinary single-stream Ogg/Opus. */
export function inspectOggDuration(buffer: ArrayBuffer): number {
  if (!buffer.byteLength || buffer.byteLength > MAX_FILE_BYTES) throw new Error('size');
  const bytes = new Uint8Array(buffer);
  const view = new DataView(buffer);
  let offset = 0;
  let serial: number | undefined;
  let granule = 0n;
  let ended = false;
  let preskip = 0;
  while (offset < bytes.length) {
    if (ended || offset + 27 > bytes.length ||
        bytes[offset] !== 79 || bytes[offset + 1] !== 103 || bytes[offset + 2] !== 103 || bytes[offset + 3] !== 83 ||
        bytes[offset + 4] !== 0) throw new Error('format');
    const flags = bytes[offset + 5];
    const pageSerial = view.getUint32(offset + 14, true);
    if (serial === undefined) {
      if (!(flags & 2)) throw new Error('format');
      serial = pageSerial;
    } else if (serial !== pageSerial || (flags & 2)) throw new Error('format');
    const count = bytes[offset + 26];
    const header = offset + 27 + count;
    if (header > bytes.length) throw new Error('format');
    let payload = 0;
    for (let i = offset + 27; i < header; i++) payload += bytes[i];
    if (header + payload > bytes.length) throw new Error('format');
    if (offset === 0) {
      if (payload < 19 || bytes[offset + 27] < 19 || String.fromCharCode(...bytes.slice(header, header + 8)) !== 'OpusHead') throw new Error('format');
      preskip = view.getUint16(header + 10, true);
    }
    const position = view.getBigUint64(offset + 6, true);
    if (position !== 0xffff_ffff_ffff_ffffn) {
      if (position < granule || position > BigInt(MAX_SECONDS * 48_000 + preskip)) throw new Error('duration');
      granule = position;
    }
    ended = Boolean(flags & 4);
    offset = header + payload;
  }
  const duration = (Number(granule) - preskip) / 48_000;
  if (!ended || duration <= 0 || duration > MAX_SECONDS) throw new Error('duration');
  return duration;
}

export function explainSpeechError(code: string): string {
  switch (code) {
    case 'network': return 'Chrome no pudo conectar con el servicio de reconocimiento.';
    case 'not-allowed':
    case 'service-not-allowed': return 'El navegador o su política de seguridad no autorizó el servicio.';
    case 'no-speech': return 'El servicio no reconoció voz en el archivo.';
    case 'audio-capture': return 'El navegador rechazó la pista de audio.';
    case 'language-not-supported': return 'El servicio no admite el idioma solicitado.';
    default: return 'No se pudo completar el reconocimiento en línea.';
  }
}
