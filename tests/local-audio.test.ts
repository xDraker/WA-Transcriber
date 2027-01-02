import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { readManualLocalFile } from '../src/lib/local-audio';

describe('manual local file', () => {
  it('accepts a synthetic Ogg/Opus file', async () => {
    const bytes = Buffer.from(readFileSync('tests/fixtures/voice-synthetic.ogg.base64', 'utf8'), 'base64');
    const file = new File([new Uint8Array(bytes)], 'synthetic.ogg', { type: 'audio/ogg' });
    expect(new Uint8Array(await readManualLocalFile(file))).toEqual(new Uint8Array(bytes));
  });
  it('rejects a misleading file extension', async () => {
    const file = new File([new Uint8Array([1,2,3])], 'invalid.ogg', { type: 'audio/ogg' });
    await expect(readManualLocalFile(file)).rejects.toThrow(/incompatible/);
  });
  it('rejects oversized files before reading', async () => {
    const file = { size: 32 * 1024 * 1024 + 1, arrayBuffer: () => { throw new Error('must not read'); } } as unknown as File;
    await expect(readManualLocalFile(file)).rejects.toThrow(/32 MB/);
  });
});
