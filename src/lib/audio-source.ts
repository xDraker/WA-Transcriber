/** Abstraction for independent and testable WhatsApp audio retrieval strategies. */
export interface AudioSource {
  readonly name: string;
  getAudio(messageId: string): Promise<ArrayBuffer | null>;
}

export async function firstAvailableAudio(
  sources: readonly AudioSource[],
  messageId: string,
): Promise<{ source: string; audio: ArrayBuffer } | null> {
  for (const source of sources) {
    try {
      const audio = await source.getAudio(messageId);
      if (audio && audio.byteLength > 0) return { source: source.name, audio };
    } catch {
      // Each source may fail independently when WhatsApp Web changes.
    }
  }
  return null;
}
