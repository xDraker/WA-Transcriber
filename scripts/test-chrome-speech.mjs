// Offline, deterministic UI/track/consent test. Fake recognition results are
// not proof of Google's remote service. No audio is sent in this test.
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { mkdtemp, rm, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
const extension = resolve('.output/chrome-mv3');
const profile = await mkdtemp(join(tmpdir(),'wa-speech-test-'));
const clip = Buffer.from((await readFile('tests/fixtures/voice-synthetic.ogg.base64','utf8')).trim(),'base64');
let context;
try {
  context = await chromium.launchPersistentContext(profile, {
    channel:'chromium',headless:true,
    args:[`--disable-extensions-except=${extension}`,`--load-extension=${extension}`],
  });
  const external = [];
  await context.route(/^https?:\/\//, async route => {external.push(route.request().url());await route.abort();});
  await context.addInitScript(()=>{
    const probe = {calls:[], micCalls:0, aborted:0, speakerConnections:0, failNext:false};
    window.__speechMock = probe;
    if (navigator.mediaDevices) navigator.mediaDevices.getUserMedia = async () => {probe.micCalls++;throw new Error('mic blocked test');};
    const connect = AudioNode.prototype.connect;
    AudioNode.prototype.connect = function(destination,...args){
      if (destination instanceof AudioDestinationNode) probe.speakerConnections++;
      return connect.call(this,destination,...args);
    };
    class MockRecognition {
      processLocally = true;
      start(track) {
        probe.calls.push({args:arguments.length,kind:track?.kind,live:track?.readyState==='live',lang:this.lang,local:this.processLocally});
        if (probe.failNext) {
          probe.failNext=false;
          setTimeout(()=>this.onerror?.({error:'network'}),0);
        } else setTimeout(()=>this.onstart?.(),0);
      }
      stop() {
        this.onresult?.({results:[{0:{transcript:'resultado simulado'},length:1,isFinal:true}]});
        this.onend?.();
      }
      abort() { probe.aborted++; }
    }
    Object.defineProperty(window,'SpeechRecognition',{value:MockRecognition,configurable:true});
    Object.defineProperty(window,'webkitSpeechRecognition',{value:MockRecognition,configurable:true});
  });
  const worker = context.serviceWorkers().find(w=>w.url().startsWith('chrome-extension://'))
    ?? await context.waitForEvent('serviceworker',{predicate:w=>w.url().startsWith('chrome-extension://'),timeout:20_000});
  const id = new URL(worker.url()).host;
  const page = await context.newPage();
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto(`chrome-extension://${id}/popup.html`);
  assert.match(await page.getByRole('link',{name:'Abrir reconocimiento en línea'}).getAttribute('href'),/speech\.html$/);
  await page.goto(`chrome-extension://${id}/speech-frame.html`);
  await page.locator('#speech-status').filter({hasText:'Modo no disponible'}).waitFor();
  assert.equal(await page.locator('#start').isDisabled(),true);
  await page.goto(`chrome-extension://${id}/speech.html`);
  const frame=page.frameLocator('iframe');
  const status=frame.locator('#speech-status');
  await status.filter({hasText:'Listo para elegir archivo'}).waitFor();
  assert.equal(await frame.locator('body').evaluate(()=>document.featurePolicy.allowsFeature('microphone')),false);
  assert.equal(await frame.locator('body').evaluate(async()=>(await navigator.permissions.query({name:'microphone'})).state),'denied');
  const load=async()=>await frame.locator('#speech-file').setInputFiles({name:'synthetic.ogg',mimeType:'audio/ogg',buffer:clip});
  const calls=async()=>await frame.locator('body').evaluate(()=>window.__speechMock.calls);
  await load();
  assert.equal(await frame.locator('#start').isDisabled(),true,'Sin consentimiento no se inicia');
  assert.deepEqual(await calls(),[]);
  await frame.locator('#consent').check();
  assert.deepEqual(await calls(),[],'Marcar la casilla tampoco inicia el servicio');
  await frame.locator('#start').click();
  await status.filter({hasText:'Reconocimiento finalizado.'}).waitFor({timeout:20_000});
  assert.equal(await frame.locator('#transcript').inputValue(),'resultado simulado');
  assert.equal(await frame.locator('#speech-file').inputValue(),'');
  assert.equal(await frame.locator('#consent').isChecked(),false);
  assert.deepEqual(await calls(),[{args:1,kind:'audio',live:true,lang:'es-CL',local:false}]);
  await frame.locator('#clear').click();
  assert.equal(await frame.locator('#transcript').inputValue(),'');
  await frame.locator('#speech-file').setInputFiles({name:'bad.ogg',mimeType:'audio/ogg',buffer:Buffer.from([1,2,3])});
  await frame.locator('#consent').check();
  await frame.locator('#start').click();
  await status.filter({hasText:'Archivo incompatible'}).waitFor();
  assert.equal((await calls()).length,1,'Archivo inválido no inicia servicio');
  await load();await frame.locator('#consent').check();
  await frame.locator('body').evaluate(()=>window.__speechMock.failNext=true);
  await frame.locator('#start').click();
  await status.filter({hasText:'Chrome no pudo conectar'}).waitFor();
  assert.equal(await frame.locator('#transcript').inputValue(),'');
  await load();await frame.locator('#consent').check();
  await frame.locator('#start').click();
  await frame.locator('#cancel').click();
  await status.filter({hasText:'Cancelado'}).waitFor();
  assert.equal(await frame.locator('#consent').isChecked(),false);
  assert.equal(await frame.locator('#transcript').inputValue(),'');
  assert.equal(await frame.locator('body').evaluate(()=>window.__speechMock.micCalls),0);
  assert.equal(await frame.locator('body').evaluate(()=>window.__speechMock.speakerConnections),0);
  assert.deepEqual(errors,[]);
  assert.deepEqual(external,[],'La simulación nunca realiza ninguna solicitud externa.');
  console.log('Prueba offline simulada: consentimiento, pista exclusiva, error, cancelación, sin micrófono, sin altavoces ni red.');
} finally { await context?.close();await rm(profile,{recursive:true,force:true}); }
