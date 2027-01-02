# Arquitectura de WA Transcriber

## Objetivo

Extensión Chrome/Edge Manifest V3 que transcribe notas de voz de WhatsApp Web en el propio navegador, sin enviar audio a servicios de terceros.

## Capas

1. **WhatsApp UI:** detectar mensajes de voz e incorporar controles sin alterar los mensajes originales.
2. **AudioSource:** interfaz para consultar fuentes de audio. PR-03 de Cache Storage sigue bloqueado. PR-04 comprueba el blob ya vinculado al reproductor seleccionado o, por separado, el archivo elegido manualmente. No se automatizan descargas ni reproducción.
3. **Decodificador:** transformar Ogg/Opus a PCM mono de 16 kHz. Se debe validar el soporte del códec en Chrome.
4. **Inferencia:** Whisper mediante Transformers.js/ONNX en un Worker dedicado de una pestaña propia, WebGPU/WASM, sin permiso offscreen.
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

## PR-05 — Motor local de archivo manual

- Pestaña de la extensión, separada del chat; recibe archivo Ogg/Opus elegido por el propietario, límite 32 MiB y 20 minutos (validación previa de páginas Ogg y granule position). OfflineAudioContext decodifica/resamplea a PCM mono de 16 kHz; no reproduce.
- Descarga de modelo explícita antes de la inferencia. Solo siete recursos fijados por revisión y SHA-256 (Small 251.85 MB, Base 79.7 MB, Tiny 43.6 MB), desde Hugging Face con credenciales omitidas y orígenes CDN exactos verificados. La extensión no usa APIs de inferencia. Los archivos corruptos se descartan y requieren nueva descarga.
- Inferencia en Worker separado, sin conexión HTTP: el adaptador de Transformer.js sirve exclusivamente URLs de la revisión fijada desde caché verificada; se rechaza cualquier URL arbitraria, método de escritura o falta de recurso. ORT solo puede cargar el runtime empaquetado `/ort/`. CSP Manifest V3 limita código a local y WASM, sin unsafe-eval, sin permisos nuevos de host. No se guarda el audio, nombre o transcripción. La caché contiene solo datos del modelo.
- Whisper Small es el modelo recomendado y Español el idioma predeterminado. Base y Tiny permanecen disponibles. Se intenta WebGPU si hay adaptador, luego WASM. Detecta idioma desde los logits del primer token Whisper porque Transformers.js 4.4.0, sin idioma explícito, usa inglés. Se permite elegir Español, Inglés o detección automática (sin persistir la preferencia). El texto se presenta en la pestaña, nunca asociado a un mensaje.
- Cancelar aborta la descarga o termina el Worker; si se cancela durante decodificación, se descarta su salida (Web Audio no ofrece aborto de decodeAudioData). Al terminar o cerrar pestaña se libera el Worker; no se conserva PCM/transcripción.
- Prueba local Chromium con modelo Base q8 y archivos verificados, voz sintética latinoamericana eSpeak-NG es-419 «Buenos días. El bus llega a las seis de la mañana.»: auto detecta es y explícito es, entrega «Buenos días, el bus llega a la seis de la mañana.»; pequeña diferencia de concordancia. Cold/warm con recarga y cero tráfico externo de inferencia, cancelación real del Worker y reintento, WASM verificados. Tiny en la misma voz omitió numerosos términos («¡Pues de la mañana!»); otra frase corta («Hola. Buenos días. Gracias.») auto detectó en y devolvió «Thank you.»; con es explícito devolvió solo «Gracias.»; por ello Tiny se ofrece como opción ligera de menor precisión, no se garantiza calidad.
- CI realiza la prueba del modelo Base con voz sintética y perfil vacío, descarga simulada mediante archivos oficiales verificados (cache de CI), inferencia desconectada y recarga, cancelación y caché corrupta. La transcripción del audio real del propietario y WebGPU físico aún deben verificarse.

## Criterios de aceptación antes de integrar captura real

- Confirmar en WhatsApp Web actual que el mensaje correcto se asocia con sus bytes.
- Comprobar mensajes recibidos, enviados, recientes, antiguos y ausentes de caché.
- Verificar que no se genera audio audible ni recibos de reproducción inesperados.
- Evitar depender de selectores frágiles sin pruebas.
- No copiar código de referencia sin preservar licencias y atribuciones MIT.

### Evaluación local de precisión (PR-05)
Con los mismos tres clips sintéticos eSpeak-NG 1.52 es-419: frase simple, frase de transporte con topónimos de Santiago y frase de trayecto con ruido rosa fijo de amplitud 0.015, a Opus 24 kbps. La métrica de error por palabras ignora mayúsculas, acentos y signos; normaliza 5/6 a cinco/seis. Es una comparación dirigida, no un corpus representativo de audio humano.

| Caso | Palabras de referencia | Base (errores) | Small (errores) |
|---|---:|---:|---:|
| Frase simple | 11 | 1 | 0 |
| Transporte / topónimos | 22 | 11 | 3 |
| Trayecto con ruido | 23 | 12 | 7 |
| Total | 56 | 24 | 10 |

El error agregado bajó de 42,9 % a 17,9 % (58,3 % menos errores); Small aún confunde nombres y algunas palabras. En la primera ejecución de CI con otro Chromium/CPU, Base tuvo 23 errores (1/12/10) y Small 11 (2/3/6), con los mismos 2 errores de Small en automático y Español; un clip corto empeoró, aunque los dos más difíciles y el agregado mejoraron. La salida no es idéntica entre runtimes. El gate compara la mejora agregada (al menos 25 %) y los clips difíciles, más paridad automático/explícito dentro de Small. En esta ejecución Chromium WASM, con cada Worker nuevo, Base tardó 7,8–9,1 s y Small 20,7–22,2 s por clip sin contar la descarga. No extrapolar estos tiempos a otros equipos. El modelo Small ocupa ~252 MB y puede requerir mucha más memoria al inferir. La UI muestra el tiempo transcurrido, permite cancelar y detiene una descarga sin progreso después de dos minutos. En la validación real se deben comprobar los nombres y cifras y la calidad en el equipo destinatario. No se procesaron grabaciones privadas en esta evaluación.

CI compara ambos modelos desde los mismos archivos sintéticos, idioma español explícito, con Small también en detección automática y recarga sin conexión. Los datos oficiales fijados por SHA-256 se sirven mediante un adaptador de fragmentos exclusivamente en las pruebas, para evitar que un mensaje de DevTools de más de 150 MB cierre el navegador; el código de producción no incorpora ese adaptador.
