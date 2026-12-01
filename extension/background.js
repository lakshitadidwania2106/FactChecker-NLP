// SachCheck extension: service worker.
// Talks to the local SachCheck engine, captures and crops the visible tab, and plays read-aloud audio.

const DEFAULTS = {
  engine: "http://127.0.0.1:8010",
  site: "http://localhost:3001",
  lang: "auto", // "auto" = answer in the language the text was written in
  simple: true,
  bubble: true, // show a small Check button next to selected text
};

const settings = async () => ({ ...DEFAULTS, ...(await chrome.storage.sync.get(Object.keys(DEFAULTS))) });
const runs = new Map(); // tabId -> AbortController

/** fetch() to the engine; the header skips ngrok's warning page if the engine is tunnelled. */
const engineFetch = (s, path, init = {}) =>
  fetch(`${s.engine.replace(/\/$/, "")}${path}`, { ...init, headers: { ...(init.headers || {}), "ngrok-skip-browser-warning": "1" } });

// ---------- context menus + shortcuts ----------

chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({ id: "sc-text", title: "Check “%s” with SachCheck", contexts: ["selection"] });
    chrome.contextMenus.create({ id: "sc-image", title: "Check this image with SachCheck", contexts: ["image"] });
    chrome.contextMenus.create({ id: "sc-area", title: "Select part of the page to check", contexts: ["page", "frame", "link"] });
  });
});

chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  if (!tab?.id) return;
  if (info.menuItemId === "sc-text" && info.selectionText) return checkText(tab.id, info.selectionText);
  if (info.menuItemId === "sc-image" && info.srcUrl) return checkImageUrl(tab.id, info.srcUrl);
  if (info.menuItemId === "sc-area") return startMode(tab.id, "area");
});

chrome.commands.onCommand.addListener(async (cmd, tab) => {
  tab = tab || (await chrome.tabs.query({ active: true, currentWindow: true }))[0];
  if (!tab?.id) return;
  if (cmd === "select-area") return startMode(tab.id, "area");
  if (cmd === "check-selection") {
    const text = await selectionIn(tab.id);
    return text ? checkText(tab.id, text) : startMode(tab.id, "text");
  }
});

/** The selected text in any frame of the tab (selections inside iframes count too). */
async function selectionIn(tabId) {
  try {
    const res = await chrome.scripting.executeScript({
      target: { tabId, allFrames: true },
      func: () => String(getSelection() || "").trim(),
    });
    return res.map((r) => r.result).find((t) => t && t.length > 1) || "";
  } catch {
    return "";
  }
}

// ---------- talking to the page ----------

/** Make sure our content script is in the tab (tabs opened before install don't have it yet). */
async function ensureContent(tabId) {
  try {
    const pong = await chrome.tabs.sendMessage(tabId, { sc: "ping" }, { frameId: 0 });
    if (pong === "pong") return true;
  } catch {}
  try {
    await chrome.scripting.executeScript({ target: { tabId }, files: ["strings.js", "content.js"] });
    return true;
  } catch {
    return false; // chrome:// pages, the Web Store, PDFs in the built-in viewer…
  }
}

const toTab = (tabId, msg) => chrome.tabs.sendMessage(tabId, msg, { frameId: 0 }).catch(() => {});

async function startMode(tabId, mode) {
  if (!(await ensureContent(tabId))) return { ok: false, error: "SachCheck can't run on this page (browser pages and the Web Store are blocked)." };
  await toTab(tabId, { sc: "mode", mode });
  return { ok: true };
}

// ---------- running a check ----------

async function checkText(tabId, text) {
  text = text.replace(/\s+/g, " ").trim().slice(0, 5000);
  if (!(await ensureContent(tabId))) return;
  const fd = new FormData();
  fd.append("text", text);
  run(tabId, fd, { type: "text", text });
}

async function checkImageUrl(tabId, url) {
  if (!(await ensureContent(tabId))) return;
  try {
    const blob = await (await fetch(url)).blob();
    const png = await normaliseImage(blob);
    await runImage(tabId, png);
  } catch {
    toTab(tabId, { sc: "start", input: { type: "image" } });
    toTab(tabId, { sc: "event", ev: "error", data: { message: "We couldn't load that image. Try “Select part of the page” instead." } });
  }
}

async function runImage(tabId, blob) {
  const preview = await blobToDataURL(blob);
  const fd = new FormData();
  fd.append("file", blob, "selection.png");
  run(tabId, fd, { type: "image", preview });
}

async function run(tabId, fd, input) {
  runs.get(tabId)?.abort();
  const ctrl = new AbortController();
  runs.set(tabId, ctrl);
  const s = await settings();
  fd.append("lang", s.lang);
  fd.append("simple", String(s.simple));
  toTab(tabId, { sc: "start", input, prefs: { lang: s.lang, simple: s.simple }, site: s.site });

  const send = (ev, data) => toTab(tabId, { sc: "event", ev, data });
  let res;
  try {
    res = await engineFetch(s, "/v1/check", { method: "POST", body: fd, signal: ctrl.signal });
  } catch (e) {
    if (e.name !== "AbortError") send("error", { message: "The SachCheck engine isn't reachable. Start it on this computer and try again.", code: "offline" });
    return;
  }
  if (!res.ok) {
    let msg = "";
    try {
      msg = (await res.json()).detail;
    } catch {}
    return send("error", { message: msg || "The check couldn't start. Please try again." });
  }
  try {
    const reader = res.body.getReader();
    const dec = new TextDecoder();
    let buf = "";
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      buf += dec.decode(value, { stream: true });
      let i;
      while ((i = buf.indexOf("\n\n")) >= 0) {
        const chunk = buf.slice(0, i);
        buf = buf.slice(i + 2);
        let ev = "message";
        let data = "";
        for (const line of chunk.split("\n")) {
          if (line.startsWith("event:")) ev = line.slice(6).trim();
          else if (line.startsWith("data:")) data += line.slice(5).trim();
        }
        if (data) send(ev, JSON.parse(data));
      }
    }
  } catch (e) {
    if (e.name !== "AbortError") send("error", { message: "The connection to the engine dropped. Please try again." });
  } finally {
    if (runs.get(tabId) === ctrl) runs.delete(tabId);
  }
}

