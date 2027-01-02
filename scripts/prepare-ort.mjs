import { build } from 'esbuild';
import { mkdir, copyFile, readFile } from 'node:fs/promises';
const pkg=JSON.parse(await readFile('node_modules/onnxruntime-web/package.json','utf8'));
if(pkg.version!=='1.31.1')throw new Error('Versión inesperada de ONNX Runtime Web');
await mkdir('public/ort',{recursive:true});
for(const file of ['ort-wasm-simd-threaded.asyncify.mjs','ort-wasm-simd-threaded.asyncify.wasm']){
  await copyFile('node_modules/onnxruntime-web/dist/'+file,'public/ort/'+file);
}
await copyFile('licenses/onnxruntime-MIT.txt','public/ort/LICENSE.txt');

await copyFile('node_modules/@huggingface/transformers/LICENSE','public/ort/TRANSFORMERS-LICENSE.txt');
await copyFile('node_modules/@huggingface/tokenizers/LICENSE','public/ort/TOKENIZERS-LICENSE.txt');

await build({entryPoints:['src/entrypoints/transcribe/worker.ts'],bundle:true,platform:'browser',format:'esm',target:'chrome120',outfile:'public/engine-worker.js',minify:true,legalComments:'eof'});
