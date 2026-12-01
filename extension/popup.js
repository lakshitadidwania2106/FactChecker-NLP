// SachCheck toolbar popup: start a selection mode on the current page and set answer preferences.
const DEFAULTS = { lang: "auto", simple: true, bubble: true, site: "http://localhost:3001", engine: "http://127.0.0.1:8010" };
const STR = globalThis.SC_STRINGS || {};
const $ = (id) => document.getElementById(id);

function localise(lang) {
  const t = (s) => STR[lang]?.[s] || s;
  document.documentElement.lang = lang;
  document.querySelectorAll("[data-t]").forEach((e) => (e.textContent = t(e.dataset.t)));
  return t;
}

async function main() {
  const p = { ...DEFAULTS, ...(await chrome.storage.sync.get(Object.keys(DEFAULTS))) };
  const uiLang = () => (p.lang !== "auto" ? p.lang : (navigator.language || "en").slice(0, 2));
  let t = localise(uiLang());

  $("lang").value = p.lang;
  $("bubble").checked = p.bubble;
  const paintSeg = () => $("simple").querySelectorAll("button").forEach((b) => b.classList.toggle("on", (b.dataset.v === "1") === p.simple));
  paintSeg();

  $("lang").onchange = async (e) => {
    p.lang = e.target.value;
    await chrome.storage.sync.set({ lang: p.lang });
    t = localise(uiLang());
    health();
  };
  $("simple").onclick = async (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    p.simple = b.dataset.v === "1";
    paintSeg();
    await chrome.storage.sync.set({ simple: p.simple });
  };
  $("site-url").value = p.site;
  $("engine-url").value = p.engine;
  const saveUrl = (key, input, fallback) => async () => {
    const v = input.value.trim().replace(/\/$/, "") || fallback;
    if (!/^https?:\/\//.test(v)) return input.classList.add("bad");
    input.value = p[key] = v;
    await chrome.storage.sync.set({ [key]: v });
    if (key === "engine") health();
  };
  $("site-url").onchange = saveUrl("site", $("site-url"), DEFAULTS.site);
  $("engine-url").onchange = saveUrl("engine", $("engine-url"), DEFAULTS.engine);
  $("bubble").onchange = (e) => chrome.storage.sync.set({ bubble: e.target.checked });
  $("site").onclick = (e) => {
    e.preventDefault();
    chrome.tabs.create({ url: p.site });
    window.close();
  };

  const start = async (mode) => {
    const res = await chrome.runtime.sendMessage({ sc: "popup-mode", mode });
    if (res?.ok) return window.close();
    $("err").hidden = false;
    $("err").textContent = t(res?.error || "Something went wrong. Please try again.");
  };
  $("text").onclick = () => start("text");
  $("area").onclick = () => start("area");

  // show the shortcuts the user actually has
  try {
    for (const c of await chrome.commands.getAll()) {
      if (c.name === "check-selection") $("k-text").textContent = c.shortcut || "—";
      if (c.name === "select-area") $("k-area").textContent = c.shortcut || "—";
    }
  } catch {}

  async function health() {
    const h = await chrome.runtime.sendMessage({ sc: "health" });
    const s = $("status");
    s.className = `status ${h?.ok && h.ready ? "ok" : "off"}`;
    s.querySelector("b").textContent = h?.ok && h.ready ? t("Ready") : t("Engine offline");
    s.title = h?.ok ? `${h.index_size} · Tavily ${h.tavily ? "✓" : "✗"} · Sarvam ${h.sarvam ? "✓" : "✗"}` : p.engine;
  }
  health();
}
main();
