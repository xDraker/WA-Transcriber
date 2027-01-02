import { cacheOnlyFetch, isModelId, models, type ModelId } from '../../lib/whisper-assets';
import { maxSeconds, sampleRate } from '../../lib/pcm';

const worker = self as unknown as {
  location: Location;
  onmessage: ((event: MessageEvent<unknown>) => void) | null;
  postMessage(message: unknown): void;
};
const localLocation = new URL(worker.location.href);
const localFetch = globalThis.fetch.bind(globalThis);
// Inference has no HTTP path. Only the packaged ORT runtime is fetched;
// model resources use cacheOnlyFetch instead, and PCM is never a URL.
globalThis.fetch = async (input, init) => {
  const url = new URL(input instanceof Request ? input.url : String(input), worker.location.href);
  const method = init?.method ?? (input instanceof Request ? input.method : 'GET');
  if ((url.protocol !== localLocation.protocol || url.host !== localLocation.host) || !url.pathname.startsWith('/ort/') || method.toUpperCase() !== 'GET' ||
      init?.body != null || (input instanceof Request && input.body != null)) throw new Error('Red deshabilitada durante la inferencia.');
  return localFetch(input, init);
};

let consumed = false;
worker.onmessage = async (event: MessageEvent) => {
  const data = event.data as {kind?:unknown;model?:unknown;language?:unknown;pcm?:unknown} | null;
  if (consumed || !data || data.kind !== 'run' || !isModelId(data.model) || !['auto','es','en'].includes(String(data.language)) ||
      !(data.pcm instanceof Float32Array) || !data.pcm.length ||
      data.pcm.length > sampleRate * maxSeconds || data.pcm.some((x: number) => !Number.isFinite(x))) return;
  consumed = true;
  const model: ModelId = data.model;
  const manualLanguage = data.language === 'es' || data.language === 'en' ? data.language : null;
  const pcm = data.pcm as Float32Array;
  try {
    const { env, pipeline, Tensor } = await import('@huggingface/transformers');
    env.allowLocalModels = false;
    env.allowRemoteModels = true;
    env.hfToken = null;
    env.useBrowserCache = false;
    env.useCustomCache = false;
    env.useWasmCache = false;
    env.experimental_useCrossOriginStorage = false;
    env.fetch = cacheOnlyFetch(model);
    const wasm = env.backends.onnx.wasm;
    if (!wasm) throw new Error('No se encontró el motor local.');
    wasm.proxy = false;
    wasm.numThreads = 1;
    wasm.wasmPaths = {
      wasm: new URL('/ort/ort-wasm-simd-threaded.asyncify.wasm', worker.location.href).href,
      mjs: new URL('/ort/ort-wasm-simd-threaded.asyncify.mjs', worker.location.href).href,
    };
    const gpu = (navigator as unknown as {gpu?: {requestAdapter(): Promise<unknown>}}).gpu;
    let hasGpu = false;
    if (gpu) try { hasGpu = !!(await gpu.requestAdapter()); } catch { /* use WASM */ }
    const devices = hasGpu ? ['webgpu', 'wasm'] as const : ['wasm'] as const;
    for (const device of devices) {
      let transcriber: Awaited<ReturnType<typeof pipeline<'automatic-speech-recognition'>>> | undefined;
      try {
        worker.postMessage({kind:'stage', stage:'loading', device});
        transcriber = await pipeline('automatic-speech-recognition', models[model].repository, {
          revision: models[model].revision, dtype: 'q8', device,
        });
        // Transformers.js 4.4 defaults multilingual Whisper to English if
        // language is unset. Detect the first language token from Whisper's
        // own conditional-generation logits, as OpenAI Whisper does.
        let language = manualLanguage ? '<|' + manualLanguage + '|>' : '';
        if (!manualLanguage) {
        worker.postMessage({kind:'stage', stage:'detecting', device});
        const config = transcriber.model.generation_config as unknown as {
          decoder_start_token_id: number; lang_to_id: Record<string, number>;
        };
        if (!config || !Number.isInteger(config.decoder_start_token_id) || !config.lang_to_id) throw new Error('Modelo multilingüe no válido.');
        const processed = await transcriber.processor(pcm.subarray(0, 30 * sampleRate)) as unknown as { input_features: InstanceType<typeof Tensor> };
        const prompt = new Tensor('int64', BigInt64Array.of(BigInt(config.decoder_start_token_id)), [1,1]);
        let outputs: Record<string, InstanceType<typeof Tensor>> | undefined;
        let score = -Infinity;
        try {
          outputs = await transcriber.model.forward({ input_features: processed.input_features, decoder_input_ids: prompt });
          const logits = outputs?.logits.data as Float32Array;
          for (const [token, index] of Object.entries(config.lang_to_id)) {
            if (!/^<\|[a-z]{2,3}\|>$/.test(token) || !Number.isInteger(index) || index < 0 || index >= logits.length) continue;
            if (Number.isFinite(logits[index]) && logits[index] > score) { score = logits[index]; language = token; }
          }
        } finally {
          prompt.dispose();
          processed.input_features.dispose();
          for (const tensor of Object.values(outputs ?? {})) tensor?.dispose?.();
        }
        if (!language) throw new Error('No se pudo determinar el idioma localmente.');
        }
        worker.postMessage({kind:'stage', stage:'transcribing', device});
        const result = await transcriber(pcm, { chunk_length_s: 30, stride_length_s: 5, task: 'transcribe', language });
        const output = Array.isArray(result) ? result[0] : result;
        if (!output || typeof output.text !== 'string') throw new Error('Resultado inválido.');
        worker.postMessage({kind:'result', text: output.text, device, language: language.slice(2,-2), automatic: !manualLanguage});
        return;
      } catch {
        if (device === 'webgpu') { worker.postMessage({kind:'stage',stage:'fallback',device:'wasm'}); continue; }
        throw new Error('No se pudo ejecutar el motor WASM local. Comprueba el modelo descargado.');
      } finally { try { await transcriber?.dispose(); } catch { /* worker discarded by UI */ } }
    }
  } catch { worker.postMessage({kind:'error', message:'No se pudo completar la transcripción local. Comprueba el modelo y vuelve a intentar.'}); }
};
