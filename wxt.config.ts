import { defineConfig } from 'wxt';

export default defineConfig({
  srcDir: 'src',
  manifest: {
    name: 'WA Transcriber',
    description: 'Verificación local de audio y prueba independiente de reconocimiento en línea con consentimiento explícito.',
    version: '0.1.0',
    permissions: ['storage'],
    host_permissions: ['https://web.whatsapp.com/*'],
    action: { default_title: 'WA Transcriber' },
  },
});
