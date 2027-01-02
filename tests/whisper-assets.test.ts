import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { cacheOnlyFetch, downloadModel, modelReady, models, modelUrl } from '../src/lib/whisper-assets';

describe('pinned model asset boundary', () => {
  const asset=models.tiny.files[0];
  const url=modelUrl('tiny',asset);
  const bytes=new Uint8Array(readFileSync('tests/fixtures/whisper-tiny-config.json'));
  const cached=new Map<string,Response>();
  const network=vi.fn();
  const cache={
    match:vi.fn(async (key:string)=>cached.get(key)?.clone()),
    delete:vi.fn(async (key:string)=>cached.delete(key)),
    put:vi.fn(async (key:string,response:Response)=>{cached.set(key,response.clone());}),
  };
  beforeEach(()=>{cached.clear();vi.clearAllMocks();vi.stubGlobal('caches',{open:async()=>cache});vi.stubGlobal('fetch',network);});
  afterEach(()=>vi.unstubAllGlobals());
  it('pins seven data-only resources per multilingual model',()=>{
    for(const model of ['small','base','tiny'] as const){
      expect(models[model].files).toHaveLength(7);
      expect(models[model].revision).toMatch(/^[a-f0-9]{40}$/);
      for(const file of models[model].files){expect(file.sha256).toMatch(/^[a-f0-9]{64}$/);expect(file.size).toBeGreaterThan(0);expect(file.path).toMatch(/\.(json|onnx)$/);}
    }
  });
  it('only serves verified exact cached bytes and range metadata without network',async()=>{
    cached.set(url,new Response(bytes));
    const response=await cacheOnlyFetch('tiny')(url);
    expect(new Uint8Array(await response.arrayBuffer())).toEqual(bytes);
    const meta=await cacheOnlyFetch('tiny')(url,{headers:{Range:'bytes=0-0'}});
    expect(meta.status).toBe(206);
    expect(meta.headers.get('Content-Range')).toBe('bytes 0-0/'+asset.size);
    expect(network).not.toHaveBeenCalled();
  });
  it('rejects arbitrary paths, query, POST, body and wrong range without network',async()=>{
    const get=cacheOnlyFetch('tiny');cached.set(url,new Response(bytes));
    for(const bad of ['https://huggingface.co.evil.invalid/model',url+'?x=1',url+'#hash',url.replace(models.tiny.revision,'main')])await expect(get(bad)).rejects.toThrow();
    await expect(get(url,{method:'POST',body:'private'})).rejects.toThrow();
    await expect(get(url,{headers:{Range:'bytes=1-2'}})).rejects.toThrow();
    expect(network).not.toHaveBeenCalled();
  });
  it('rejects corrupted or absent stored asset without implicit download',async()=>{
    cached.set(url,new Response(new Uint8Array([1,2,3])));
    await expect(cacheOnlyFetch('tiny')(url)).rejects.toThrow(/ausente o dañado/);
    expect(cache.delete).toHaveBeenCalledWith(url);
    expect(await modelReady('tiny')).toBe(false);
    expect(network).not.toHaveBeenCalled();
  });
  it('aborts an explicit model download before making requests',async()=>{
    const controller=new AbortController();controller.abort();
    await expect(downloadModel('tiny',controller.signal,()=>{})).rejects.toThrow();
    expect(network).not.toHaveBeenCalled();
  });
  it('downloads only the pinned GET and verifies full SHA before storing',async()=>{
    const controller=new AbortController();
    const response=new Response(bytes);
    Object.defineProperty(response,'url',{value:url});
    network.mockResolvedValueOnce(response);
    // Stop after the first verified model resource, so test never touches a second.
    await expect(downloadModel('tiny',controller.signal,(done)=>{if(done>=asset.size)controller.abort();})).rejects.toThrow();
    expect(network).toHaveBeenCalledTimes(1);
    expect(network).toHaveBeenCalledWith(url,expect.objectContaining({method:'GET',credentials:'omit',referrerPolicy:'no-referrer'}));
    expect(cache.put).not.toHaveBeenCalled(); // cancellation before cache write
  });
});
