export default defineBackground(() => {
  // Base Manifest V3. No network calls, API keys or third-party endpoints.
  chrome.runtime.onInstalled.addListener(() => {
    console.info('[WA Transcriber] Extension initialized');
  });
});
