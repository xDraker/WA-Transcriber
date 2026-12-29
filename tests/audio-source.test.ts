import { describe, expect, it } from 'vitest';
import { firstAvailableAudio, type AudioSource } from '../src/lib/audio-source';

describe('firstAvailableAudio', () => {
  it('returns the first valid non-empty audio source', async () => {
    const sources: AudioSource[] = [
      { name: 'empty', async getAudio() { return new ArrayBuffer(0); } },
      { name: 'cached', async getAudio() { return new Uint8Array([1, 2]).buffer; } },
    ];
    const result = await firstAvailableAudio(sources, 'message-1');
    expect(result?.source).toBe('cached');
    expect(result?.audio.byteLength).toBe(2);
  });
  it('falls back after a source fails', async () => {
    const sources: AudioSource[] = [
      { name: 'broken', async getAudio() { throw new Error('unavailable'); } },
      { name: 'fallback', async getAudio() { return new Uint8Array([7]).buffer; } },
    ];
    expect((await firstAvailableAudio(sources, 'message-2'))?.source).toBe('fallback');
  });
  it('returns null when no audio is available', async () => {
    expect(await firstAvailableAudio([], 'message-3')).toBeNull();
  });
});
