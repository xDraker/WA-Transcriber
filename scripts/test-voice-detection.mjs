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
        return {top:rect.top,bottom:rect.bottom,durationBottom:duration.bottom,timeTop:time.top,timeBottom:time.bottom,buttonRight:rect.right,timeLeft:time.left,height:rect.height,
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
  await page.locator('.bubble .native').first().focus();
  await page.keyboard.press('Tab');
  assert.equal(await action.evaluate(button => button.matches(':focus-visible')), true);
  assert.equal(await action.evaluate(button => getComputedStyle(button).outlineStyle), 'solid');
  await page.keyboard.press('Enter');
  await controls.first().getByRole('status').waitFor();
  await page.waitForFunction(selector=>document.querySelector(selector).shadowRoot.querySelector('p').textContent.includes('No hay un audio local único'),control);
  assert.match(await controls.first().getByRole('status').innerText(), /archivo manual/);
  assert.equal(await action.getAttribute('aria-expanded'),'true');
  await action.click();
  assert.equal(await action.getAttribute('aria-expanded'),'false');
  assert.equal(await controls.first().getByRole('status',{includeHidden:true}).isVisible(),false);
  const clip = await readFile('tests/fixtures/voice-synthetic.ogg.base64', 'utf8');
  async function setAudio(mode) {
    await page.evaluate(({clip,mode})=>{
      const row=document.querySelector('.message-in'),player=row.querySelector('.player');
      row.querySelectorAll('audio').forEach(el=>el.remove());
      const bytes=Uint8Array.from(atob(clip.trim()),c=>c.charCodeAt(0));
      const make=(src)=>{
        const audio=document.createElement('audio');audio.preload='none';audio.style.display='none';
        if(src)audio.setAttribute('src',src);
        return audio;
      };
      const blob=URL.createObjectURL(new Blob([mode==='invalid'?new Uint8Array([1,2,3]):bytes],{type:'audio/ogg'}));
      const native=make(mode==='remote'?'https://example.invalid/protected-audio.ogg':
        mode==='foreign'?'blob:https://example.invalid/outside':
        mode==='data'?'data:audio/ogg;base64,AABB':mode==='multiple-sources'?null:blob);
      if(mode==='multiple-sources'){
        for(let i=0;i<2;i++){const source=document.createElement('source');source.src=blob;native.append(source);}
      }
      (mode==='outside-player'?row:player).append(native);
      if(mode==='ambiguous') player.append(make(blob));
      if(mode==='revoked')URL.revokeObjectURL(blob);
    },{clip,mode});
  }
  for(const [mode,message] of [
    ['valid','Audio Ogg/Opus local disponible'],
    ['remote','La fuente no es un audio local'], ['foreign','La fuente no es un audio local'],
    ['data','La fuente no es un audio local'], ['outside-player','No hay un audio local único'],
    ['ambiguous','No hay un audio local único'], ['multiple-sources','fuente local inequívoca'],
    ['invalid','Audio local incompatible'], ['revoked','ya no está disponible'],
  ]){
    await setAudio(mode);
    await action.click();
    await page.waitForFunction(({selector,message})=>document.querySelector(selector).shadowRoot.querySelector('p').textContent.includes(message),{selector:control,message});
    if(mode==='remote'){
      for(const theme of ['light','dark']){
        await page.evaluate(theme=>document.documentElement.dataset.theme=theme,theme);
        for(const width of [240,344,360,768]){
          await page.setViewportSize({width,height:800});
          const g=await page.evaluate(selector=>{
            const host=document.querySelector('.message-in '+selector);
            const status=host.shadowRoot.querySelector('p').getBoundingClientRect();
            const time=host.parentElement.querySelector('time').getBoundingClientRect();
            return {statusBottom:status.bottom,timeTop:time.top,statusRight:status.right,bubbleRight:host.parentElement.getBoundingClientRect().right};
          },control);
          assert.ok(g.statusBottom+4<=g.timeTop && g.statusRight<=g.bubbleRight,JSON.stringify(g));
        }
      }
    }
    await action.click();
  }
  // A blob in a quoted/nested data-id is not owned by the selected row.
  await page.evaluate(clip=>{
    const row=document.querySelector('.message-in');row.querySelectorAll('audio').forEach(el=>el.remove());
    const child=document.createElement('div');child.dataset.id='NESTEDBLOB01';
    const audio=document.createElement('audio');audio.preload='none';
    audio.src=URL.createObjectURL(new Blob([Uint8Array.from(atob(clip.trim()),c=>c.charCodeAt(0))],{type:'audio/ogg'}));
    child.append(audio);row.querySelector('.player').append(child);
  },clip);
  await action.click();
  await page.waitForFunction(selector=>document.querySelector(selector).shadowRoot.querySelector('p').textContent.includes('No hay un audio local único'),control);
  await action.click();
  assert.deepEqual(await page.evaluate(() => [window.nativeClicks, window.bubbleClicks, window.playCalls, window.loadCalls]), [0, 0, 0, 0]);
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
