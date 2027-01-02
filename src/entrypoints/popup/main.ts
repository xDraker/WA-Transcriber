import { readManualLocalFile, LocalAudioUnavailable } from '../../lib/local-audio';

const input = document.querySelector<HTMLInputElement>('#manual-audio');
const status = document.querySelector<HTMLElement>('#manual-result');
if (input && status) {
  input.addEventListener('change', async () => {
    const file = input.files?.[0];
    if (!file) return;
    input.disabled = true;
    status.hidden = false;
    status.textContent = 'Comprobando archivo local…';
    try {
      await readManualLocalFile(file);
      status.textContent = 'Archivo Ogg/Opus local disponible; abre el transcriptor. No asociado a ningún mensaje.';
    } catch (error) {
      status.textContent = error instanceof LocalAudioUnavailable ? error.message : 'No se pudo leer el archivo local.';
    } finally {
      // Clear the chosen file and keep no audio, name, or transcript.
      input.value = '';
      input.disabled = false;
    }
  });
}
