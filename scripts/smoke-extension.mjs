import assert from 'node:assert/strict';
import { mkdtemp, rm, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { chromium } from 'playwright';

const extension = resolve('.output/chrome-mv3');
const profile = await mkdtemp(join(tmpdir(), 'wa-transcriber-smoke-'));
let context;
try {
  context = await chromium.launchPersistentContext(profile, {
    channel: 'chromium',
    headless: true,
    args: [`--disable-extensions-except=${extension}`, `--load-extension=${extension}`],
  });
  // Never open a real WhatsApp chat or allow network requests from the popup.
  const external = [];
  await context.route(/^https?:\/\//, async route => {
    external.push(route.request().url());
    await route.abort();
  });
  const worker = context.serviceWorkers().find(w => w.url().startsWith('chrome-extension://'))
    ?? await context.waitForEvent('serviceworker', {
      predicate: w => w.url().startsWith('chrome-extension://'), timeout: 20_000,
    });
  const id = new URL(worker.url()).host;
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto(`chrome-extension://${id}/popup.html`);
  assert.match(await page.locator('main').innerText(), /Detección de notas de voz: activa/);
  const clip=Buffer.from((await readFile('tests/fixtures/voice-synthetic.ogg.base64','utf8')).trim(),'base64');
  await page.locator('#manual-audio').setInputFiles({name:'synthetic.ogg',mimeType:'audio/ogg',buffer:clip});
  await page.waitForFunction(()=>document.querySelector('#manual-result').textContent.toLowerCase().includes('no asociado a ningún mensaje'));
  assert.equal(await page.locator('#manual-audio').inputValue(),'');
  await page.locator('#manual-audio').setInputFiles({name:'invalid.ogg',mimeType:'audio/ogg',buffer:Buffer.from([1,2,3])});
  await page.waitForFunction(()=>document.querySelector('#manual-result').textContent.includes('incompatible'));
  assert.equal(await page.locator('#manual-audio').inputValue(),'');
  const manifest = await page.evaluate(() => chrome.runtime.getManifest());
  assert.equal(manifest.manifest_version, 3);
  assert.equal(manifest.name, 'WA Transcriber');
  assert.deepEqual(errors, []);
  assert.deepEqual(external, [], 'El popup no debe realizar solicitudes HTTP');
  console.log('Extensión MV3 cargada en Chromium: service worker y popup correctos.');
} finally {
  await context?.close();
  await rm(profile, { recursive: true, force: true });
}
