// Plays read-aloud audio for the SachCheck extension (web pages' CSP can't block it here).
let audio = null;

chrome.runtime.onMessage.addListener((msg) => {
  if (msg.target !== "offscreen") return;
  if (msg.cmd === "stop" && audio) {
    audio.pause();
    audio = null;
  }
  if (msg.cmd === "play") {
    audio?.pause();
    audio = new Audio(msg.url);
    const done = () => chrome.runtime.sendMessage({ sc: "tts-ended", tabId: msg.tabId });
    audio.onended = done;
    audio.onerror = done;
    audio.play().catch(done);
  }
});
