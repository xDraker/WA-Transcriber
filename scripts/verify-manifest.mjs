import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { resolve, relative, isAbsolute } from 'node:path';

const root = resolve('.output/chrome-mv3');
const manifest = JSON.parse(readFileSync(resolve(root, 'manifest.json'), 'utf8'));
const pkg = JSON.parse(readFileSync('package.json', 'utf8'));
const whatsapp = 'https://web.whatsapp.com/*';

assert.equal(manifest.manifest_version, 3);
assert.equal(manifest.version, pkg.version);
assert.equal(manifest.name, 'WA Transcriber');
assert.deepEqual(manifest.permissions, ['storage']);
assert.deepEqual(manifest.host_permissions, [whatsapp]);
assert.equal(manifest.content_scripts.length, 1);
assert.deepEqual(manifest.content_scripts[0].matches, [whatsapp]);
assert.equal(manifest.content_scripts[0].run_at, 'document_idle');
assert.equal(manifest.externally_connectable, undefined);
assert.equal(manifest.optional_host_permissions, undefined);
assert.equal(manifest.optional_permissions, undefined);
assert.equal(manifest.content_security_policy.extension_pages,"script-src 'self' 'wasm-unsafe-eval'; object-src 'self'; worker-src 'self'; connect-src 'self' https://huggingface.co https://cas-bridge.xethub.hf.co https://us.aws.cdn.hf.co");

for (const path of [manifest.action.default_popup, manifest.background.service_worker,
  ...manifest.content_scripts[0].js, 'transcribe.html', 'engine-worker.js', 'ort/ort-wasm-simd-threaded.asyncify.wasm', 'ort/ort-wasm-simd-threaded.asyncify.mjs']) {
  assert.equal(typeof path, 'string');
  const file = resolve(root, path);
  const rel = relative(root, file);
  assert(!isAbsolute(rel) && rel !== '..' && !rel.startsWith('../'), `Ruta inválida: ${path}`);
  assert(existsSync(file), `Falta el archivo de la extensión: ${path}`);
}
console.log('Manifest V3 y archivos de la extensión verificados.');
