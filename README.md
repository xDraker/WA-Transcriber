# WA Transcriber

Objetivo principal: extensión de Chrome para transcribir notas de voz de WhatsApp Web mediante IA local, sin servidores de transcripción ni claves API. Esta rama añade solo una investigación externa separada y bloqueada para fusión.

## Estado

PR-04 (experimental, independiente de PR-03): detección y botón confirmados por el propietario. Al pulsar Transcribir, comprueba únicamente un audio Ogg/Opus ya vinculado de forma inequívoca al reproductor de la nota, si existe como blob local. Si no está disponible, ofrece elegir un archivo de audio manual desde el popup, sin asociarlo a un mensaje. Todavía no hay motor, no reproduce ni descarga audios. La recuperación requiere validación real.

## Prueba separada de Web Speech API (rama experimental)

**No es el motor local, no se considera operativa y no debe fusionarse todavía.** El propietario pidió evaluar una opción en línea sin claves de API propias. Desde el popup se abre una página independiente cuyo aviso explica que Chrome puede enviar el audio elegido a su servicio de reconocimiento. Solo se acepta un archivo manual Ogg/Opus (12 MB, 2 minutos), con consentimiento explícito para cada intento. No se vincula a ninguna nota de WhatsApp. Se exige Chromium/Chrome de escritorio 135+ y un iframe con política que prohíbe el micrófono, verificada nuevamente antes de iniciar. Se pasa exclusivamente la pista de audio creada a partir del archivo; no hay llamada sin pista, acceso al micrófono, reproducción a altavoces, cambio de recibos, envío al chat, persistencia ni reintento automático.

Documentación oficial: [Chrome 135 · MediaStreamTrack](https://developer.chrome.com/release-notes/135), [Chromium · motor de reconocimiento en red](https://chromium.googlesource.com/chromium/src/%2B/refs/heads/main/content/browser/speech/network_speech_recognition_engine_impl.cc), [Web Speech API · especificación](https://webaudio.github.io/web-speech-api/). La prueba en línea puede enviar audio a Google; no se garantiza cuota, disponibilidad ni retención. El modo local del proyecto sigue independiente.

**Resultado del ensayo real:** Chromium Headless 143.0.7499.0, entrada compilada servida por loopback (ese binario no cargó extensiones), pista exclusiva y micrófono bloqueado (política false, permiso denied); el servicio devolvió `network` y no hubo transcripción. Se descargó Chrome oficial 159.0.8154.112 para ampliar la prueba, pero el entorno impidió arrancarlo (socket UNIX de process singleton no permitido); no se probó su servicio ni se envió audio en ese intento. No se afirma que Google Chrome normal tampoco funcione. La prueba offline simula el resultado y verifica los controles, no la precisión ni la disponibilidad del proveedor.

Para reproducir voluntariamente el ensayo con voz artificial y sin archivos personales, compilar y ejecutar:

```sh
node scripts/probe-chrome-speech.mjs --online-synthetic
```

El flag permite potencial transmisión **solo de la muestra sintética incluida**. La prueba en línea no se ejecuta en el CI normal ni en main. Solo la rama de investigación `research/chrome-speech-opt-in` ejecuta un job aparte con Google Chrome oficial, cuya conclusión no se oculta si el servicio falla. El fixture fue generado localmente con eSpeak NG (`es-419`, 130 palabras/min), la frase «Esta es una prueba sintética de reconocimiento de voz. Santiago de Chile.» y FFmpeg/libopus a 24 kbit/s. No hay voz de una persona real.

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

El popup informa del estado de la detección y del motor. La funcionalidad base sigue sin transcripción; la rama de investigación en línea no constituye una transcripción funcional comprobada. Firefox y otros navegadores se validarán en etapas posteriores.

Consulta [arquitectura y privacidad](docs/ARCHITECTURE.md), [cambios](CHANGELOG.md) y [atribuciones](NOTICE.md).
