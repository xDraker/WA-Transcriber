import { describe,it,expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { validateDuration, maxSeconds } from '../src/lib/pcm';
describe('bounded local Ogg input',()=>{
  const bytes=()=>new Uint8Array(Buffer.from(readFileSync('tests/fixtures/speech-synthetic-es.ogg.base64','utf8'),'base64')).buffer;
  it('accepts synthetic speech Ogg pages',()=>expect(()=>validateDuration(bytes())).not.toThrow());
  it('rejects truncated page',()=>expect(()=>validateDuration(bytes().slice(0,-1))).toThrow(/incompleto/));
  it('rejects oversized decoded duration before decode',()=>{
    const buffer=bytes();new DataView(buffer).setBigUint64(6,BigInt((maxSeconds+1)*48000),true);
    expect(()=>validateDuration(buffer)).toThrow(/20 minutos/);
  });
});
