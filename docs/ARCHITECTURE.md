# Arquitectura de WA Transcriber

## Objetivo

Extensión Chrome/Edge Manifest V3 que transcribe notas de voz de WhatsApp Web en el propio navegador, sin enviar audio a servicios de terceros.

## Capas

1. **WhatsApp UI:** detectar mensajes de voz e incorporar controles sin alterar los mensajes originales.
2. **AudioSource:** interfaz para consultar fuentes de audio. PR-03 comprueba Cache Storage mediante el registro exacto de IndexedDB; los mecanismos internos y la captura controlada serán alternativas opcionales.
3. **Decodificador:** transformar Ogg/Opus a PCM mono de 16 kHz. Se debe validar el soporte del códec en Chrome.
4. **Inferencia:** Whisper mediante Transformers.js/ONNX en un documento offscreen y WebGPU/WASM.
5. **Persistencia:** caché local de transcripciones por identidad de mensaje y hash del archivo; borrado explícito.

## Privacidad

- Solo solicitar permisos necesarios para el funcionamiento.
- No integrar API de transcripción externa, telemetría ni claves.
- No registrar contenidos, identificadores de mensajes ni números telefónicos en la consola.
- Validar todo mensaje entre contextos; prevenir salida involuntaria de datos de la página.
- No automatizar lectura, reproducción ni envío de mensajes en PR-01.

## PR-03 — Lectura de caché de voz (experimental)

- Solo tras pulsar el botón en una nota detectada. No se abre otro chat ni se leen textos.
- Esquema observado por Aero Wang en wa-voice-transcriber: `model-storage/message`, `filehash`, caché `lru-media-array-buffer-cache`. Se asume compatible hasta prueba manual.
- El identificador completo consulta su clave exacta. Para un ID corto: primero clave exacta. Según el diagnóstico de esquema del propietario, cuando el almacén tiene keyPath id y los índices internalId o rowId tienen su keyPath homónimo, son únicos y no multiEntry, se consulta exclusivamente la coincidencia exacta del ID corto (sin coerción del tipo). Se verifica la clave primaria devuelta antes de leer el registro; un desajuste se rechaza. Si el índice no es compatible o no tiene coincidencia, el cursor exclusivamente de claves conserva el límite 5000 y 5 segundos. Si hay ambigüedad, no se completa el recorrido o cambia el esquema, no se recupera nada. No se hacen búsquedas automáticas ni se guardan IDs. Si la recuperación falla, Detalles técnicos muestra solo categorías del intento: forma y rango de longitud del ID DOM, clave primaria, resultados exactos de ambos índices, consulta limitada y caché. No expone valores, identificadores, hashes ni registros; no genera consultas adicionales. Solo se usa una clave serializada de la fila propietaria inmediata cuando es exactamente equivalente al ID corto seleccionado, sin otro propietario ni reproductor independiente; las citas no relacionadas siguen excluidas.
- `indexedDB.databases()` y aborto de upgrade evitan crear bases ausentes; transacción readonly. `caches.match` no crea cachés ni solicita URLs.
- SHA-256 base64 del archivo, encabezado Ogg/Opus y límite 32 MiB; no decodifica ni reproduce. El buffer permanece en memoria solo durante la comprobación. No se guarda, transmite, ni se integra aún el reconocedor.
- Mensajes antiguos y enviados pueden faltar en caché; no se confunde ausencia con error de identidad. La descarga/reproducción nativa no se activa automáticamente.
- Las pruebas usan datos sintéticos, no información real; comprueban lectura exacta, ambas formas de ID, ambigüedad, corrupción, ausencia, formato y límite sin tráfico/reproducción.

## Criterios de aceptación antes de integrar captura real

- Confirmar en WhatsApp Web actual que el mensaje correcto se asocia con sus bytes.
- Comprobar mensajes recibidos, enviados, recientes, antiguos y ausentes de caché.
- Verificar que no se genera audio audible ni recibos de reproducción inesperados.
- Evitar depender de selectores frágiles sin pruebas.
- No copiar código de referencia sin preservar licencias y atribuciones MIT.