// ---------- screenshots ----------

/** Capture what's visible, cut out the rectangle the user drew (CSS px), upscale small crops so OCR reads them. */
async function cropVisible(windowId, rect, viewW) {
  const shot = await chrome.tabs.captureVisibleTab(windowId, { format: "png" });
  const bmp = await createImageBitmap(await (await fetch(shot)).blob());
  const k = bmp.width / viewW; // device pixels per CSS pixel (handles zoom + retina)
  const sx = Math.max(0, Math.round(rect.x * k));
  const sy = Math.max(0, Math.round(rect.y * k));
  const sw = Math.min(bmp.width - sx, Math.round(rect.w * k));
  const sh = Math.min(bmp.height - sy, Math.round(rect.h * k));
  const up = sw < 900 ? Math.min(3, 900 / sw) : 1;
  const canvas = new OffscreenCanvas(Math.round(sw * up), Math.round(sh * up));
  const ctx = canvas.getContext("2d");
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(bmp, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height);
  return canvas.convertToBlob({ type: "image/png" });
}

/** Re-encode any web image (webp, avif, svg…) as PNG for the OCR. */
async function normaliseImage(blob) {
  const bmp = await createImageBitmap(blob);
  const up = bmp.width < 900 ? Math.min(3, 900 / bmp.width) : 1;
  const canvas = new OffscreenCanvas(Math.round(bmp.width * up), Math.round(bmp.height * up));
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(bmp, 0, 0, canvas.width, canvas.height);
  return canvas.convertToBlob({ type: "image/png" });
}

async function blobToDataURL(blob) {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return `data:${blob.type || "image/png"};base64,${btoa(bin)}`;
}

// ---------- read aloud (an offscreen page plays the audio, so page CSP can't block it) ----------

async function ensureOffscreen() {
  if (await chrome.offscreen.hasDocument()) return;
  await chrome.offscreen.createDocument({ url: "offscreen.html", reasons: ["AUDIO_PLAYBACK"], justification: "Read the fact-check answer aloud" });
}

async function speak(tabId, text, lang) {
  const s = await settings();
  const r = await engineFetch(s, "/v1/tts", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text, lang }) });
  if (!r.ok) {
    let msg = "Read-aloud is unavailable right now.";
    try {
      msg = (await r.json()).detail || msg;
    } catch {}
    throw new Error(msg);
  }
  const url = await blobToDataURL(await r.blob());
  await ensureOffscreen();
  chrome.runtime.sendMessage({ target: "offscreen", cmd: "play", url, tabId });
}

// ---------- messages from the page, popup and offscreen doc ----------

chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  const tabId = sender.tab?.id;
  (async () => {
    switch (msg.sc) {
      case "check-text":
        await checkText(tabId, msg.text);
        return { ok: true };
      case "check-area": {
        try {
          const blob = await cropVisible(sender.tab.windowId, msg.rect, msg.viewW);
          await runImage(tabId, blob);
          return { ok: true };
        } catch {
          toTab(tabId, { sc: "start", input: { type: "image" } });
          toTab(tabId, { sc: "event", ev: "error", data: { message: "We couldn't capture that part of the page. Please try again." } });
          return { ok: false };
        }
      }
      case "cancel":
        runs.get(tabId)?.abort();
        runs.delete(tabId);
        return { ok: true };
      case "rerender": {
        const s = await settings();
        const r = await engineFetch(s, `/v1/results/${msg.id}?lang=${msg.lang}&simple=${msg.simple}`);
        const j = await r.json();
        return r.ok ? { ok: true, result: j } : { ok: false, error: j.detail };
      }
      case "save-prefs":
        await chrome.storage.sync.set(msg.prefs);
        return { ok: true };
      case "tts":
        try {
          await speak(tabId, msg.text, msg.lang);
          return { ok: true };
        } catch (e) {
          return { ok: false, error: e.message };
        }
      case "tts-stop":
        if (await chrome.offscreen.hasDocument()) chrome.runtime.sendMessage({ target: "offscreen", cmd: "stop" });
        return { ok: true };
      case "tts-ended":
        if (msg.tabId) toTab(msg.tabId, { sc: "tts-ended" });
        return { ok: true };
      case "open":
        chrome.tabs.create({ url: msg.url, index: (sender.tab?.index ?? 0) + 1 });
        return { ok: true };
      case "popup-mode": {
        const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
        if (!tab?.id) return { ok: false, error: "No page is open." };
        if (msg.mode === "text") {
          const text = await selectionIn(tab.id);
          if (text) {
            await checkText(tab.id, text);
            return { ok: true };
          }
        }
        return startMode(tab.id, msg.mode);
      }
      case "health": {
        const s = await settings();
        try {
          const r = await engineFetch(s, "/v1/health", { signal: AbortSignal.timeout(2500) });
          return { ok: r.ok, ...(await r.json()) };
        } catch {
          return { ok: false };
        }
      }
      default:
        return undefined;
    }
  })().then(reply, (e) => reply({ ok: false, error: String(e?.message || e) }));
  return true;
});
