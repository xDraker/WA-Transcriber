# Registro de cambios

## Sin publicar — investigación de Chrome Web Speech (rama separada)

- Página manual independiente, aviso de transmisión externa, consentimiento por intento y pista de archivo exclusiva; no altera WhatsApp.
- Restringe a escritorio Chrome/Chromium 135+ con bloqueo comprobable del micrófono, sin altavoces, sin reintentos ni almacenamiento.
- Prueba real en Chromium 143: error de red, sin texto. Chrome oficial 159 no pudo arrancar en el entorno restringido. Pruebas offline simuladas de UX y seguridad. No declarar operativa ni fusionar.

## Sin publicar — PR-04 (independiente)

- Alternativa local experimental: solo un elemento de audio inequívoco dentro del reproductor nativo de la nota seleccionada, con URL blob del mismo origen ya disponible.
- Si no existe audio local, no se intenta descargar, reproducir, interceptar ni descifrar. Se puede elegir manualmente un archivo Ogg/Opus en el popup, sin atribuirlo a ningún mensaje.
- Se comprueba encabezado/formato y límite de 32 MiB, sin motor, persistencia ni transferencia externa. El estado no cubre la hora nativa.
- PR-03 permanece bloqueado por la falta de asociación exacta de ID de DOM con el registro local; no se amplía la búsqueda.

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
