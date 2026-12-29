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
  assert.equal(await page.locator('[data-id="INCOMING01"]').first().locator('.player + ' + control).count(), 1);
  await controls.first().getByRole('button', { name: 'Transcribir' }).click();
  assert.match(await controls.first().getByRole('status').innerText(), /aún no está disponible/);
  assert.deepEqual(await page.evaluate(() => [window.nativeClicks, window.bubbleClicks, window.playCalls]), [0, 0, 0]);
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
