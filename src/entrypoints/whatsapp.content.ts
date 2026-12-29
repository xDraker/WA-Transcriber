export default defineContentScript({
  matches: ['https://web.whatsapp.com/*'],
  runAt: 'document_idle',
  main() {
    // PR-01 does not inspect messages, audio or personal data.
    // Subsequent PRs will integrate the audio discovery layer here.
  },
});
