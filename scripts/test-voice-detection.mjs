import assert from 'node:assert/strict';
import { mkdtemp, rm, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { chromium } from 'playwright';

const extension = resolve('.output/chrome-mv3');
const profile = await mkdtemp(join(tmpdir(), 'wa-transcriber-detection-'));
const fixture = await readFile('tests/fixtures/whatsapp-voice-notes.html', 'utf8');
const control = '[data-wa-transcriber-control]';
const unexpected = [];
let context;
try {
  context = await chromium.launchPersistentContext(profile, {
    channel: 'chromium', headless: true,
    args: [`--disable-extensions-except=${extension}`, `--load-extension=${extension}`],
  });
  await context.route(/^https?:\/\//, async route => {
    if (route.request().url() === 'https://web.whatsapp.com/') {
      await route.fulfill({ contentType: 'text/html', body: fixture });
      return;
    }
    unexpected.push(route.request().url());
    await route.abort();
  });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto('https://web.whatsapp.com/');
  const controls = page.locator(control);
  async function waitCount(n) {
    await page.waitForFunction(({ selector, total }) => document.querySelectorAll(selector).length === total,
      { selector: control, total: n });
  }
  await waitCount(3);
  assert.equal(await page.locator('#other ' + control).count(), 0);
  assert.equal(await page.locator('#duplicate ' + control).count(), 0);
  assert.equal(await page.locator('[data-id="NOTVOICE01"] ' + control).count(), 0);
  assert.equal(await page.locator('[data-id="QUOTED0001"] ' + control).count(), 0);
  assert.equal(await page.locator('[data-id="INCOMING01"]').first().locator('.bubble > time + ' + control).count(), 1);
  for (const theme of ['light','dark']) {
    await page.evaluate(theme => { document.documentElement.dataset.theme = theme; }, theme);
    for (const width of [240,344,360,768]) {
      await page.setViewportSize({ width, height: 800 });
      const geometries = await page.evaluate(selector => [...document.querySelectorAll('.bubble > '+selector)].map(host => {
        const scope=host.parentElement, button=host.shadowRoot.querySelector('button'), status=host.shadowRoot.querySelector('p');
        const rect=button.getBoundingClientRect(), duration=scope.querySelector('.duration').getBoundingClientRect(), time=scope.querySelector('time').getBoundingClientRect();
        return {top:rect.top,bottom:rect.bottom,durationBottom:duration.bottom,timeTop:time.top,timeBottom:time.bottom,height:rect.height,buttonRight:rect.right,timeLeft:time.left,
          contained:rect.left>=scope.getBoundingClientRect().left && rect.right<=scope.getBoundingClientRect().right,
          color:getComputedStyle(button).color,bubbleColor:getComputedStyle(scope).color,
          background:getComputedStyle(button).backgroundColor,border:getComputedStyle(button).borderTopColor,
          fontSize:parseFloat(getComputedStyle(button).fontSize),icon:button.querySelector('svg')?.getAttribute('aria-hidden'),
          hidden:status.hidden};
      }),control);
      assert.equal(geometries.length,2);
      for(const g of geometries){
        assert.ok(g.top>=g.durationBottom && (g.top>=g.timeBottom || g.bottom<=g.timeTop || g.buttonRight<=g.timeLeft), JSON.stringify(g));
        assert.ok(g.contained&&g.height>=30&&g.height<=36);
        assert.equal(g.color,g.bubbleColor);
        assert.notEqual(g.background,'rgba(0, 0, 0, 0)');
        assert.notEqual(g.border,'rgba(0, 0, 0, 0)');
        assert.ok(g.fontSize>=13);
        assert.equal(g.icon,'true');
        assert.equal(g.hidden,true);
      }
    }
  }
  const action=controls.first().getByRole('button',{name:'Transcribir'});
  assert.equal(await action.getAttribute('aria-expanded'),'false');
  // First prove the missing DB case does not create a database/cache.
  await action.click();
  await assert.doesNotReject(async () => {
    await page.waitForFunction(selector => document.querySelector(selector).shadowRoot.querySelector('p').textContent.includes('almacenamiento'),control);
  });
  assert.deepEqual(await page.evaluate(async () => [await indexedDB.databases(), await caches.keys()]), [[], []]);
  await action.click();
  // A synthetically generated Ogg/Opus clip. Exact SHA-256 and two message key forms.
  const clip = await readFile('tests/fixtures/voice-synthetic.ogg.base64', 'utf8');
  await page.evaluate(async clip => {
    const bytes = Uint8Array.from(atob(clip.trim()), c => c.charCodeAt(0));
    const hash = btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))));
    const db = await new Promise((resolve,reject) => {
      const req=indexedDB.open('model-storage',1);
      req.onupgradeneeded=()=>req.result.createObjectStore('message');
      req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);
    });
    await new Promise((resolve,reject)=>{
      const tx=db.transaction('message','readwrite'), store=tx.objectStore('message');
      store.put({filehash:hash},'false_room@g.us_INCOMING01');
      store.put({filehash:hash},'true_room@g.us_OUTGOING01');
      store.put({filehash:hash},'false_room@g.us_FALLBACK01');
      store.put({filehash:hash},'true_other@g.us_FALLBACK01');
      tx.oncomplete=resolve;tx.onerror=reject;
    });
    db.close();
    const cache=await caches.open('lru-media-array-buffer-cache');
    await cache.put('https://_media_cache_v2_.whatsapp.com/lru-media-array-buffer-cache_'+encodeURIComponent(hash),new Response(bytes));
  },clip);
  await page.locator('.bubble .native').first().focus();
  await page.keyboard.press('Tab');
  assert.equal(await action.evaluate(button => button.matches(':focus-visible')), true);
  assert.equal(await action.evaluate(button => getComputedStyle(button).outlineStyle), 'solid');
  await page.keyboard.press('Enter');
  await page.waitForFunction(selector => document.querySelector(selector).shadowRoot.querySelector('p').textContent.includes('Audio local verificado'),control);
  assert.match(await controls.first().getByRole('status').innerText(), /Audio local verificado/);
  assert.equal(await action.getAttribute('aria-expanded'),'true');
  await action.click();
  assert.equal(await action.getAttribute('aria-expanded'),'false');
  assert.equal(await controls.first().getByRole('status',{includeHidden:true}).isVisible(),false);
  const sent=controls.nth(1).getByRole('button',{name:'Transcribir'});
  await sent.click();
  await page.waitForFunction(selector=>document.querySelectorAll(selector)[1].shadowRoot.querySelector('p').textContent.includes('Audio local verificado'),control);
  await sent.click();
  const ambiguous=controls.nth(2).getByRole('button',{name:'Transcribir'});
  await ambiguous.click();
  await page.waitForFunction(selector=>document.querySelectorAll(selector)[2].shadowRoot.querySelector('p').textContent.includes('más de un registro'),control);
  await ambiguous.click();
  // Corrupted bytes must fail the checksum rather than reach the future engine.
  await page.evaluate(async()=>{
    const cache=await caches.open('lru-media-array-buffer-cache');
    const [key]=await cache.keys(); await cache.put(key,new Response(new Uint8Array([1,2,3])));
  });
  await action.click();
  await page.waitForFunction(selector=>document.querySelector(selector).shadowRoot.querySelector('p').textContent.includes('no coincide'),control);
  await action.click();
  await page.evaluate(async()=>{ await caches.delete('lru-media-array-buffer-cache'); });
  await action.click();
  await page.waitForFunction(selector=>document.querySelector(selector).shadowRoot.querySelector('p').textContent.includes('no disponible'),control);
  assert.deepEqual(await page.evaluate(()=>caches.keys()),[]);
  await action.click();
  // Hash matches, but the file is not Ogg/Opus; reject independently of hash.
  await page.evaluate(async()=>{
    const bytes=new Uint8Array([1,2,3]);
    const hash=btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))));
    const db=await new Promise((resolve,reject)=>{const req=indexedDB.open('model-storage');req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);});
    await new Promise((resolve,reject)=>{
      const tx=db.transaction('message','readwrite');
      tx.objectStore('message').put({filehash:hash},'true_room@g.us_OUTGOING01');
      tx.oncomplete=resolve;tx.onerror=reject;
    });db.close();
    const cache=await caches.open('lru-media-array-buffer-cache');
    await cache.put('https://_media_cache_v2_.whatsapp.com/lru-media-array-buffer-cache_'+encodeURIComponent(hash),new Response(bytes));
  });
  await sent.click();
  await page.waitForFunction(selector=>document.querySelectorAll(selector)[1].shadowRoot.querySelector('p').textContent.includes('formato Ogg/Opus'),control);
  await sent.click();
  // Bounded key-only lookup refuses an incomplete primary-key scan.
  await page.evaluate(async()=>{
    const db=await new Promise((resolve,reject)=>{const req=indexedDB.open('model-storage');req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);});
    await new Promise((resolve,reject)=>{
      const tx=db.transaction('message','readwrite'), store=tx.objectStore('message');
      for(let i=0;i<5001;i++) store.put({},'00000000'+i.toString().padStart(5,'0'));
      tx.oncomplete=resolve;tx.onerror=reject;
    });db.close();
  });
  await action.click();
  await page.waitForFunction(selector=>document.querySelector(selector).shadowRoot.querySelector('p').textContent.includes('forma segura'),control);
  const diagnostic=controls.first().getByRole('button',{name:'Detalles técnicos'});
  await diagnostic.click();
  await page.waitForFunction(selector=>document.querySelector(selector).shadowRoot.querySelector('pre').textContent.includes('ID DOM:'),control);
  const trace=await controls.first().locator('pre').innerText();
  assert.match(trace,/ID DOM: corto/);
  assert.match(trace,/Clave primaria: sin coincidencia/);
  assert.match(trace,/internalId: no compatible/);
  assert.match(trace,/rowId: no compatible/);
  assert.match(trace,/Consulta limitada: (límite alcanzado|tiempo agotado)/);
  assert.match(trace,/Caché: no consultada/);
  assert.ok(!/INCOMING01|room@g\.us|filehash/.test(trace));
  for(const theme of ['light','dark']){
    await page.evaluate(theme=>document.documentElement.dataset.theme=theme,theme);
    for(const width of [240,344,360,768]){
      await page.setViewportSize({width,height:800});
      const g=await page.evaluate(selector=>{
        const host=document.querySelector('.message-in '+selector);
        const details=host.shadowRoot.querySelector('pre').getBoundingClientRect();
        const time=host.parentElement.querySelector('time').getBoundingClientRect();
        return {detailsBottom:details.bottom,timeTop:time.top};
      },control);
      assert.ok(g.detailsBottom+4<=g.timeTop,JSON.stringify(g));
    }
  }
  await action.click();
  // Long status above a native bottom-anchored timestamp.
  await sent.click();
  await page.waitForFunction(selector=>document.querySelectorAll(selector)[1].shadowRoot.querySelector('p').textContent.includes('formato Ogg/Opus'),control);
  for(const theme of ['light','dark']){
    await page.evaluate(theme=>document.documentElement.dataset.theme=theme,theme);
    for(const width of [240,344,360,768]){
      await page.setViewportSize({width,height:800});
      const g=await page.evaluate(selector=>{
        const host=document.querySelector('.message-out '+selector);
        const status=host.shadowRoot.querySelector('p').getBoundingClientRect();
        const time=host.parentElement.querySelector('time').getBoundingClientRect();
        return {statusBottom:status.bottom,timeTop:time.top,statusRight:status.right,bubbleRight:host.parentElement.getBoundingClientRect().right};
      },control);
      assert.ok(g.statusBottom+4<=g.timeTop && g.statusRight<=g.bubbleRight,JSON.stringify(g));
    }
  }
  await sent.click();
  // Real-like schema supplied by the owner's metadata-only diagnostic, with
  // a large store. The selected exact index key must be sufficient even
  // beyond the bounded scan, and a mismatch must not recover a valid clip.
  async function seedIndexedStore(mode) {
    await page.evaluate(async ({clip, mode}) => {
      const bytes=Uint8Array.from(atob(clip.trim()),c=>c.charCodeAt(0));
      const hash=btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))));
      await new Promise((resolve,reject)=>{
        const req=indexedDB.deleteDatabase('model-storage');req.onsuccess=resolve;req.onerror=reject;req.onblocked=()=>reject(new Error('fixture blocked'));
      });
      const db=await new Promise((resolve,reject)=>{
        const req=indexedDB.open('model-storage',1);
        req.onupgradeneeded=()=>{
          const store=req.result.createObjectStore('message',{keyPath:mode==='wrong-primary'?'otherId':'id'});
          store.createIndex('internalId',mode==='wrong-index'?'other':'internalId',{unique:mode!=='nonunique'});
          store.createIndex('rowId',mode==='wrong-row-index'?'other':'rowId',{unique:mode!=='nonunique-row'});
        };
        req.onsuccess=()=>resolve(req.result);req.onerror=reject;
      });
      await new Promise((resolve,reject)=>{
        const tx=db.transaction('message','readwrite'),store=tx.objectStore('message');
        for(let i=0;i<5001;i++){
          const id='00000000'+i.toString().padStart(5,'0');
          store.put({id,otherId:id,internalId:i,rowId:i,other:i});
        }
        const id=['wrong-key','wrong-row-key'].includes(mode)?'false_other@g.us_UNRELATED01':'false_room@g.us_INCOMING01';
        const useRow=['row-valid','wrong-row-key','wrong-row-index','nonunique-row'].includes(mode);
        store.put({id,otherId:id,internalId:mode==='numeric'||useRow?987654321:'INCOMING01',rowId:useRow?'INCOMING01':987654321,other:'INCOMING01',filehash:hash});
        store.put({id:'false_room@g.us_NESTPAIR01',otherId:'false_room@g.us_NESTPAIR01',internalId:99999991,rowId:99999991,other:99999991,filehash:hash});
        tx.oncomplete=resolve;tx.onerror=reject;
      });db.close();
      const cache=await caches.open('lru-media-array-buffer-cache');
      await cache.put('https://_media_cache_v2_.whatsapp.com/lru-media-array-buffer-cache_'+encodeURIComponent(hash),new Response(bytes));
    },{clip,mode});
  }
  await seedIndexedStore('valid');
  await action.click();
  await page.waitForFunction(selector=>document.querySelector(selector).shadowRoot.querySelector('p').textContent.includes('Audio local verificado'),control);
  await action.click();
  await seedIndexedStore('row-valid');
  await action.click();
  await page.waitForFunction(selector=>document.querySelector(selector).shadowRoot.querySelector('p').textContent.includes('Audio local verificado'),control);
  await action.click();
  await seedIndexedStore('wrong-key');
  await action.click();
  await page.waitForFunction(selector=>document.querySelector(selector).shadowRoot.querySelector('p').textContent.includes('índice local no coincide'),control);
  await action.click();
  await seedIndexedStore('wrong-row-key');
  await action.click();
  await page.waitForFunction(selector=>document.querySelector(selector).shadowRoot.querySelector('p').textContent.includes('índice local no coincide'),control);
  await diagnostic.click();
  await page.waitForFunction(selector=>document.querySelector(selector).shadowRoot.querySelector('pre').textContent.includes('rowId: clave textual no equivalente'),control);
  assert.ok(!/INCOMING01|UNRELATED01|room@g\.us/.test(await controls.first().locator('pre').innerText()));
  await action.click();
  for(const mode of ['numeric','nonunique','wrong-index','wrong-primary','wrong-row-index','nonunique-row']){
    await seedIndexedStore(mode);
    await action.click();
    await page.waitForFunction(selector=>document.querySelector(selector).shadowRoot.querySelector('p').textContent.includes('forma segura'),control);
    await action.click();
  }
  assert.deepEqual(await page.evaluate(() => [window.nativeClicks, window.bubbleClicks, window.playCalls]), [0, 0, 0]);
  // Only an exact bare/serialized parent-child identity may use the owning
  // full key; an unrelated nested row must still never get a control.
  await page.evaluate(()=>{
    const parent=document.createElement('div');parent.id='equivalent-owner';
    parent.dataset.id='false_room@g.us_NESTPAIR01';
    parent.innerHTML='<div data-id="NESTPAIR01"><div class="player"><div role="slider"></div><span data-icon="ptt-status"></span></div></div>';
    const other=document.createElement('div');other.id='unrelated-owner';other.dataset.id='false_other@g.us_UNRELATED01';
    other.innerHTML='<div data-id="NESTPAIR02"><div class="player"><div role="slider"></div><span data-icon="ptt-status"></span></div></div>';
    const dual=document.createElement('div');dual.id='ambiguous-owner';dual.dataset.id='false_room@g.us_NESTPAIR03';
    dual.innerHTML='<div data-id="NESTPAIR03"><div class="player"><div role="slider"></div><span data-icon="ptt-status"></span></div></div><div data-id="NESTPAIR03"><div class="player"><div role="slider"></div><span data-icon="ptt-status"></span></div></div>';
    document.querySelector('#main').append(parent,other,dual);
  });
  await waitCount(4);
  assert.equal(await page.locator('#unrelated-owner '+control).count(),0);
  assert.equal(await page.locator('#ambiguous-owner '+control).count(),0);
  await page.locator('#equivalent-owner').getByRole('button',{name:'Transcribir'}).click();
  await page.waitForFunction(selector=>document.querySelector('#equivalent-owner '+selector).shadowRoot.querySelector('p').textContent.includes('Audio local verificado'),control);
  await page.locator('#equivalent-owner').evaluate(el=>el.remove());
  await page.locator('#unrelated-owner').evaluate(el=>el.remove());
  await page.locator('#ambiguous-owner').evaluate(el=>el.remove());
  await waitCount(3);
  // Adding a rendered row and unrelated child changes does not duplicate controls.
  await page.evaluate(() => {
    const el = document.createElement('div');
    el.id = 'recycled'; el.dataset.id = 'DYNAMIC001';
    el.innerHTML = '<div class="player"><div role="slider"></div><span data-icon="ptt-status"></span></div>';
    document.querySelector('#main').append(el);
  });
  await waitCount(4);
  await page.evaluate(() => document.querySelector('#recycled').append(document.createElement('span')));
  await waitCount(4);
  // Recycling a row replaces stale UI, even if the DOM node is reused.
  await page.locator('#recycled').getByRole('button', { name: 'Transcribir' }).click();
  await page.locator('#recycled').evaluate(el => el.dataset.id = 'DYNAMIC002');
  await page.waitForFunction(selector => {
    const host = document.querySelector('#recycled ' + selector);
    return Boolean(host?.shadowRoot.querySelector('[role="status"]').hidden);
  }, control);
  await waitCount(4);
  await page.locator('#recycled').evaluate(el => el.querySelector('[data-icon]').remove());
  await waitCount(3);
  // Removal of the extension's host alone is repaired without duplicates.
  await page.locator('[data-id="FALLBACK01"]').evaluate((el, selector) => el.querySelector(selector).remove(), control);
  await waitCount(3);
  // Changing conversations discards stale rows and discovers the new ones.
  await page.evaluate(() => {
    const old = document.querySelector('#main');
    const next = document.createElement('main'); next.id = 'main';
    next.innerHTML = '<div data-id="NEWCHAT001"><div class="player"><div role="slider"></div><span data-icon="ptt-status"></span></div></div>';
    old.replaceWith(next);
  });
  await waitCount(1);
  assert.equal(await page.locator('[data-id="NEWCHAT001"] ' + control).count(), 1);
  await page.reload();
  await waitCount(3);
  assert.deepEqual(errors, []);
  assert.deepEqual(unexpected, [], 'La detección no debe originar tráfico de red');
  console.log('Detección de notas de voz: entrada/salida, descarga, idioma, exclusiones, deduplicación, virtualización, cambio de chat y recarga aprobados; sin reproducción ni tráfico externo.');
} finally {
  await context?.close();
  await rm(profile, { recursive: true, force: true });
}
