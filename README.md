# WA Transcriber

Extensión de Chrome para transcribir notas de voz de WhatsApp Web mediante IA local, sin servidores de transcripción ni claves API.

## Estado

PR-02: detección local de notas de voz en el chat abierto y control Transcribir de prueba. No recupera, reproduce ni transcribe audios todavía. La detección se valida con una página de prueba; falta verificar WhatsApp Web real.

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
