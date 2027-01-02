import { observeVoiceNotes } from '../lib/voice-notes';

export default defineContentScript({
  matches: ['https://web.whatsapp.com/*'],
  runAt: 'document_idle',
  main(ctx) {
    ctx.onInvalidated(observeVoiceNotes(document));
  },
});
