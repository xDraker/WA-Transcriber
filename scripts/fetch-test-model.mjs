import assert from 'node:assert/strict';
import { readFile, mkdir, writeFile, rename } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { join, dirname } from 'node:path';
const selected=process.env.WA_TEST_MODEL||'base';
assert.ok(['small','base','tiny'].includes(selected));
const root=process.env.WA_TEST_MODEL_DIR||'.cache/whisper-test/'+selected;
const model=JSON.parse(await readFile('src/lib/whisper-models.json','utf8'))[selected];
const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
for(const asset of model.files){
  const path=join(root,asset.path);
  try{const bytes=await readFile(path);if(bytes.byteLength===asset.size&&digest(bytes)===asset.sha256)continue;}catch{}
  const url='https://huggingface.co/'+model.repository+'/resolve/'+model.revision+'/'+asset.path;
  const res=await fetch(url,{method:'GET',credentials:'omit',signal:AbortSignal.timeout(180000)});
  assert.equal(res.status,200);
  assert.ok(['https://huggingface.co','https://cas-bridge.xethub.hf.co','https://us.aws.cdn.hf.co'].includes(new URL(res.url).origin));
  const bytes=new Uint8Array(asset.size);let offset=0;
  for await(const chunk of res.body){assert.ok(offset+chunk.byteLength<=bytes.byteLength);bytes.set(chunk,offset);offset+=chunk.byteLength;}
  assert.equal(offset,asset.size);assert.equal(digest(bytes),asset.sha256);
  await mkdir(dirname(path),{recursive:true});await writeFile(path+'.tmp',bytes);await rename(path+'.tmp',path);
  console.log('Modelo de prueba verificado:',asset.path);
}
