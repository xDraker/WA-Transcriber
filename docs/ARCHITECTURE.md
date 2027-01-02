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
- No integrar API de transcripción externa, telemetría ni claves.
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
