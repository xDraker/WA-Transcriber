import assert from 'node:assert/strict';
import {mkdtemp,rm,readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {chromium} from 'playwright';
const extension=resolve('.output/chrome-mv3');
const profile=await mkdtemp(join(tmpdir(),'wa-whisper-test-'));
const root=process.env.WA_TEST_MODEL_DIR||'.cache/whisper-test/base';
const m=JSON.parse(await readFile('src/lib/whisper-models.json','utf8' )).base;
const expected=new Map(m.files.map(f=>['https://huggingface.co/'+m.repository+'/resolve/'+m.revision+'/'+f.path,f]));
let allowDownload=true;
const downloaded=[],unexpected=[];
let context;
try{
  // CPU/WASM is a required fallback; GPU is not presumed available in CI.
  context=await chromium.launchPersistentContext(profile,{
    channel:'chromium',headless:true,args:['--disable-gpu',`--disable-extensions-except=${extension}`,`--load-extension=${extension}`],
  });
  await context.route(/^https?:\/\//,async route=>{
    const url=route.request().url(),asset=expected.get(url);
    if(allowDownload&&asset&&route.request().method()==='GET'){
      downloaded.push(url);
      await route.fulfill({status:200,headers:{'access-control-allow-origin':'*','content-type':asset.path.endsWith('.onnx')?'application/octet-stream':'application/json'},body:await readFile(join(root,asset.path))});return;
    }
    unexpected.push(url);await route.abort();
  });
  const sw=context.serviceWorkers().find(w=>w.url().startsWith('chrome-extension://'))??
    await context.waitForEvent('serviceworker',{predicate:w=>w.url().startsWith('chrome-extension://'),timeout:20000});
  const page=await context.newPage();
  await page.goto('chrome-extension://'+new URL(sw.url()).host+'/transcribe.html');
  await page.locator('#model').selectOption('base');
  await page.waitForFunction(()=>!document.querySelector('#download').disabled);
  assert.deepEqual(downloaded,[]);
  await page.locator('#download').click();
  await page.waitForFunction(()=>document.querySelector('#model-info').textContent.includes('verificado'),{},{timeout:180000});
  assert.equal(downloaded.length,expected.size);
  allowDownload=false;
  await context.setOffline(true);
  const clip=Buffer.from((await readFile('tests/fixtures/speech-synthetic-es.ogg.base64','utf8')).trim(),'base64');
  const run=async(language)=>{
    await page.locator('#language').selectOption(language);
    await page.locator('#audio').setInputFiles({name:'synthetic-es.ogg',mimeType:'audio/ogg',buffer:clip});
    await page.locator('#run').click();
    await page.waitForFunction(()=>/completada|No se pudo/.test(document.querySelector('#status').textContent),{},{timeout:240000});
    const status=await page.locator('#status').innerText(),transcript=await page.locator('#result').inputValue();
    console.log('Resultado de voz sintética:',language,status,transcript);
    assert.match(status,/completada \(wasm\)/);
    assert.match(transcript,/buenos d[ií]as/i);assert.match(transcript,/bus.*llega.*seis.*mañana/i);
    assert.match(status,language==='auto'?/Idioma detectado: es/:/Idioma elegido: es/);
  };
  await run('auto');
  await page.reload();
  await page.locator('#model').selectOption('base');
  await page.waitForFunction(()=>document.querySelector('#model-info').textContent.includes('verificado'),{},{timeout:60000});
  await page.locator('#audio').setInputFiles({name:'synthetic-es.ogg',mimeType:'audio/ogg',buffer:clip});
  await page.locator('#run').click();
  await page.waitForFunction(()=>/Cargando motor|Detectando idioma|Transcribiendo/.test(document.querySelector('#status').textContent));
  await page.locator('#cancel').click();
  assert.match(await page.locator('#status').innerText(),/cancelada/);
  assert.equal(await page.locator('#result-panel').isVisible(),false);
  await run('es');
  // Corrupted cache cannot trigger implicit network or inference.
  await page.evaluate(async url=>(await caches.open('wa-whisper-models-v1')).put(url,new Response(new Uint8Array([1,2,3]))),[...expected.keys()][0]);
  await page.reload();await page.locator('#model').selectOption('base');
  await page.waitForFunction(()=>!document.querySelector('#download').disabled);
  assert.equal(await page.locator('#run').isDisabled(),true);
  assert.deepEqual(unexpected,[]);
  console.log('Modelo Base real, WASM, idioma automático y manual, cancelación, recarga offline y caché corrupta aprobados. Cero tráfico de inferencia.');
}finally{await context?.close();await rm(profile,{recursive:true,force:true});}
