# WA Transcriber

Extensión de Chrome para transcribir notas de voz de WhatsApp Web mediante IA local, sin servidores de transcripción ni claves API.

## Estado

PR-03 (en pruebas): detección local y comprobación de audio disponible en la caché de WhatsApp Web, únicamente al pulsar Transcribir. El usuario confirmó la detección y el botón de PR-02 en WhatsApp Web real; la recuperación de PR-03 aún requiere prueba manual. No reproduce ni transcribe el audio, ni descarga archivos.

## Desarrollo

Requiere Node.js 22 y npm.

```sh
npm ci
npm run check
```

`check` verifica TypeScript, pruebas unitarias, compilación Chromium y el manifiesto MV3 generado. Las dependencias quedan fijadas en `package-lock.json`. CI también carga la extensión en un perfil de Chromium vacío y comprueba su popup (`npx playwright install chromium` y `npm run test:browser`).

## Instalar la compilación de desarrollo en Chrome

1. Ejecuta `npm run build`.
2. Abre `chrome://extensions` y activa el modo de desarrollador.
3. Selecciona **Cargar descomprimida** y elige `.output/chrome-mv3`.

El popup informa del estado de la detección y del motor. Esta etapa no incluye transcripción. Firefox y otros navegadores se validarán en etapas posteriores.

Consulta [arquitectura y privacidad](docs/ARCHITECTURE.md), [cambios](CHANGELOG.md) y [atribuciones](NOTICE.md).
