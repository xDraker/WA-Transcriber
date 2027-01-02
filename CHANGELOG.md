# Registro de cambios

## Sin publicar — PR-05

- Motor Whisper multilingüe Small recomendado (252 MB), Base y Tiny opcionales; Transformer.js 4.4.0, ONNX Runtime Web 1.31.1, JavaScript/WASM local en Manifest V3.
- Pestaña de extensión dedicada al archivo elegido, Web Worker cancelable, decodificación Ogg/Opus a PCM mono de 16 kHz, español preseleccionado, detección automática desde logits Whisper e inglés opcional.
- Descarga explícita de datos fijados del modelo y caché verificada SHA-256. Inferencia sin conexión externa, sin persistencia de audio/transcripciones, sin nuevos permisos de host.
- Prueba local Base/Small WASM en tres clips sintéticos españoles: Small reduce los errores de palabra de 24 a 10 sobre 56 palabras; conserva errores. Recarga, cancelación y detección de idioma. Tiny puede perder palabras/confundir idioma; no se afirma calidad de reconocimiento real del usuario.

## Sin publicar — PR-04 (independiente)

- Alternativa local experimental: solo un elemento de audio inequívoco dentro del reproductor nativo de la nota seleccionada, con URL blob del mismo origen ya disponible.
- Si no existe audio local, no se intenta descargar, reproducir, interceptar ni descifrar. Se puede elegir manualmente un archivo Ogg/Opus en el popup, sin atribuirlo a ningún mensaje.
- Se comprueba encabezado/formato y límite de 32 MiB, sin motor, persistencia ni transferencia externa. El estado no cubre la hora nativa.
- PR-03 permanece bloqueado por la falta de asociación exacta de ID de DOM con el registro local; no se amplía la búsqueda. El propietario confirmó el archivo manual y aceptó ese alcance; recuperación directa no disponible.

## Sin publicar — PR-02

- Detecta notas de voz renderizadas mediante marcadores estructurales y etiquetas accesibles en español e inglés.
- Añade un único control Transcribir por mensaje, sin iniciar reproducción ni recuperar audio.
- Prueba renderizado incremental, cambios de conversación y reutilización de filas con fixtures de Chromium.

La detección y botón de PR-02 fueron confirmados por el propietario en WhatsApp Web real.

## Sin publicar — PR-01

- Base de extensión Chromium Manifest V3 con TypeScript y WXT.
- Instalaciones reproducibles con `package-lock.json` y `npm ci`.
- CI con Node.js 22 y checkout compatible con repositorios SHA-256.
- Pruebas unitarias de fuentes de audio y validación del manifiesto generado y prueba de carga en Chromium.
- Documentación inicial de instalación, privacidad y licencias.

Aún no se leen ni transcriben notas de voz. No se ha publicado una versión.
