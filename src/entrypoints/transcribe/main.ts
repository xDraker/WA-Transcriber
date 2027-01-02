import { downloadModel, modelReady, models, isModelId, type ModelId } from '../../lib/whisper-assets';
import { decodeLocalPcm } from '../../lib/pcm';

const get = <T extends HTMLElement>(id:string) => document.getElementById(id) as T;
const modelSelect = get<HTMLSelectElement>('model'), audio = get<HTMLInputElement>('audio'), language = get<HTMLSelectElement>('language');
const download = get<HTMLButtonElement>('download'), run = get<HTMLButtonElement>('run'), cancel = get<HTMLButtonElement>('cancel');
const progress = get<HTMLProgressElement>('progress'), info = get<HTMLElement>('model-info'), status = get<HTMLElement>('status');
const result = get<HTMLTextAreaElement>('result'), panel = get<HTMLElement>('result-panel'), elapsed = get<HTMLElement>('elapsed');
let elapsedTimer: ReturnType<typeof setInterval> | undefined;
function stopElapsed() { clearInterval(elapsedTimer); elapsedTimer = undefined; elapsed.hidden = true; }
let ready = false, busy = false, generation = 0, worker: Worker | null = null, controller: AbortController | null = null;
const chosen = (): ModelId => isModelId(modelSelect.value) ? modelSelect.value : 'small';
function update() {
  modelSelect.disabled = busy;
  audio.disabled = busy;
  language.disabled = busy;
  download.disabled = busy || ready;
  run.disabled = busy || !ready || !audio.files?.length;
  cancel.disabled = !busy;
}
async function inspect() {
  const token = ++generation;
  ready = false;
  busy = true;
  info.textContent = 'Comprobando modelo local…';
  update();
  try {
    const model = chosen();
    const available = await modelReady(model);
    if (token !== generation) return;
    ready = available;
    const megabytes = Math.ceil(models[model].files.reduce((sum,file)=>sum+file.size,0)/1e6);
    info.textContent = ready ? 'Modelo verificado en este navegador.' : 'Descarga inicial: aproximadamente ' + megabytes + ' MB.';
  } catch { if (token === generation) info.textContent = 'No se pudo consultar el almacenamiento local.'; }
  finally { if (token === generation) { busy = false; update(); } }
}
modelSelect.addEventListener('change',()=>{panel.hidden=true;result.value='';status.textContent='';void inspect();});
audio.addEventListener('change',()=>{panel.hidden=true;result.value='';status.textContent='';update();});
download.addEventListener('click',async()=>{
  if(busy || ready)return;
  busy=true;controller=new AbortController();const signal=controller.signal;const token=++generation;
  progress.hidden=false;progress.value=0;info.textContent='Descargando solo archivos del modelo…';update();
  // Timeout only when there has been no progress; a slow 252MB transfer
  // may legitimately require several minutes.
  let idleTimer: ReturnType<typeof setTimeout> | undefined, timedOut=false;
  const resetIdle=()=>{clearTimeout(idleTimer);idleTimer=setTimeout(()=>{if(token===generation){timedOut=true;controller?.abort();}},120_000);};
  resetIdle();
  try{
    await downloadModel(chosen(),signal,(done,total)=>{if(token===generation){resetIdle();progress.value=done/total;info.textContent='Modelo: '+Math.round(done/total*100)+' %';}});
    if(token!==generation)return;
    clearTimeout(idleTimer);
    ready=await modelReady(chosen());
    if(token!==generation)return;
    info.textContent=ready?'Modelo verificado en este navegador.':'Descarga incompleta.';
  }catch{if(token===generation){ready=false;info.textContent=timedOut?'Descarga detenida por falta de progreso durante 2 minutos. Vuelve a intentar.':signal.aborted?'Descarga cancelada.':'No se pudo descargar o verificar el modelo.';}}
  finally{clearTimeout(idleTimer);if(token===generation){controller=null;busy=false;progress.hidden=true;update();}}
});
run.addEventListener('click',async()=>{
  const file=audio.files?.[0];if(busy||!ready||!file)return;
  const token=++generation;busy=true;panel.hidden=true;result.value='';status.textContent='Decodificando el archivo local…';update();
  const started=Date.now();elapsed.hidden=false;elapsed.textContent='Tiempo transcurrido: 0 s';
  elapsedTimer=setInterval(()=>{elapsed.textContent='Tiempo transcurrido: '+Math.floor((Date.now()-started)/1000)+' s';},1000);
  try{
    const pcm=await decodeLocalPcm(file);if(token!==generation)return;
    audio.value='';
    worker=new Worker(chrome.runtime.getURL('engine-worker.js'),{type:'module'});
    worker.onmessage=event=>{
      if(token!==generation)return;
      const message=event.data;
      if(message.kind==='stage')status.textContent=message.stage==='fallback'?'WebGPU no disponible; se usará WASM.':message.stage==='loading'?'Cargando motor '+message.device+'…':message.stage==='detecting'?'Detectando idioma localmente…':'Transcribiendo localmente ('+message.device+')…';
      else if(message.kind==='result'){
        const output=typeof message.text==='string'?message.text.trim():'';
        if(!output){status.textContent='No se pudo reconocer texto. Prueba otro modelo o un archivo más claro.';finish();return;}
        result.value=output;panel.hidden=false;status.textContent='Transcripción completada ('+message.device+'). Idioma '+(message.automatic?'detectado':'elegido')+': '+message.language+'.';finish();
      }
      else if(message.kind==='error'){status.textContent=message.message;finish();}
    };
    worker.onerror=()=>{if(token===generation){status.textContent='No se pudo iniciar el motor local.';finish();}};
    worker.postMessage({kind:'run',model:chosen(),language:language.value,pcm},[pcm.buffer]);
  }catch{if(token===generation){status.textContent='No se pudo decodificar el archivo Ogg/Opus o excede el límite permitido.';finish();}}
});
function finish(){stopElapsed();worker?.terminate();worker=null;busy=false;update();}
cancel.addEventListener('click',()=>{++generation;stopElapsed();controller?.abort();controller=null;worker?.terminate();worker=null;audio.value='';busy=false;progress.hidden=true;status.textContent='Operación cancelada.';panel.hidden=true;result.value='';update();if(!ready)void inspect();});
window.addEventListener('pagehide',()=>{stopElapsed();controller?.abort();worker?.terminate();});
void inspect();
