# Registro de cambios

## Sin publicar — PR-03

- Verifica el audio seleccionado desde Cache Storage mediante el hash SHA-256 de la entrada exacta de IndexedDB, sin consultar la red.
- Lectura acotada de claves y transacción de solo lectura; rechazo de ambigüedades, archivos ausentes, corruptos o incompatibles.
- Estado en español con error o confirmación. No se conserva el audio ni se inicia la reproducción; aún no hay motor.
- Recuperación pendiente de validación manual en WhatsApp Web real; detección/botón PR-02 confirmados por el propietario.

## Sin publicar — PR-02

- Detecta notas de voz renderizadas mediante marcadores estructurales y etiquetas accesibles en español e inglés.
- Añade un único control Transcribir por mensaje, sin iniciar reproducción ni recuperar audio.
- Prueba renderizado incremental, cambios de conversación y reutilización de filas con fixtures de Chromium.

Detección y botón validados por el propietario en WhatsApp Web real.

## Sin publicar — PR-01

- Base de extensión Chromium Manifest V3 con TypeScript y WXT.
- Instalaciones reproducibles con `package-lock.json` y `npm ci`.
- CI con Node.js 22 y checkout compatible con repositorios SHA-256.
- Pruebas unitarias de fuentes de audio y validación del manifiesto generado y prueba de carga en Chromium.
- Documentación inicial de instalación, privacidad y licencias.

Aún no se leen ni transcriben notas de voz. No se ha publicado una versión.
