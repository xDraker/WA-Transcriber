import { explainSpeechError, inspectOggDuration, isSupportedDesktopChrome, MAX_FILE_BYTES, MAX_SECONDS } from '../../lib/speech-safety';

interface RecognitionResult extends ArrayLike<{ transcript: string }> { isFinal: boolean }
interface RecognitionResultEvent { results: ArrayLike<RecognitionResult> }
interface Recognition {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  processLocally?: boolean;
  onstart: (() => void) | null;
  onresult: ((event: RecognitionResultEvent) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(track: MediaStreamTrack): void;
  stop(): void;
  abort(): void;
}
interface SpeechWindow extends Window {
  SpeechRecognition?: new () => Recognition;
  webkitSpeechRecognition?: new () => Recognition;
}
interface PolicyDocument extends Document {
  featurePolicy?: { allowsFeature(name: string): boolean };
}
const browserWindow = window as SpeechWindow;
const fileInput = document.querySelector<HTMLInputElement>('#speech-file')!;
const languageInput = document.querySelector<HTMLSelectElement>('#language')!;
const consent = document.querySelector<HTMLInputElement>('#consent')!;
const start = document.querySelector<HTMLButtonElement>('#start')!;
const cancel = document.querySelector<HTMLButtonElement>('#cancel')!;
const clear = document.querySelector<HTMLButtonElement>('#clear')!;
const status = document.querySelector<HTMLElement>('#speech-status')!;
const transcript = document.querySelector<HTMLTextAreaElement>('#transcript')!;
const RecognitionConstructor = browserWindow.SpeechRecognition ?? browserWindow.webkitSpeechRecognition;

interface Job {
  done: boolean;
  context?: AudioContext;
  recognition?: Recognition;
  source?: AudioBufferSourceNode;
  track?: MediaStreamTrack;
  timer?: ReturnType<typeof setTimeout>;
  audioEnded: boolean;
  finalText: string;
}
let compatible = false;
let job: Job | undefined;
function message(text: string): void { status.textContent = text; }
function render(): void {
  start.disabled = !compatible || !!job || !fileInput.files?.length || !consent.checked;
  cancel.disabled = !job;
  fileInput.disabled = !!job;
  languageInput.disabled = !!job;
  consent.disabled = !!job;
}
async function micBlocked(): Promise<boolean> {
  // No top-level/direct frame operation; the wrapper must block microphone
  // permissions. Fail closed if either policy check cannot prove the block.
  if (window.parent === window || (document as PolicyDocument).featurePolicy?.allowsFeature('microphone') !== false) return false;
  try {
    const permission = await navigator.permissions.query({name:'microphone' as PermissionName});
    return permission.state === 'denied';
  } catch { return false; }
}
async function checkSupport(): Promise<void> {
  compatible = !!RecognitionConstructor && isSupportedDesktopChrome(navigator.userAgent) && await micBlocked();
  message(compatible ? 'Listo para elegir archivo. No se iniciará sin tu consentimiento.' :
    'Modo no disponible: se requiere Chrome de escritorio 135 o posterior y bloqueo comprobable del micrófono.');
  render();
}
function finish(current: Job, text: string, success = false): void {
  if (current.done) return;
  current.done = true;
  if (current.timer) clearTimeout(current.timer);
  const recognition = current.recognition;
  if (recognition) {
    recognition.onstart = recognition.onresult = recognition.onerror = recognition.onend = null;
    try { recognition.abort(); } catch { /* session already ended */ }
  }
  if (current.source) {
    current.source.onended = null;
    try { current.source.stop(); } catch { /* source may not have begun */ }
    current.source.disconnect();
  }
  current.track?.stop();
  if (current.context) void current.context.close().catch(() => {});
  if (job !== current) return;
  transcript.value = success ? current.finalText : '';
  current.finalText = '';
  job = undefined;
  fileInput.value = '';
  consent.checked = false;
  message(text);
  render();
}
start.addEventListener('click', async () => {
  const file = fileInput.files?.[0];
  if (!compatible || job || !file || !consent.checked || !RecognitionConstructor) return;
  const chosenLanguage = languageInput.value;
  if (!['es-CL','es-ES','en-US'].includes(chosenLanguage)) return;
  transcript.value = '';
  const current: Job = { done:false, audioEnded:false, finalText:'' };
  job = current;
  render();
  message('Comprobando el archivo y el bloqueo del micrófono…');
  current.timer = setTimeout(() => finish(current,'Tiempo de preparación agotado; no se inició el servicio.'),20_000);
  try {
    if (file.size > MAX_FILE_BYTES) throw new Error('size');
    current.context = new AudioContext();
    // Resume in the user's click before awaiting decode or recognition.
    await current.context.resume();
    if (current.done) return;
    if (!await micBlocked()) {
      finish(current,'No se pudo comprobar el bloqueo del micrófono; no se inició el servicio.');
      return;
    }
    if (current.done) return;
    const bytes = await file.arrayBuffer();
    if (current.done) return;
    inspectOggDuration(bytes);
    const buffer = await current.context.decodeAudioData(bytes);
    if (current.done) return;
    if (!Number.isFinite(buffer.duration) || buffer.duration <= 0 || buffer.duration > MAX_SECONDS) throw new Error('duration');
    const source = current.context.createBufferSource();
    current.source = source;
    source.buffer = buffer;
    // Connect to the dedicated outgoing track only, never to speakers.
    const destination = current.context.createMediaStreamDestination();
    source.connect(destination);
    const tracks = destination.stream.getAudioTracks();
    if (tracks.length !== 1 || tracks[0].kind !== 'audio' || tracks[0].readyState !== 'live') {
      for (const track of tracks) track.stop();
      finish(current,'No se pudo crear una pista de audio local; no se inició el servicio.');
      return;
    }
    current.track = tracks[0];
    if (!await micBlocked()) {
      finish(current,'El bloqueo del micrófono no pudo volver a comprobarse; no se inició el servicio.');
      return;
    }
    if (current.done) return;
    const recognition = new RecognitionConstructor();
    current.recognition = recognition;
    recognition.lang = chosenLanguage;
    recognition.continuous = true;
    recognition.interimResults = false;
    // This experiment intentionally requests the browser's usual external-capable
    // recognizer; never fall back to a microphone or another endpoint.
    if ('processLocally' in recognition) recognition.processLocally = false;
    recognition.onstart = () => {
      if (current.done) return;
      message('Reconocimiento en línea en curso; el audio puede enviarse al servicio externo.');
      try { source.start(); } catch { finish(current,'No se pudo iniciar la pista del archivo; el servicio fue cancelado.'); }
    };
    recognition.onresult = event => {
      if (current.done) return;
      const parts: string[] = [];
      for (let i=0;i<event.results.length;i++) {
        const result = event.results[i];
        if (result.isFinal && result[0]?.transcript) parts.push(result[0].transcript.trim());
      }
      current.finalText = parts.join(' ').slice(0,20_000);
    };
    recognition.onerror = event => finish(current, explainSpeechError(event.error) + ' No se obtuvo una transcripción completa.');
    recognition.onend = () => {
      if (!current.audioEnded || !current.finalText) {
        finish(current,'El servicio terminó sin una transcripción completa. No se usa el micrófono ni se reintenta automáticamente.');
      } else finish(current,'Reconocimiento finalizado.',true);
    };
    source.onended = () => {
      if (current.done) return;
      current.audioEnded = true;
      message('Archivo finalizado, esperando respuesta del servicio…');
      try { recognition.stop(); } catch { finish(current,'El servicio finalizó antes de devolver un resultado.'); }
    };
    if (current.timer) clearTimeout(current.timer);
    current.timer = setTimeout(() => finish(current,'Tiempo de espera agotado; no se reintenta automáticamente.'), (buffer.duration+30)*1000);
    message('Iniciando el servicio de Chrome con la pista del archivo elegido…');
    // Always exactly the verified track argument; never call start() alone.
    recognition.start(current.track);
  } catch (error) {
    const code = error instanceof Error ? error.message : '';
    finish(current,code === 'size' ? 'Archivo demasiado grande (máximo 12 MB).' :
      code === 'duration' ? 'El archivo debe tener una duración válida de hasta 2 minutos.' :
      'Archivo incompatible o servicio no disponible. No se intentará otra fuente de audio.');
  }
});
cancel.addEventListener('click',() => { if (job) finish(job,'Cancelado. El audio ya enviado no puede retirarse del servicio externo.'); });
clear.addEventListener('click',() => { transcript.value = ''; });
fileInput.addEventListener('change',() => { consent.checked = false; transcript.value = ''; render(); });
consent.addEventListener('change',render);
window.addEventListener('pagehide',() => { if (job) finish(job,'Cancelado.'); });
void checkSupport();
