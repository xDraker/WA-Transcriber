# Registro de cambios

## Sin publicar — PR-02

- Detecta notas de voz renderizadas mediante marcadores estructurales y etiquetas accesibles en español e inglés.
- Añade un único control Transcribir por mensaje, sin iniciar reproducción ni recuperar audio.
- Prueba renderizado incremental, cambios de conversación y reutilización de filas con fixtures de Chromium.

La detección en WhatsApp Web real requiere validación.

## Sin publicar — PR-01

- Base de extensión Chromium Manifest V3 con TypeScript y WXT.
- Instalaciones reproducibles con `package-lock.json` y `npm ci`.
- CI con Node.js 22 y checkout compatible con repositorios SHA-256.
- Pruebas unitarias de fuentes de audio y validación del manifiesto generado y prueba de carga en Chromium.
- Documentación inicial de instalación, privacidad y licencias.

Aún no se leen ni transcriben notas de voz. No se ha publicado una versión.
