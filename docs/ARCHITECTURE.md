# Arquitectura de WA Transcriber

## Objetivo

Extensión Chrome/Edge Manifest V3 que transcribe notas de voz de WhatsApp Web en el propio navegador, sin enviar audio a servicios de terceros.

## Capas

1. **WhatsApp UI:** detectar mensajes de voz e incorporar controles sin alterar los mensajes originales.
2. **AudioSource:** interfaz para consultar fuentes de audio. PR-03 de Cache Storage sigue bloqueado. PR-04 comprueba el blob ya vinculado al reproductor seleccionado o, por separado, el archivo elegido manualmente. No se automatizan descargas ni reproducción.
3. **Decodificador:** transformar Ogg/Opus a PCM mono de 16 kHz. Se debe validar el soporte del códec en Chrome.
4. **Inferencia:** Whisper mediante Transformers.js/ONNX en un documento offscreen y WebGPU/WASM.
5. **Persistencia:** caché local de transcripciones por identidad de mensaje y hash del archivo; borrado explícito.

## Privacidad

- Solo solicitar permisos necesarios para el funcionamiento.
- No integrar API de transcripción externa, telemetría ni claves en las rutas locales. La investigación aislada posterior permite probar el servicio del navegador únicamente por consentimiento explícito.
- No registrar contenidos, identificadores de mensajes ni números telefónicos en la consola.
- Validar todo mensaje entre contextos; prevenir salida involuntaria de datos de la página.
- No automatizar lectura, reproducción ni envío de mensajes en PR-01.

## PR-04 — Alternativa local (experimental)

PR-03 permanece en borrador: la prueba real del propietario indicó ID DOM corto (17–32), sin coincidencia de clave primaria ni índices internalId/rowId; límite de búsqueda alcanzado y caché no consultada. No se amplía ni se enumera íntegramente la base de mensajes. PR-04 parte directamente del PR-02 fusionado; no integra el código de PR-03.

- Una nota seleccionada debe conservar su ID DOM y una fila propia dentro del chat abierto. Se exige exactamente un elemento audio propio dentro de su reproductor detectado. No se aceptan elementos de citas, globales, fuera del reproductor, varias fuentes o srcObject.
- Solo se lee una URL blob ya declarada del mismo origen y compatible con currentSrc, si está presente. Se rechazan fuentes HTTP(S), data:, de otro origen, revocadas o ambiguas. Comprueba de nuevo la identidad y fuente después de leer; la lectura local tiene límite de 32 MiB y 5 s.
- Comprueba encabezado Ogg/Opus; no certifica checksum, decodificación completa ni autenticidad criptográfica. No se lee IndexedDB, no se descargan medios, no hay hooks de reproducción y no se alteran elementos nativos ni recibos. Los bytes no se persisten ni se transfieren.
- El popup ofrece una entrada manual explícita. El usuario elige su propio archivo local Ogg/Opus; se comprueba el encabezado y el límite, no se atribuye a ningún mensaje y no se renderiza un texto en el chat. Tras verificarlo se limpia la selección. La futura transcripción requerirá PR de motor.
- Si WhatsApp conserva el audio únicamente en un objeto no visible o en otro contexto, esta alternativa devuelve indisponible. No se reproduce ni fuerza la descarga. La disponibilidad real necesita validación por el propietario.
- Pruebas sintéticas con archivo Ogg/Opus generado: blob propio, remoto, otro origen, data:, ambiguo, revocado, inválido, fuera del reproductor, cita, horario y archivo manual; sin tráfico HTTP ni llamadas de reproducción/carga.

## Criterios de aceptación antes de integrar captura real

- Confirmar en WhatsApp Web actual que el mensaje correcto se asocia con sus bytes.
- Comprobar mensajes recibidos, enviados, recientes, antiguos y ausentes de caché.
- Verificar que no se genera audio audible ni recibos de reproducción inesperados.
- Evitar depender de selectores frágiles sin pruebas.
- No copiar código de referencia sin preservar licencias y atribuciones MIT.


## Investigación separada: reconocimiento externo de Chrome

Esta rama experimental, explícitamente opt-in, no cambia los requisitos del motor Whisper local ni la asociación automática bloqueada. El audio solo lo elige el usuario en una página propia de la extensión; no existe transferencia desde la página WhatsApp ni mensajería entre contenido y esta interfaz. La API de Chrome puede enviar el archivo al proveedor. Su eventual aprobación exigiría verificar el navegador objetivo, la política de privacidad y la autorización del usuario; no se debe invocar como fallback de la ruta local.

La página envolvente contiene un iframe con `allow="microphone 'none'; camera 'none'"`. El iframe exige que la política de micrófono sea false y que Permissions API devuelva denied; se vuelve a comprobar antes de arrancar. Una página del iframe abierta directamente se rechaza. Chrome/Chromium 135+ de escritorio es el mínimo, por soporte documentado de `SpeechRecognition.start(MediaStreamTrack)`. La reproducción del archivo se limita a un AudioContext conectado a MediaStreamAudioDestinationNode, no a los altavoces. La llamada acepta exactamente esa pista viva. No se llama `getUserMedia()`, ni `start()` sin argumentos. Se cancela y se elimina la pista y el contexto tras finalizar/error/cierre. No se reintenta, ni se utiliza otra fuente de audio. No se agregan permisos MV3 ni host permissions.

La prueba offline usa un reconocedor simulado, comprueba el consentimiento y la pista real de Web Audio, y bloquea HTTP(S). El ensayo voluntario con voz sintética verificó Chromium 143 y resultó en error `network`, sin transcripción. Se obtuvo Chrome oficial 159.0.8154.112, pero no arrancó en el entorno restringido (socket UNIX no permitido). Su servicio no fue probado localmente; el CI de la rama de investigación tendrá un job separado con el Chrome oficial disponible en el runner y la muestra sintética autorizada. Una respuesta vacía o error de red falla ese job, no se convierte en éxito. La ruta de Google Chrome de escritorio normal no quedó validada como funcional por esta prueba; la disponibilidad y políticas del navegador pueden diferir.
