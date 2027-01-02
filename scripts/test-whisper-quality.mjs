import assert from 'node:assert/strict';
import {mkdtemp,rm,readFile,open} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {chromium} from 'playwright';

const extension=resolve('.output/chrome-mv3');
const profile=await mkdtemp(join(tmpdir(),'wa-whisper-quality-'));
const models=JSON.parse(await readFile('src/lib/whisper-models.json','utf8'));
const expected=new Map(['base','small'].flatMap(id=>models[id].files.map(f=>[
  'https://huggingface.co/'+models[id].repository+'/resolve/'+models[id].revision+'/'+f.path,{...f,id}
])));
const fixtures=[
  ['speech-synthetic-es','Buenos días el bus llega a las seis de la mañana'],
  ['speech-transport-es','En Santiago el tren de la línea seis llega a Inés de Suárez luego vamos a cambiar de bus en Departamental Oriente'],
  ['speech-noisy-es','Mañana salgo a las cinco y media voy desde La Cisterna hasta Estación Central si no alcanzo la micro espero el siguiente servicio'],
];
const normalize = text=>text.toLowerCase().normalize('NFD').replace(/\p{Diacritic}/gu,'').replace(/\b6\b/g,'seis').replace(/\b5\b/g,'cinco').replace(/[^a-z0-9\s]/g,' ').trim().split(/\s+/).filter(Boolean);
function wordEdits(reference, actual) {
  const a=normalize(reference),b=normalize(actual);
  let previous=Array.from({length:b.length+1},(_,i)=>i);
  for(let i=1;i<=a.length;i++){
    const row=[i];
    for(let j=1;j<=b.length;j++)row[j]=Math.min(previous[j]+1,row[j-1]+1,previous[j-1]+(a[i-1]!==b[j-1]));
    previous=row;
  }
  return previous[b.length];
}
let context, allowDownload=true;
const requests=[],unexpected=[];
try {
  context=await chromium.launchPersistentContext(profile,{
    channel:'chromium',headless:true,args:['--disable-gpu',`--disable-extensions-except=${extension}`,`--load-extension=${extension}`],
  });
  // Test-only range streaming keeps each simulated CDP response under 4MiB
  // (the Small decoder exceeds 150MB). The application receives one normal
  // Response with its exact pinned URL, full size and original bytes. It
  // still executes SHA verification and cache writes through its real UI.
  await context.addInitScript(entries=>{
    const assets=new Map(entries);
    const original=globalThis.fetch.bind(globalThis);
    globalThis.fetch=async(input,init)=>{
      const url=String(input),asset=assets.get(url);
      if(!asset || init?.method!=='GET' || init.body!=null) return original(input,init);
      let offset=0;
      const body=new ReadableStream({
        async pull(controller){
          if(offset===asset.size){controller.close();return;}
          const end=Math.min(offset+4*1024*1024,asset.size)-1;
          try{
            const response=await original(url,{...init,headers:{Range:'bytes='+offset+'-'+end}});
            if(response.status!==206)throw new Error('Fixture range failed');
            const bytes=new Uint8Array(await response.arrayBuffer());
            if(bytes.length!==end-offset+1)throw new Error('Fixture range size failed');
            offset=end+1;controller.enqueue(bytes);
          }catch(error){controller.error(error);}
        }
      });
      const response=new Response(body,{status:200,headers:{'content-length':String(asset.size),'content-type':asset.path.endsWith('.onnx')?'application/octet-stream':'application/json'}});
      Object.defineProperty(response,'url',{value:url});
      return response;
    };
  },[...expected]);
  await context.route(/^https?:\/\//,async route=>{
    const url=route.request().url(),asset=expected.get(url);
    const range=/^bytes=(\d+)-(\d+)$/.exec(route.request().headers().range||'');
    if(allowDownload&&asset&&range&&route.request().method()==='GET'){
      const start=Number(range[1]),end=Number(range[2]);
      assert.ok(start>=0&&end>=start&&end<asset.size&&end-start<4*1024*1024);
      requests.push({url,start,end});
      const file=await open(join('.cache/whisper-test',asset.id,asset.path),'r');
      try{
        const bytes=Buffer.alloc(end-start+1);
        const {bytesRead}=await file.read(bytes,0,bytes.length,start);assert.equal(bytesRead,bytes.length);
        await route.fulfill({status:206,headers:{'access-control-allow-origin':'*','content-range':`bytes ${start}-${end}/${asset.size}`},body:bytes});
      }finally{await file.close();}
      return;
    }
    unexpected.push(url);await route.abort();
  });
  const sw=context.serviceWorkers().find(w=>w.url().startsWith('chrome-extension://'))??await context.waitForEvent('serviceworker',{predicate:w=>w.url().startsWith('chrome-extension://'),timeout:20000});
  const page=await context.newPage();
  const url='chrome-extension://'+new URL(sw.url()).host+'/transcribe.html';
  await page.goto(url);
  assert.equal(await page.locator('#model').inputValue(),'small');
  assert.equal(await page.locator('#language').inputValue(),'es');
  const results={};
  for(const id of ['base','small']){
    await context.setOffline(false);allowDownload=true;
    await page.locator('#model').selectOption(id);
    await page.waitForFunction(()=>!document.querySelector('#download').disabled);
    const startRequests=requests.length;
    await page.locator('#download').click();
    await page.waitForFunction(()=>document.querySelector('#model-info').textContent.includes('verificado'),{},{timeout:300000});
    const fetched=requests.slice(startRequests);
    for(const [assetUrl,asset] of expected){
      if(asset.id!==id)continue;
      const parts=fetched.filter(r=>r.url===assetUrl);
      assert.equal(parts.reduce((sum,p)=>sum+p.end-p.start+1,0),asset.size);
      let offset=0;for(const part of parts){assert.equal(part.start,offset);offset=part.end+1;}
      assert.equal(offset,asset.size);
    }
    allowDownload=false;await context.setOffline(true);
    const run=async (fixture,reference,language)=>{
      const clip=Buffer.from((await readFile('tests/fixtures/'+fixture+'.ogg.base64','utf8')).trim(),'base64');
      await page.locator('#language').selectOption(language);
      await page.locator('#audio').setInputFiles({name:'synthetic-es.ogg',mimeType:'audio/ogg',buffer:clip});
      const start=Date.now();await page.locator('#run').click();
      await page.waitForFunction(()=>/completada|No se pudo/.test(document.querySelector('#status').textContent),{},{timeout:360000});
      const status=await page.locator('#status').innerText(),output=await page.locator('#result').inputValue();
      assert.match(status,/completada \(wasm\)/);
      assert.match(status,language==='auto'?/Idioma detectado: es/:/Idioma elegido: es/);
      const edits=wordEdits(reference,output);
      console.log(JSON.stringify({model:id,fixture,language,wordEdits:edits,words:normalize(reference).length,seconds:(Date.now()-start)/1000,output}));
      return edits;
    };
    results[id]=[];
    for(const [fixture,reference] of fixtures)results[id].push(await run(fixture,reference,'es'));
    // Warm reload and cancellation with the larger model.
    if(id==='small'){
      await page.reload();await page.waitForFunction(()=>document.querySelector('#model-info').textContent.includes('verificado'),{},{timeout:90000});
      await page.locator('#audio').setInputFiles({name:'synthetic-es.ogg',mimeType:'audio/ogg',buffer:Buffer.from((await readFile('tests/fixtures/speech-synthetic-es.ogg.base64','utf8')).trim(),'base64')});
      await page.locator('#run').click();
      await page.waitForFunction(()=>/Cargando motor|Detectando idioma|Transcribiendo/.test(document.querySelector('#status').textContent));
      await page.locator('#cancel').click();
      assert.match(await page.locator('#status').innerText(),/cancelada/);
      assert.equal(await page.locator('#result-panel').isVisible(),false);
      // Auto must preserve the same Small quality with detected Spanish,
      // not beat a different model on this single short clip.
      assert.equal(await run(...fixtures[0],'auto'),results.small[0]);
    }
  }
  const baseTotal=results.base.reduce((a,b)=>a+b,0),smallTotal=results.small.reduce((a,b)=>a+b,0);
  assert.ok(smallTotal<=baseTotal*0.75,'Small must reduce the aggregate Spanish synthetic word error count by at least 25%');
  assert.ok(results.small[1]<results.base[1]&&results.small[2]<results.base[2],'Small must improve the two demanding synthetic Spanish clips');
  assert.deepEqual(unexpected,[],'No external HTTP inference or unlisted model requests');
  console.log('Base y Small, comparación real WASM, preferencias, cancelación, recarga sin conexión y cero solicitudes externas no previstas:',results);
}finally{await context?.close();await rm(profile,{recursive:true,force:true});}
