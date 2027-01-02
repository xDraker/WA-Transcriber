# Referencias y atribuciones

Esta implementación inicial no incorpora código fuente de los repositorios externos investigados.

Referencias para próximos PRs (revisar licencia de cada versión antes de adaptar código):
- https://github.com/xx-pm/transcribe-wa-web — recuperación de audios y asociación con mensajes.
- https://github.com/aeroxy/wa-voice-transcriber — acceso a medios previamente descargados en Cache Storage.
- https://github.com/RobertoReale/Voice-Message-Transcriber — inferencia Whisper local en el navegador.
- https://github.com/ayazalam/whatsapp-voice-note-transcriber — alternativa de captura y sus riesgos de recibos de reproducción.

En cualquier reutilización de código MIT se conservarán avisos de copyright y texto de licencia aplicables.

## PR-02 — Referencias consultadas

Se revisaron los selectores DOM de las siguientes revisiones MIT y sus licencias. La implementación de detección y reconciliación es propia; no se copiaron funciones, pruebas ni recursos.

- Aero Wang, [wa-voice-transcriber](https://github.com/aeroxy/wa-voice-transcriber/tree/ec50aac69a604eeb7e3d54e4392fd97d260304a7): marcador `ptt-status` y barra de progreso.
- Philipp Michalik, [transcribe-wa-web](https://github.com/xx-pm/transcribe-wa-web/tree/b5dcc24324848209ec1758e80533785944d50f66): identificadores actuales y antiguos; filas anidadas.
- Ayaz Alam, [whatsapp-voice-note-transcriber](https://github.com/ayazalam/whatsapp-voice-note-transcriber/tree/534a318d33a8899dad954dedb134690728b3826c): etiquetas y estados de descarga.

No se integraron mecanismos internos, reproducción ni recuperación de medios.

### Avisos MIT de las referencias consultadas

Copyright (c) 2026 Aero Wang
Copyright (c) 2026 Philipp Michalik
Copyright (c) 2026 Ayaz Alam

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.


## PR-04 — Referencias consultadas

- Philipp Michalik, [transcribe-wa-web b5dcc24](https://github.com/xx-pm/transcribe-wa-web/tree/b5dcc24324848209ec1758e80533785944d50f66), `src/whatsapp/dom.ts` y `src/whatsapp/page-bridge.ts` (MIT): alternativa de elemento audio con blob en la fila. Se descartaron mecanismos internos de descarga/descifrado y acceso a modelos de mensajes.
- Ayaz Alam, [whatsapp-voice-note-transcriber 534a318](https://github.com/ayazalam/whatsapp-voice-note-transcriber/tree/534a318d33a8899dad954dedb134690728b3826c), `content.js` y `page-hook.js` (MIT): lectura del src del audio de una fila; se descartó interceptar reproducción/captura, reabrir audio vía puente y transcripción externa.

Implementación propia, sin copiar código; se conservan los avisos MIT de referencias previas. No hay servicios de transcripción externos ni captura activa.


## PR-05 — Motor y modelos

- Transformers.js 4.4.0 y @huggingface/tokenizers (versiones fijadas en package-lock), Apache-2.0. Licencias originales incluidas en el paquete.
- ONNX Runtime Web 1.31.1, Microsoft Corporation, MIT. Runtime JS/WASM y licencia local empaquetados, no código ejecutable remoto.
- [Whisper Small ONNX](https://huggingface.co/onnx-community/whisper-small/tree/36050c46d777d46dc4b5f43f6d90574fc38f8732) basado en [Whisper Small de OpenAI](https://huggingface.co/openai/whisper-small), Apache-2.0 upstream; la tarjeta ONNX no indica licencia adicional. Q8, siete recursos fijados, 251.85 MB.
- [Whisper Base ONNX](https://huggingface.co/onnx-community/whisper-base/tree/27a07b4b52b3a4c5886134bb4320e93e1a4bbc7c), Apache-2.0. [Whisper Tiny ONNX](https://huggingface.co/onnx-community/whisper-tiny/tree/ff4177021cc41f7db950912b73ea4fdf7d01d8e7) basado en [Whisper Tiny de OpenAI](https://huggingface.co/openai/whisper-tiny), Apache-2.0 upstream; la tarjeta de la conversión ONNX no indica licencia adicional. Los pesos no se redistribuyen en el ZIP: el usuario descarga solo datos verificables de la revisión fijada. El manifiesto propio registra tamaños y SHA-256.
- Fixtures de voz sintética originales generadas localmente con FFmpeg/flite y eSpeak-NG 1.0.2/1.52 (es-419); no reutilizan grabaciones personales ni se incluyen los sintetizadores en el paquete.
