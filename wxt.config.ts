import { defineConfig } from 'wxt';

export default defineConfig({
  srcDir: 'src',
  manifest: {
    name: 'WA Transcriber',
    description: 'Transcripción local de audios de WhatsApp Web. Sin API externa.',
    version: '0.1.0',
    permissions: ['storage'],
    host_permissions: ['https://web.whatsapp.com/*'],
    action: { default_title: 'WA Transcriber' },
    content_security_policy: { extension_pages: "script-src 'self' 'wasm-unsafe-eval'; object-src 'self'; worker-src 'self'; connect-src 'self' https://huggingface.co https://cas-bridge.xethub.hf.co https://us.aws.cdn.hf.co" },
  },
});
