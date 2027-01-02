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


## PR-03 — Referencia de recuperación local

Se consultó [Aero Wang, wa-voice-transcriber, revisión eee165a](https://github.com/aeroxy/wa-voice-transcriber/tree/eee165a301af3fef7fcb38741e9189dc1041059e), archivo `src/lib/voice-media.ts` y licencia MIT. La implementación propia adopta el esquema documentado de IndexedDB y Cache Storage, comprueba el hash SHA-256 y no crea almacenes. A diferencia de la referencia, no usa una enumeración completa de claves, transferencia base64 del audio ni servicio externo. Se conserva el aviso MIT anterior, Copyright (c) 2026 Aero Wang.
