# WA Transcriber

Extensión de Chrome para transcribir notas de voz de WhatsApp Web mediante IA local, sin servidores de transcripción ni claves API.

## Estado

PR-05 (candidato): transcripción local de archivos Ogg/Opus descargados manualmente, en una pestaña de la extensión independiente de WhatsApp. PR-04 confirmó lectura manual en Chrome real; recuperación directa no disponible y PR-03 bloqueado. No se lee otro mensaje ni se reproduce, descarga o modifica automáticamente una nota.

Desde el popup, abre **Abrir transcriptor local**. Elige Whisper Small (recomendado para español, descarga inicial ~252 MB), Base (~80 MB) o Tiny (~44 MB, menor precisión). Small tarda más y requiere más memoria; Base puede ser útil en equipos limitados. Pulsa Descargar modelo; se verifican los archivos fijados por SHA-256 y solo se reutilizan desde la caché propia. Luego elige el archivo local y pulsa Transcribir localmente. Español es el idioma preseleccionado; también puedes elegir detección automática o inglés. Revisa el texto, especialmente nombres y cifras; no se garantiza exactitud. El motor usa WebGPU cuando está disponible, WASM en caso contrario. No necesita API, cuenta ni servicio de transcripción. No asocia el resultado a ninguna nota ni conserva el contenido tras cerrar la pestaña.

## Desarrollo

Requiere Node.js 22 y npm. El valor ONNXRUNTIME_NODE_INSTALL=skip evita la descarga de binarios nativos CUDA que no se utilizan en Chrome (en PowerShell: `$env:ONNXRUNTIME_NODE_INSTALL="skip"; npm ci`). El WASM y JavaScript se empaquetan localmente.

```sh
ONNXRUNTIME_NODE_INSTALL=skip npm ci
npm run check
```

`check` verifica TypeScript, pruebas unitarias, compilación Chromium y el manifiesto MV3 generado. Las dependencias quedan fijadas en `package-lock.json`. CI también carga la extensión en un perfil de Chromium vacío y comprueba su popup (`npx playwright install chromium` y `npm run test:browser`).

## Instalar la compilación de desarrollo en Chrome

1. Ejecuta `npm run build`.
2. Abre `chrome://extensions` y activa el modo de desarrollador.
3. Selecciona **Cargar descomprimida** y elige `.output/chrome-mv3`.

El popup conserva la comprobación manual de PR-04 y abre la pestaña local del motor. PR-05 requiere validación del usuario con sus propios audios. Firefox y otros navegadores se validarán en etapas posteriores.

Consulta [arquitectura y privacidad](docs/ARCHITECTURE.md), [cambios](CHANGELOG.md) y [atribuciones](NOTICE.md).
