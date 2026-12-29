# Arquitectura de WA Transcriber

## Objetivo

Extensión Chrome/Edge Manifest V3 que transcribe notas de voz de WhatsApp Web en el propio navegador, sin enviar audio a servicios de terceros.

## Capas

1. **WhatsApp UI:** detectar mensajes de voz e incorporar controles sin alterar los mensajes originales.
2. **AudioSource:** interfaz para consultar fuentes de audio. Primero se evaluará Cache Storage; los mecanismos internos y la captura controlada serán alternativas opcionales.
3. **Decodificador:** transformar Ogg/Opus a PCM mono de 16 kHz. Se debe validar el soporte del códec en Chrome.
4. **Inferencia:** Whisper mediante Transformers.js/ONNX en un documento offscreen y WebGPU/WASM.
5. **Persistencia:** caché local de transcripciones por identidad de mensaje y hash del archivo; borrado explícito.

## Privacidad

- Solo solicitar permisos necesarios para el funcionamiento.
- No integrar API de transcripción externa, telemetría ni claves.
- No registrar contenidos, identificadores de mensajes ni números telefónicos en la consola.
- Validar todo mensaje entre contextos; prevenir salida involuntaria de datos de la página.
- No automatizar lectura, reproducción ni envío de mensajes en PR-01.

## Criterios de aceptación antes de integrar captura real

- Confirmar en WhatsApp Web actual que el mensaje correcto se asocia con sus bytes.
- Comprobar mensajes recibidos, enviados, recientes, antiguos y ausentes de caché.
- Verificar que no se genera audio audible ni recibos de reproducción inesperados.
- Evitar depender de selectores frágiles sin pruebas.
- No copiar código de referencia sin preservar licencias y atribuciones MIT.
