import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { inspectOggDuration, isSupportedDesktopChrome, explainSpeechError, MAX_SECONDS, MAX_FILE_BYTES } from '../src/lib/speech-safety';
const fixture = () => {
  const bytes = Buffer.from(readFileSync('tests/fixtures/speech-chrome-synthetic.ogg.base64','utf8'),'base64');
  return new Uint8Array(bytes).buffer;
};
describe('experimental Chrome speech guards',()=>{
  it.each(['Mozilla Chrome/135.0.0.0','Mozilla HeadlessChrome/143.0.0.0'])('allows recent desktop %s',ua=>expect(isSupportedDesktopChrome(ua)).toBe(true));
  it.each(['Mozilla Chrome/134.0.0.0','Mozilla Chrome/140.0.0.0 Android Mobile','Mozilla Chrome/140.0.0.0 Edg/140.0.0.0','Mozilla CriOS/140.0.0.0','Firefox/150.0'])('rejects unsupported UA %s',ua=>expect(isSupportedDesktopChrome(ua)).toBe(false));
  it('validates the duration of a generated Ogg/Opus fixture',()=>{ const duration=inspectOggDuration(fixture()); expect(duration).toBeGreaterThan(1); expect(duration).toBeLessThan(MAX_SECONDS); });
  it('rejects corrupt, incomplete and oversized files',()=>{
    expect(()=>inspectOggDuration(new Uint8Array([79,103,103,83]).buffer)).toThrow();
    expect(()=>inspectOggDuration(fixture().slice(0,-1))).toThrow();
    expect(()=>inspectOggDuration(new ArrayBuffer(MAX_FILE_BYTES+1))).toThrow('size');
  });
  it('rejects Ogg pages with granules beyond the duration limit',()=>{
    const buffer=fixture(); const view=new DataView(buffer);
    let offset=0,last=0;
    while(offset<buffer.byteLength){ last=offset; const n=view.getUint8(offset+26); let payload=0; for(let i=0;i<n;i++)payload+=view.getUint8(offset+27+i); offset+=27+n+payload; }
    view.setBigUint64(last+6,BigInt((MAX_SECONDS+5)*48000),true);
    expect(()=>inspectOggDuration(buffer)).toThrow('duration');
  });
  it('does not leak arbitrary service error strings',()=>expect(explainSpeechError('private-content')).not.toContain('private-content'));
});
