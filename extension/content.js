// SachCheck extension: in-page UI.
// Select text (or crop part of the page) -> the check runs in the background -> a small orb in the corner
// shows progress; click it for the answer. Everything lives in a shadow root so page styles can't leak in or out.
(() => {
  // a reloaded extension re-injects this file: retire the old copy first
  try {
    window.__sachcheckTeardown?.();
  } catch {}

  const STR = globalThis.SC_STRINGS || {};
  let uiLang = "en";
  const t = (s, vars) => {
    let o = STR[uiLang]?.[s] || s;
    if (vars) for (const [k, v] of Object.entries(vars)) o = o.split(`{${k}}`).join(v);
    return o;
  };
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const send = async (msg) => {
    try {
      return await chrome.runtime.sendMessage(msg);
    } catch {
      return { ok: false, error: "SachCheck was updated. Reload this page to keep using it." };
    }
  };

  // ---------- data ----------
  const LANGS = [
    { code: "auto", native: "Same as the text" },
    { code: "en", native: "English" },
    { code: "hi", native: "हिन्दी" },
    { code: "mr", native: "मराठी" },
    { code: "ta", native: "தமிழ்" },
    { code: "te", native: "తెలుగు" },
    { code: "kn", native: "ಕನ್ನಡ" },
  ];
  const nativeOf = (c) => LANGS.find((l) => l.code === c)?.native || c;

  const P = (d) => `<svg class="i" viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
  const I = {
    check: P('<path d="M20 6 9 17l-5-5"/>'),
    x: P('<path d="M18 6 6 18M6 6l12 12"/>'),
    minus: P('<path d="M5 12h14"/>'),
    xCircle: P('<circle cx="12" cy="12" r="10"/><path d="m15 9-6 6M9 9l6 6"/>'),
    okCircle: P('<circle cx="12" cy="12" r="10"/><path d="m8.5 12.5 2.5 2.5 4.5-5"/>'),
    alert: P('<path d="m21.7 18-8-14a2 2 0 0 0-3.5 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.7-3"/><path d="M12 9v4M12 17h.01"/>'),
    help: P('<circle cx="12" cy="12" r="10"/><path d="M9.1 9a3 3 0 0 1 5.8 1c0 2-3 3-3 3M12 17h.01"/>'),
    globe: P('<circle cx="12" cy="12" r="10"/><path d="M2 12h20M12 2a15 15 0 0 1 4 10 15 15 0 0 1-4 10 15 15 0 0 1-4-10 15 15 0 0 1 4-10z"/>'),
    languages: P('<path d="m5 8 6 6M4 14l6-6 2-3M2 5h12M7 2h1M22 22l-5-10-5 10M14 18h6"/>'),
    scan: P('<path d="M3 7V5a2 2 0 0 1 2-2h2M17 3h2a2 2 0 0 1 2 2v2M21 17v2a2 2 0 0 1-2 2h-2M7 21H5a2 2 0 0 1-2-2v-2M7 8h8M7 12h10M7 16h6"/>'),
    ways: P('<circle cx="12" cy="4.5" r="2.5"/><circle cx="4.5" cy="12" r="2.5"/><circle cx="19.5" cy="12" r="2.5"/><circle cx="12" cy="19.5" r="2.5"/><path d="m10.2 6.3-3.9 3.9M13.8 6.3l3.9 3.9M6.3 13.8l3.9 3.9M17.7 13.8l-3.9 3.9"/>'),
    scale: P('<path d="m16 16 3-8 3 8c-.9.7-1.9 1-3 1s-2.1-.3-3-1ZM2 16l3-8 3 8c-.9.7-1.9 1-3 1s-2.1-.3-3-1ZM7 21h10M12 3v18M3 7h2c2 0 5-1 7-2 2 1 5 2 7 2h2"/>'),
    pen: P('<path d="M12 20h9M16.4 3.6a2.1 2.1 0 0 1 3 3L7.4 18.6a2 2 0 0 1-.9.5l-2.9.8.8-2.9a2 2 0 0 1 .5-.8z"/>'),
    file: P('<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h5M14 2v6h6M20 8v3"/><circle cx="17" cy="17" r="3"/><path d="m21 21-1.8-1.8"/>'),
    audio: P('<path d="M2 10v3M6 6v11M10 3v18M14 8v7M18 5v13M22 10v3"/>'),
    volume: P('<path d="M11 4.7a.7.7 0 0 0-1.2-.5L6.4 7.6a1.4 1.4 0 0 1-1 .4H3a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h2.4a1.4 1.4 0 0 1 1 .4l3.4 3.4a.7.7 0 0 0 1.2-.5zM16 9a5 5 0 0 1 0 6M19.4 18.4a9 9 0 0 0 0-12.8"/>'),
    stop: P('<rect x="6" y="6" width="12" height="12" rx="2.5"/>'),
    ext: P('<path d="M15 3h6v6M10 14 21 3M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/>'),
    crop: P('<path d="M6 2v14a2 2 0 0 0 2 2h14M18 22V8a2 2 0 0 0-2-2H2"/>'),
    text: P('<path d="M17 22h-1a4 4 0 0 1-4-4V6a4 4 0 0 1 4-4h1M7 22h1a4 4 0 0 0 4-4v-1M7 2h1a4 4 0 0 1 4 4v1"/>'),
    plug: P('<path d="M12 22v-5M9 8V2M15 8V2M18 8v5a4 4 0 0 1-4 4h-4a4 4 0 0 1-4-4V8z"/>'),
  };
  const LOGO = `<svg class="logo" viewBox="0 0 40 40" aria-hidden="true"><defs><radialGradient id="sc-lg" cx="30%" cy="25%" r="85%"><stop offset="0" stop-color="#ffc08f"/><stop offset=".45" stop-color="#ff6b1a"/><stop offset="1" stop-color="#c43c08"/></radialGradient></defs><path d="M20 3c9.4 0 17 6.6 17 15.2S29.4 33.4 20 33.4c-1.7 0-3.3-.2-4.9-.6L7 36.6l1.7-6.4C5.2 27.4 3 23 3 18.2 3 9.6 10.6 3 20 3Z" fill="url(#sc-lg)"/><path d="M12.5 18.6l5 5 10-10.4" fill="none" stroke="#fff" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round"/></svg>`;

  const STEPS = {
    read: { label: "Reading your file", icon: I.file },
    listen: { label: "Listening to the audio", icon: I.audio },
    detect: { label: "Detecting the language", icon: I.scan },
    translate: { label: "Translating to English", icon: I.languages },
    dataset: { label: "Comparing both ways", icon: I.ways },
    web: { label: "Checking trusted sources", icon: I.globe },
    verdict: { label: "Weighing the evidence", icon: I.scale },
    render: { label: "Writing your answer", icon: I.pen },
  };
  const CORE = ["detect", "translate", "dataset", "web", "verdict", "render"];
  const PIPES = { text: CORE, image: ["read", ...CORE], audio: ["read", "listen", ...CORE], video: ["read", "listen", ...CORE] };
  const VERDICTS = {
    FALSE: { label: "False", color: "#e0352b", icon: I.xCircle },
    MISLEADING: { label: "Misleading", color: "#e98a00", icon: I.alert },
    TRUE: { label: "True", color: "#14945f", icon: I.okCircle },
    UNVERIFIED: { label: "Not confirmed", color: "#8a8190", icon: I.help },
  };
  const KIND = { "fact-check": "Fact-check", news: "News", official: "Official" };

  /** Language from the script, so the panel speaks the reader's language before the engine answers. */
  const scriptLang = (s) => {
    s = s || "";
    if (/[஀-௿]/.test(s)) return "ta";
    if (/[ఀ-౿]/.test(s)) return "te";
    if (/[ಀ-೿]/.test(s)) return "kn";
    if (/[ऀ-ॿ]/.test(s)) return "hi";
    return "en";
  };
  const pageLang = () => {
    const l = (document.documentElement.lang || "").slice(0, 2).toLowerCase();
    return ["hi", "mr", "ta", "te", "kn"].includes(l) ? l : "en";
  };

  // ---------- prefs ----------
  const prefs = { lang: "auto", simple: true, bubble: true, site: "http://localhost:3001" };
  chrome.storage.sync.get(Object.keys(prefs)).then((v) => Object.assign(prefs, v)).catch(() => {});
  const onStorage = (ch) => {
    for (const k in ch) if (k in prefs) prefs[k] = ch[k].newValue ?? prefs[k];
  };
  chrome.storage.onChanged.addListener(onStorage);
  const baseLang = (fallback) => (prefs.lang !== "auto" ? prefs.lang : fallback || pageLang());

  // ---------- shadow host ----------
  let host = null;
  let layer = null;
  const el = (cls, html = "", tag = "div") => {
    const e = document.createElement(tag);
    e.className = cls;
    e.innerHTML = html;
    return e;
  };
  function mount() {
    if (!host) {
      host = document.createElement("sachcheck-ui");
      host.setAttribute("style", "all:initial;position:fixed;top:0;left:0;width:0;height:0;z-index:2147483647;");
      const root = host.attachShadow({ mode: "open" });
      root.innerHTML = `<style>${CSS}</style><div class="layer"></div>`;
      layer = root.querySelector(".layer");
      root.addEventListener("click", onClick);
      root.addEventListener("change", onChange);
      root.addEventListener("mousedown", (e) => e.target.closest?.(".bubble") && e.preventDefault()); // keep the page selection
    }
    if (!host.isConnected) document.documentElement.appendChild(host);
  }
  const $ = (sel) => layer?.querySelector(sel);

  // ---------- state ----------
  let job = null; // the check shown in the corner
  let speaking = false;
  let picking = false; // "select text" mode
  let area = null; // "select area" mode
  let bubbleText = "";
  let timer = null;

  // ---------- messages from the background ----------
  const onMessage = (msg, _sender, reply) => {
    if (msg.sc === "ping") {
      reply("pong");
      return;
    }
    if (msg.sc === "mode") msg.mode === "area" ? startArea() : startTextPick();
    else if (msg.sc === "start") onStart(msg);
    else if (msg.sc === "event") onEvent(msg.ev, msg.data);
    else if (msg.sc === "tts-ended") {
      speaking = false;
      renderPanel();
    }
  };
  chrome.runtime.onMessage.addListener(onMessage);

  function onStart(msg) {
    hideBubble();
    endPick();
    stopSpeaking();
    const input = msg.input || { type: "text" };
    const p = msg.prefs || prefs;
    job = { input, prefs: p, site: msg.site || prefs.site, inputType: input.type, stages: {}, startedAt: Date.now(), running: true, open: true };
    uiLang = p.lang !== "auto" ? p.lang : input.text ? scriptLang(input.text) : pageLang();
    mount();
    host.style.visibility = "";
    clearInterval(timer);
    timer = setInterval(tick, 100);
    render();
  }

  function onEvent(ev, d) {
    if (!job) return;
    switch (ev) {
      case "job":
        job.inputType = d.input_type;
        break;
      case "stage":
        job.stages[d.name] = { status: d.status, ms: d.ms };
        break;
      case "language":
        job.language = d;
        if (job.prefs.lang === "auto") uiLang = d.code;
        break;
      case "ocr":
        job.ocr = d.text;
        break;
      case "result":
        job.result = d;
        uiLang = d.display?.lang || uiLang;
        job.open = true;
        break;
      case "error":
        job.error = d.message;
        job.errorCode = d.code;
        job.running = false;
        break;
      case "done":
        job.running = false;
        break;
      default:
        return;
    }
    if (!job.running) clearInterval(timer);
    render();
  }

  // ---------- rendering ----------
  const order = () => PIPES[job.inputType] || PIPES.text;
  const stateOf = (s) => (job.stages[s]?.status === "done" ? "done" : job.stages[s]?.status === "start" ? "active" : "idle");
  const activeStep = () => order().find((s) => stateOf(s) === "active") || order().find((s) => stateOf(s) === "idle") || "render";

  function render() {
    renderFab();
    renderPanel();
  }

  function renderFab() {
    if (!job) {
      $(".fab")?.remove();
      $(".tip")?.remove();
      return;
    }
    mount();
    let fab = $(".fab");
    if (!fab) {
      fab = el(
        "fab",
        `<svg class="ring" viewBox="0 0 64 64" aria-hidden="true">
           <defs><linearGradient id="sc-rg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ffb27a"/><stop offset="1" stop-color="#d9480f"/></linearGradient></defs>
           <circle class="track" cx="32" cy="32" r="29" pathLength="100"/>
           <circle class="prog" cx="32" cy="32" r="29" pathLength="100"/>
           <circle class="comet" cx="32" cy="32" r="29" pathLength="100"/>
         </svg><span class="core"><span class="ico"></span></span>`,
        "button"
      );
      fab.dataset.act = "toggle";
      layer.appendChild(fab);
      layer.appendChild(el("tip glass"));
    }
    const steps = order();
    const done = steps.filter((s) => stateOf(s) === "done").length;
    const p = job.result ? 1 : job.error ? 0 : Math.max(0.04, done / steps.length);
    fab.querySelector(".prog").style.strokeDashoffset = String(100 - p * 100);
    const v = job.result ? VERDICTS[job.result.verdict] || VERDICTS.UNVERIFIED : null;
    fab.className = `fab ${job.running && !job.result ? "working" : ""} ${job.error ? "err" : ""} ${v ? "done" : ""}`;
    fab.style.setProperty("--vc", job.error ? "#8a8190" : v ? v.color : "#ff6b1a");
    fab.querySelector(".ico").innerHTML = job.error ? I.alert : v ? v.icon : STEPS[activeStep()].icon;
    const label = job.error ? t("Couldn’t check this") : v ? t(v.label) : t(STEPS[activeStep()].label);
    fab.setAttribute("aria-label", `SachCheck: ${label}`);
    fab.title = label;
    const tip = $(".tip");
    tip.textContent = label;
    tip.lang = uiLang;
    tip.classList.toggle("show", !job.open);
  }

  function renderPanel() {
    let panel = $(".panel");
    if (!job || !job.open) {
      if (panel && !panel.classList.contains("out")) {
        panel.classList.add("out");
        setTimeout(() => panel.remove(), 180);
      }
      return;
    }
    if (panel?.classList.contains("out")) {
      panel.remove();
      panel = null;
    }
    const scroll = panel?.scrollTop || 0;
    if (!panel) {
      panel = el("panel glass");
      panel.setAttribute("role", "dialog");
      layer.appendChild(panel);
    }
    panel.lang = uiLang;
    const view = job.error ? "err" : job.result ? "res" : `prog-${job.inputType}`;
    if (view.startsWith("prog") && panel.dataset.view === view) {
      // keep the ring alive: only swap the header/input and move the ring
      panel.querySelector(".hd").outerHTML = header();
      const inp = panel.querySelector(".input");
      const html = inputView();
      if (inp && html) inp.outerHTML = html;
      else if (!inp && html) panel.querySelector(".hd").insertAdjacentHTML("afterend", html);
    } else {
      panel.dataset.view = view;
      panel.innerHTML = header() + inputView() + (job.error ? errorView() : job.result ? resultView(job.result) : progressView());
    }
    if (view.startsWith("prog")) updateProgress(panel);
    panel.scrollTop = scroll;
    const img = panel.querySelector(".shot img");
    if (img) img.onerror = () => img.parentElement.remove(); // page CSP may block data: images
  }

  function header() {
    const lang = job.language ? `<span class="chip" title="${esc(t("Detected"))}">${I.languages}${esc(nativeOf(job.language.code))}</span>` : "";
    return `<div class="hd">
      <span class="brand">${LOGO}<b>Sach<span>Check</span></b></span>${lang}<span class="sp"></span>
      ${job.running && !job.result ? `<button class="ib" data-act="close" title="${esc(t("Stop checking"))}">${I.stop}</button>` : ""}
      <button class="ib" data-act="minimize" title="${esc(t("Minimise"))}">${I.minus}</button>
      <button class="ib" data-act="close" title="${esc(t("Close"))}">${I.x}</button>
    </div>`;
  }

  function inputView() {
    if (job.input.type === "image") {
      const shot = job.input.preview ? `<div class="shot"><img alt="" src="${esc(job.input.preview)}"></div>` : "";
      const ocr = job.ocr ? `<p class="eb">${esc(t("Text we read"))}</p><p class="quote clamp" dir="auto">${esc(job.ocr)}</p>` : "";
      return shot || ocr ? `<div class="input">${shot}${ocr}</div>` : "";
    }
    return job.input.text ? `<div class="input"><p class="quote clamp" dir="auto">“${esc(job.input.text)}”</p></div>` : "";
  }

  // circular progress like the website: one node per step around a living orb
  const RR = 44; // ring radius, % of the box
  function progressView() {
    const steps = order();
    const nodes = steps
      .map((s, i) => {
        const a = (-90 + (i * 360) / steps.length) * (Math.PI / 180);
        return `<span class="node" data-s="${s}" style="left:${50 + RR * Math.cos(a)}%;top:${50 + RR * Math.sin(a)}%;animation-delay:${i * 50}ms"></span>`;
      })
      .join("");
    return `<div class="prog-view">
      <div class="ringbox">
        <svg class="rsvg" viewBox="0 0 100 100" aria-hidden="true">
          <defs><linearGradient id="sc-rg2" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ffb27a"/><stop offset="1" stop-color="#d9480f"/></linearGradient></defs>
          <circle class="rtrack" cx="50" cy="50" r="${RR}"/>
          <circle class="rprog" cx="50" cy="50" r="${RR}" pathLength="100"/>
        </svg>
        <div class="rcomet"></div>
        <div class="rorb"><span class="rico"></span></div>
        ${nodes}
      </div>
      <p class="rlabel" aria-live="polite"></p>
      <p class="meta"><span class="rstep"></span> · <span class="elapsed">${elapsed()}</span></p>
    </div>`;
  }

  /** Update the ring without rebuilding it, so the arc glides and the orb keeps moving. */
  function updateProgress(panel) {
    const steps = order();
    const done = steps.filter((s) => stateOf(s) === "done").length;
    const act = activeStep();
    panel.querySelector(".rprog").style.strokeDashoffset = String(100 - Math.max(0.03, done / steps.length) * 100);
    panel.querySelectorAll(".node").forEach((n) => {
      const st = stateOf(n.dataset.s);
      if (n.dataset.st === st) return;
      n.dataset.st = st;
      n.className = `node ${st}`;
      n.innerHTML = st === "done" ? I.check : STEPS[n.dataset.s].icon;
      n.title = t(STEPS[n.dataset.s].label);
    });
    const ico = panel.querySelector(".rico");
    if (ico.dataset.s !== act) {
      ico.dataset.s = act;
      ico.innerHTML = STEPS[act].icon;
      ico.classList.remove("swap");
      void ico.offsetWidth;
      ico.classList.add("swap");
    }
    const lbl = panel.querySelector(".rlabel");
    const text = t(STEPS[act].label);
    if (lbl.textContent !== text) {
      lbl.textContent = text;
      lbl.classList.remove("swap");
      void lbl.offsetWidth;
      lbl.classList.add("swap");
    }
    panel.querySelector(".rstep").textContent = t("Step {a} of {b}", { a: Math.min(done + 1, steps.length), b: steps.length });
  }

  function errorView() {
    const offline = job.errorCode === "offline";
    return `<div class="err">
      <span class="eic">${offline ? I.plug : I.alert}</span>
      <p class="lead">${esc(t(job.error))}</p>
      ${offline ? `<p class="muted">cd engine && .venv/bin/python -m uvicorn sachcheck.app:app --port 8010</p>` : ""}
    </div>
    <div class="ft"><button class="btn" data-act="again-text">${I.text}${esc(t("Select text"))}</button><button class="ghost" data-act="again-area">${I.crop}${esc(t("Select area"))}</button></div>`;
  }

  function resultView(r) {
    const v = VERDICTS[r.verdict] || VERDICTS.UNVERIFIED;
    const d = r.display || {};
    const conf = r.confidence === "high" ? t("High confidence") : r.confidence === "medium" ? t("Medium confidence") : "";
    const body =
      d.mode === "simple"
        ? `<p class="lead">${esc(d.verdict_line)}</p>${(d.points || []).map((p) => `<p>${esc(p)}</p>`).join("")}
           ${d.checked_by ? `<p class="muted">${esc(d.checked_by)}</p>` : ""}${d.advice ? `<div class="advice">${esc(d.advice)}</div>` : ""}`
        : `<p class="lead">${esc(d.headline)}</p>${d.actual_info ? `<p>${esc(d.actual_info)}</p>` : ""}
           ${d.claim ? `<div class="box"><p class="eb">${esc(t("The claim we checked"))}</p><p>${esc(d.claim)}</p></div>` : ""}`;
    const notices = [...(r.notices || []), ...(d.notices || []), ...(job.notice ? [job.notice] : [])];
    const srcs = (r.sources || []).slice(0, 4);
    const ansLang = d.lang || "en";
    return `
      <div class="verdict" style="--vc:${v.color}">
        <span class="vi">${v.icon}</span>
        <div class="vt"><p class="eb">${esc(t("Our verdict"))}</p><p class="vl">${esc(t(v.label))}</p>${conf ? `<p class="conf">${esc(conf)}</p>` : ""}</div>
        ${r.verdict !== "UNVERIFIED" && r.similarity_pct != null ? `<div class="sim" title="${esc(t("How closely the sources talk about your exact claim. It is not a chance of being true."))}"><b>${Math.round(r.similarity_pct)}%</b><span>${esc(t("Similarity"))}</span></div>` : ""}
      </div>
      <div class="body ${job.updating ? "busy" : ""}" lang="${esc(ansLang)}">${body}</div>
      <div class="ctl">
        <label class="sel" title="${esc(t("Answer language"))}">${I.globe}<select data-act="lang" aria-label="${esc(t("Answer language"))}">${LANGS.filter((l) => l.code !== "auto")
          .map((l) => `<option value="${l.code}" ${l.code === ansLang ? "selected" : ""}>${esc(l.native)}</option>`)
          .join("")}</select></label>
        <div class="seg" role="group" aria-label="${esc(t("Reading level"))}">
          <button data-act="mode" data-v="1" class="${d.mode === "simple" ? "on" : ""}">${esc(t("Simple"))}</button>
          <button data-act="mode" data-v="0" class="${d.mode !== "simple" ? "on" : ""}">${esc(t("Detailed"))}</button>
        </div>
        <button class="ib speak ${speaking ? "on" : ""}" data-act="speak" title="${esc(speaking ? t("Stop") : t("Read aloud"))}">${speaking ? I.stop : I.volume}</button>
      </div>
      ${job.ttsError ? `<p class="muted warn">${esc(t(job.ttsError))}</p>` : ""}
      ${
        srcs.length
          ? `<p class="eb top">${esc(t("Sources we checked"))}</p><ul class="srcs">${srcs
              .map(
                (s, i) => `<li><a href="${esc(s.url)}" target="_blank" rel="noopener noreferrer">
                  <span class="kind k-${esc(s.kind)}">${esc(t(KIND[s.kind] || "News"))}</span>
                  <span class="st" dir="auto">${esc(d.source_titles?.[i] || s.title || s.domain)}</span>
                  <span class="dm">${esc(s.domain)}${I.ext}</span></a></li>`
              )
              .join("")}</ul>`
          : ""
      }
      ${notices.length ? `<div class="notes">${notices.map((n) => `<p>${esc(t(n))}</p>`).join("")}</div>` : ""}
      <div class="ft">
        <button class="btn" data-act="full">${I.ext}${esc(t("Open full result"))}</button>
        <button class="ghost sq" data-act="again-text" title="${esc(t("Select text"))}">${I.text}</button>
        <button class="ghost sq" data-act="again-area" title="${esc(t("Select area"))}">${I.crop}</button>
      </div>`;
  }

  const elapsed = () => `${((Date.now() - (job?.startedAt || Date.now())) / 1000).toFixed(1)}s`;
  function tick() {
    const e = $(".panel .elapsed");
    if (e) e.textContent = elapsed();
  }

  // ---------- actions ----------
  function onClick(e) {
    const b = e.target.closest("[data-act]");
    if (!b) return;
    const act = b.dataset.act;
    if (act === "toggle" && job) {
      job.open = !job.open;
      render();
    } else if (act === "minimize" && job) {
      job.open = false;
      render();
    } else if (act === "close") closeJob();
    else if (act === "mode") {
      const simple = b.dataset.v === "1";
      send({ sc: "save-prefs", prefs: { simple } });
      rerender(job.result.display.lang, simple);
    } else if (act === "speak") toggleSpeak();
    else if (act === "full") {
      const r = job.result;
      send({ sc: "open", url: `${job.site}/r/${r.id}?lang=${r.display.lang}&simple=${r.display.mode === "simple"}` });
    } else if (act === "again-text") startTextPick();
    else if (act === "again-area") startArea();
    else if (act === "bubble") {
      const text = bubbleText;
      hideBubble();
      if (text) send({ sc: "check-text", text });
    } else if (act === "pick-cancel") endPick();
    else if (act === "area-cancel") endArea();
    else if (act === "area-redo") resetArea();
    else if (act === "area-ok") confirmArea();
  }

  function onChange(e) {
    if (e.target.dataset.act === "lang" && job?.result) rerender(e.target.value, job.result.display.mode === "simple");
  }

  async function rerender(lang, simple) {
    stopSpeaking();
    job.updating = true;
    job.notice = null;
    renderPanel();
    const res = await send({ sc: "rerender", id: job.result.id, lang, simple });
    if (!job) return;
    job.updating = false;
    if (res?.ok) {
      job.result = res.result;
      uiLang = lang;
    } else job.notice = res?.error || "This result has expired. Please run the check again.";
    render();
  }

  function closeJob() {
    if (job?.running) send({ sc: "cancel" });
    stopSpeaking();
    clearInterval(timer);
    job = null;
    render();
  }

  function speechText() {
    const d = job.result.display;
    return (d.mode === "simple" ? [d.verdict_line, ...(d.points || []), d.advice] : [d.headline, d.actual_info]).filter(Boolean).join(" ");
  }
  async function toggleSpeak() {
    if (speaking) return stopSpeaking(true);
    speaking = true;
    job.ttsError = null;
    renderPanel();
    const res = await send({ sc: "tts", text: speechText(), lang: job.result.display.lang });
    if (!res?.ok && job) {
      speaking = false;
      job.ttsError = res?.error || "Read-aloud is unavailable right now.";
      renderPanel();
    }
  }
  function stopSpeaking(redraw) {
    if (speaking) send({ sc: "tts-stop" });
    speaking = false;
    if (redraw) renderPanel();
  }

  // ---------- selection bubble ----------
  const selText = () => String(window.getSelection() || "").trim();
  const inUs = (e) => host && e.composedPath().includes(host);

  function showBubble() {
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0) return;
    const rects = sel.getRangeAt(0).getClientRects();
    const r = rects[rects.length - 1];
    if (!r) return;
    mount();
    uiLang = baseLang(scriptLang(bubbleText));
    let b = $(".bubble");
    if (!b) {
      b = el("bubble glass", "", "button");
      b.dataset.act = "bubble";
      layer.appendChild(b);
    }
    b.innerHTML = `${LOGO}<span>${esc(t("Check"))}</span>`;
    b.lang = uiLang;
    const x = Math.min(window.innerWidth - 110, Math.max(8, r.right - 20));
    const below = r.bottom + 44 < window.innerHeight;
    b.style.left = `${x}px`;
    b.style.top = `${below ? r.bottom + 8 : Math.max(8, r.top - 44)}px`;
    b.classList.remove("in");
    void b.offsetWidth;
    b.classList.add("in");
  }
  function hideBubble() {
    $(".bubble")?.remove();
    bubbleText = "";
  }

  const onMouseUp = (e) => {
    if (inUs(e) || area) return;
    setTimeout(() => {
      const s = selText();
      if (picking) {
        if (s.length >= 3) {
          endPick();
          send({ sc: "check-text", text: s });
        }
        return;
      }
      if (prefs.bubble && s.length >= 6 && s.length <= 5000) {
        bubbleText = s;
        showBubble();
      }
    }, 10);
  };
  const onMouseDown = (e) => {
    if (!inUs(e)) hideBubble();
  };
  const onScroll = () => bubbleText && hideBubble();
  const onKey = (e) => {
    if (e.key === "Escape") {
      if (area) endArea();
      else if (picking) endPick();
      else if (bubbleText) hideBubble();
      else return;
      e.stopPropagation();
      e.preventDefault();
    } else if (e.key === "Enter" && area?.rect && !area.drag) {
      e.preventDefault();
      e.stopPropagation();
      confirmArea();
    }
  };
  document.addEventListener("mouseup", onMouseUp, true);
  document.addEventListener("mousedown", onMouseDown, true);
  window.addEventListener("scroll", onScroll, { capture: true, passive: true });
  window.addEventListener("keydown", onKey, true);

  // ---------- "select text" mode ----------
  function startTextPick() {
    endArea();
    hideBubble();
    mount();
    uiLang = baseLang(job?.result?.display?.lang);
    // an already-selected text was handled by the background; start fresh so a stale highlight isn't re-checked
    window.getSelection()?.removeAllRanges();
    picking = true;
    showToast(I.text, t("Select any text on this page to check it"), "pick-cancel");
    document.documentElement.classList.add("sachcheck-picking");
    ensureCursorStyle();
  }
  function endPick() {
    if (!picking) return;
    picking = false;
    $(".toast")?.remove();
    document.documentElement.classList.remove("sachcheck-picking");
  }
  function showToast(icon, text, cancelAct) {
    $(".toast")?.remove();
    const tst = el("toast glass", `<span class="tic">${icon}</span><span>${esc(text)}</span><kbd>Esc</kbd><button class="ghost" data-act="${cancelAct}">${esc(t("Cancel"))}</button>`);
    tst.lang = uiLang;
    layer.appendChild(tst);
  }
  function ensureCursorStyle() {
    if (document.getElementById("sachcheck-cursor")) return;
    const st = document.createElement("style");
    st.id = "sachcheck-cursor";
    st.textContent = "html.sachcheck-picking, html.sachcheck-picking *{cursor:text !important}";
    (document.head || document.documentElement).appendChild(st);
  }

  // ---------- "select area" mode (crop part of the page as an image) ----------
  function startArea() {
    endPick();
    hideBubble();
    mount();
    if (area) return;
    uiLang = baseLang(job?.result?.display?.lang);
    const ov = el(
      "ov",
      `<div class="hint glass"><span class="tic">${I.crop}</span><span>${esc(t("Drag to select the part of the page you want to check"))}</span><kbd>Esc</kbd><button class="ghost" data-act="area-cancel">${esc(t("Cancel"))}</button></div>
       <div class="crop" hidden>${["nw", "n", "ne", "e", "se", "s", "sw", "w"].map((h) => `<span class="h h-${h}" data-h="${h}"></span>`).join("")}<span class="dims"></span></div>
       <div class="bar glass" hidden><button class="btn" data-act="area-ok">${I.check}${esc(t("Check this area"))}</button><button class="ghost" data-act="area-redo">${esc(t("Redraw"))}</button><button class="ghost sq" data-act="area-cancel" title="${esc(t("Cancel"))}">${I.x}</button></div>`
    );
    ov.lang = uiLang;
    layer.appendChild(ov);
    area = { ov, box: ov.querySelector(".crop"), bar: ov.querySelector(".bar"), hint: ov.querySelector(".hint"), rect: null, drag: null };
    ov.addEventListener("pointerdown", areaDown);
    ov.addEventListener("pointermove", areaMove);
    ov.addEventListener("pointerup", areaUp);
    ov.addEventListener("pointercancel", areaUp);
  }
  function endArea() {
    if (!area) return;
    area.ov.remove();
    area = null;
  }
  function resetArea() {
    if (!area) return;
    area.rect = null;
    area.box.hidden = true;
    area.bar.hidden = true;
    area.hint.hidden = false;
    area.ov.classList.remove("has");
  }

  function areaDown(e) {
    if (e.button !== 0 || e.target.closest(".bar, .hint")) return;
    e.preventDefault();
    const h = e.target.closest("[data-h]")?.dataset.h;
    const start = { x: e.clientX, y: e.clientY, r: area.rect && { ...area.rect } };
    area.ov.setPointerCapture(e.pointerId);
    if (h && area.rect) area.drag = { mode: "resize", h, start };
    else if (e.target.closest(".crop") && area.rect) area.drag = { mode: "move", start };
    else {
      area.drag = { mode: "new", start };
      area.rect = { x: e.clientX, y: e.clientY, w: 0, h: 0 };
    }
    area.bar.hidden = true;
    area.hint.hidden = true;
    area.ov.classList.add("has", "dragging");
    drawBox();
  }
  function areaMove(e) {
    const d = area?.drag;
    if (!d) return;
    const W = window.innerWidth;
    const H = window.innerHeight;
    const cx = Math.min(W, Math.max(0, e.clientX));
    const cy = Math.min(H, Math.max(0, e.clientY));
    const dx = cx - d.start.x;
    const dy = cy - d.start.y;
    let r;
    if (d.mode === "new") r = { x: Math.min(d.start.x, cx), y: Math.min(d.start.y, cy), w: Math.abs(dx), h: Math.abs(dy) };
    else if (d.mode === "move") {
      const o = d.start.r;
      r = { ...o, x: Math.min(W - o.w, Math.max(0, o.x + dx)), y: Math.min(H - o.h, Math.max(0, o.y + dy)) };
    } else {
      const o = d.start.r;
      let x1 = o.x;
      let y1 = o.y;
      let x2 = o.x + o.w;
      let y2 = o.y + o.h;
      if (d.h.includes("w")) x1 += dx;
      if (d.h.includes("e")) x2 += dx;
      if (d.h.includes("n")) y1 += dy;
      if (d.h.includes("s")) y2 += dy;
      r = { x: Math.min(x1, x2), y: Math.min(y1, y2), w: Math.abs(x2 - x1), h: Math.abs(y2 - y1) };
    }
    area.rect = r;
    drawBox();
  }
  function areaUp() {
    if (!area?.drag) return;
    area.drag = null;
    area.ov.classList.remove("dragging");
    if (!area.rect || area.rect.w < 12 || area.rect.h < 12) return resetArea();
    const r = area.rect;
    const bar = area.bar;
    bar.hidden = false;
    const bw = bar.offsetWidth;
    const bh = bar.offsetHeight;
    const below = r.y + r.h + bh + 14 < window.innerHeight;
    bar.style.left = `${Math.min(window.innerWidth - bw - 8, Math.max(8, r.x + r.w - bw))}px`;
    bar.style.top = `${below ? r.y + r.h + 10 : Math.max(8, r.y - bh - 10)}px`;
    // fully inside the box if there's no room above or below
    if (!below && r.y - bh - 10 < 8) bar.style.top = `${r.y + r.h - bh - 10}px`;
  }
  function drawBox() {
    const r = area.rect;
    const b = area.box;
    b.hidden = false;
    Object.assign(b.style, { left: `${r.x}px`, top: `${r.y}px`, width: `${r.w}px`, height: `${r.h}px` });
    b.querySelector(".dims").textContent = `${Math.round(r.w)} × ${Math.round(r.h)}`;
  }

  async function confirmArea() {
    if (!area?.rect) return;
    const rect = { ...area.rect };
    endArea();
    // hide our own UI so it isn't in the screenshot
    host.style.visibility = "hidden";
    await new Promise((res) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(res, 60))));
    const res = await send({ sc: "check-area", rect, viewW: window.innerWidth });
    host.style.visibility = "";
    if (res && res.ok === false && res.error && !job) {
      job = { input: { type: "image" }, prefs, site: prefs.site, inputType: "image", stages: {}, startedAt: Date.now(), running: false, open: true, error: res.error };
      render();
    }
  }

  // ---------- teardown (when the extension is reloaded) ----------
  window.__sachcheckTeardown = () => {
    document.removeEventListener("mouseup", onMouseUp, true);
    document.removeEventListener("mousedown", onMouseDown, true);
    window.removeEventListener("scroll", onScroll, true);
    window.removeEventListener("keydown", onKey, true);
    try {
      chrome.runtime.onMessage.removeListener(onMessage);
      chrome.storage.onChanged.removeListener(onStorage);
    } catch {}
    clearInterval(timer);
    host?.remove();
    document.documentElement.classList.remove("sachcheck-picking");
  };

  // ---------- styles ----------
  const CSS = `
:host{all:initial}
*{box-sizing:border-box;margin:0;padding:0}
[hidden]{display:none!important}
.layer{
  --bg:rgba(255,250,246,.9);--solid:#fffaf5;--ink:#22170f;--ink2:#5d4d42;--ink3:#9a8a7e;--line:rgba(90,45,10,.12);
  --soft:rgba(255,107,26,.1);--accent:#ff6b1a;--deep:#d9480f;
  --shadow:0 28px 60px -22px rgba(120,45,5,.45),0 2px 8px rgba(60,20,0,.08);
  font-family:Manrope,"Avenir Next",ui-sans-serif,system-ui,-apple-system,"Segoe UI","Noto Sans","Noto Sans Devanagari","Noto Sans Tamil","Noto Sans Telugu","Noto Sans Kannada",sans-serif;
  font-size:14px;line-height:1.5;color:var(--ink);-webkit-font-smoothing:antialiased;text-align:start;letter-spacing:normal;
}
@media (prefers-color-scheme:dark){.layer{
  --bg:rgba(30,21,16,.9);--solid:#1d1510;--ink:#fbf1e8;--ink2:#d6c4b6;--ink3:#9c8b7e;--line:rgba(255,190,150,.14);
  --soft:rgba(255,122,46,.16);--shadow:0 28px 60px -18px rgba(0,0,0,.75),0 0 0 1px rgba(255,160,100,.06)}}
button,select{font:inherit;color:inherit;cursor:pointer;background:none;border:0}
a{color:inherit;text-decoration:none}
kbd{font:600 11px ui-monospace,Menlo,monospace;padding:2px 6px;border-radius:6px;border:1px solid var(--line);color:var(--ink3)}
svg.i{width:16px;height:16px;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round;flex:none}
svg.logo{width:20px;height:20px;flex:none}
.glass{background:var(--bg);-webkit-backdrop-filter:blur(20px) saturate(1.5);backdrop-filter:blur(20px) saturate(1.5);border:1px solid var(--line);box-shadow:var(--shadow)}
.btn{display:inline-flex;align-items:center;justify-content:center;gap:7px;height:38px;padding:0 15px;border-radius:999px;font-weight:700;font-size:13.5px;color:#fff;
  background:linear-gradient(135deg,#ff9a52,#ff6b1a 45%,#d9480f);box-shadow:0 10px 22px -10px rgba(217,72,15,.8),inset 0 1px 0 rgba(255,255,255,.35);transition:transform .15s,filter .15s}
.btn:hover{filter:brightness(1.06);transform:translateY(-1px)}
.btn:active{transform:translateY(0) scale(.98)}
.ghost{display:inline-flex;align-items:center;justify-content:center;gap:6px;height:36px;padding:0 13px;border-radius:999px;font-weight:650;font-size:13px;color:var(--ink2);border:1px solid var(--line);transition:background .15s,color .15s}
.ghost:hover{background:var(--soft);color:var(--deep)}
.ghost.sq{width:38px;height:38px;padding:0}
.ib{display:grid;place-items:center;width:30px;height:30px;border-radius:50%;color:var(--ink3);transition:background .15s,color .15s}
.ib:hover{background:var(--soft);color:var(--deep)}

/* corner orb */
.fab{position:fixed;right:22px;bottom:22px;width:64px;height:64px;border-radius:50%;display:grid;place-items:center;animation:pop .5s cubic-bezier(.2,1.5,.4,1)}
.fab::before{content:"";position:absolute;inset:2px;border-radius:50%;background:var(--bg);box-shadow:var(--shadow);-webkit-backdrop-filter:blur(14px);backdrop-filter:blur(14px)}
.ring{position:absolute;inset:0;width:100%;height:100%;transform:rotate(-90deg);overflow:visible}
.ring circle{fill:none;stroke-width:3.4}
.ring .track{stroke:var(--line)}
.ring .prog{stroke:url(#sc-rg);stroke-linecap:round;stroke-dasharray:100;stroke-dashoffset:100;transition:stroke-dashoffset .7s cubic-bezier(.22,1,.36,1)}
.fab.done .ring .prog,.fab.err .ring .prog{stroke:var(--vc)}
.ring .comet{stroke:#ff8a3d;stroke-linecap:round;stroke-dasharray:9 91;opacity:0;transform-origin:32px 32px}
.fab.working .ring .comet{opacity:.85;animation:spin 1.3s linear infinite}
.core{position:relative;width:44px;height:44px;border-radius:50%;display:grid;place-items:center;color:#fff;
  background:radial-gradient(circle at 32% 26%,color-mix(in srgb,var(--vc) 30%,#fff) 0%,var(--vc) 48%,color-mix(in srgb,var(--vc) 62%,#000) 100%);
  box-shadow:inset -4px -6px 12px rgba(0,0,0,.22),inset 3px 4px 8px rgba(255,255,255,.4),0 10px 20px -8px var(--vc);transition:transform .2s,background .5s}
.core::after{content:"";position:absolute;left:9px;top:6px;width:16px;height:9px;border-radius:50%;background:rgba(255,255,255,.45);filter:blur(2px);transform:rotate(-24deg)}
.fab.working .core{animation:breathe 2.2s ease-in-out infinite}
.fab.done .core{animation:land .6s cubic-bezier(.2,1.6,.4,1)}
.fab:hover .core{transform:scale(1.07)}
.ico{display:grid;place-items:center;position:relative;z-index:1}
.ico svg{width:20px;height:20px;stroke-width:2.4}
.fab.working .ico{animation:ico .5s ease}
.tip{position:fixed;right:94px;bottom:36px;max-width:min(320px,60vw);padding:7px 13px;border-radius:999px;font-size:12.5px;font-weight:700;color:var(--ink);
  white-space:nowrap;overflow:hidden;text-overflow:ellipsis;opacity:0;transform:translateX(8px);pointer-events:none;transition:opacity .25s,transform .25s}
.tip.show{opacity:1;transform:none}

/* panel */
.panel{position:fixed;right:22px;bottom:98px;width:min(380px,calc(100vw - 32px));max-height:min(640px,calc(100vh - 120px));overflow:auto;overscroll-behavior:contain;
  border-radius:26px;padding:12px 16px 16px;transform-origin:bottom right;animation:panelIn .34s cubic-bezier(.22,1,.36,1);scrollbar-width:thin}
.panel.out{animation:panelOut .18s ease forwards}
.hd{display:flex;align-items:center;gap:8px;margin:0 -4px 10px 0;position:sticky;top:-12px;padding-top:2px;z-index:2}
.brand{display:flex;align-items:center;gap:6px;font-weight:800;font-size:14.5px;letter-spacing:-.01em}
.brand b span{color:var(--accent);font-weight:600}
.chip{display:inline-flex;align-items:center;gap:5px;padding:3px 9px 3px 7px;border-radius:999px;background:var(--soft);color:var(--deep);font-size:12px;font-weight:700}
.chip svg{width:13px;height:13px}
.sp{flex:1}
.input{margin-bottom:12px}
.quote{font-size:13px;color:var(--ink2);padding:9px 12px;border-radius:14px;background:var(--soft);border:1px dashed color-mix(in srgb,var(--accent) 35%,transparent)}
.clamp{display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden}
.shot{border-radius:14px;overflow:hidden;border:1px solid var(--line);margin-bottom:8px;max-height:140px;display:grid;place-items:center;background:var(--soft)}
.shot img{display:block;max-width:100%;max-height:140px;object-fit:contain}
.eb{font-size:10.5px;font-weight:800;text-transform:uppercase;letter-spacing:.08em;color:var(--ink3);margin-bottom:4px}
.panel:not(:lang(en)) .eb{letter-spacing:0;text-transform:none;font-size:12px}
.eb.top{margin-top:14px}
.steps{list-style:none;display:grid;gap:4px}
.step{display:flex;align-items:center;gap:10px;padding:7px 8px;border-radius:14px;color:var(--ink3);font-weight:600;font-size:13.5px;animation:rise .4s both;animation-delay:var(--d)}
.sic{display:grid;place-items:center;width:28px;height:28px;border-radius:50%;border:1px solid var(--line);flex:none;transition:all .3s}
.sic svg{width:14px;height:14px}
.step.done{color:var(--ink2)}
.step.done .sic{border-color:transparent;color:#fff;background:linear-gradient(135deg,#ff9a52,#d9480f)}
.step.done .sic svg{stroke-width:3}
.step.active{color:var(--ink);background:var(--soft)}
.step.active .sic{border-color:var(--accent);color:var(--accent);box-shadow:0 0 0 4px color-mix(in srgb,var(--accent) 18%,transparent);animation:pulse 1.4s ease-in-out infinite}
.sl{flex:1}
.ms{font:600 11px ui-monospace,Menlo,monospace;color:var(--ink3)}
.spin{width:14px;height:14px;border-radius:50%;border:2px solid color-mix(in srgb,var(--accent) 25%,transparent);border-top-color:var(--accent);animation:spin .8s linear infinite}
.meta{margin-top:10px;text-align:center;font:600 11.5px ui-monospace,Menlo,monospace;color:var(--ink3)}
.verdict{display:flex;align-items:center;gap:12px;padding:12px 14px;border-radius:20px;color:#fff;
  background:radial-gradient(120% 140% at 0% 0%,color-mix(in srgb,var(--vc) 55%,#fff) 0%,var(--vc) 45%,color-mix(in srgb,var(--vc) 70%,#000) 100%);
  box-shadow:0 16px 30px -16px var(--vc),inset 0 1px 0 rgba(255,255,255,.3);animation:rise .45s cubic-bezier(.22,1,.36,1)}
.vi svg{width:30px;height:30px;stroke-width:2.2}
.vt{flex:1;min-width:0}
.verdict .eb{color:rgba(255,255,255,.8);margin:0}
.vl{font-size:22px;font-weight:800;letter-spacing:-.02em;line-height:1.15}
.conf{font-size:12px;opacity:.85;font-weight:600}
.sim{display:grid;justify-items:end;line-height:1.1}
.sim b{font-size:20px;font-weight:800}
.sim span{font-size:11px;opacity:.85;font-weight:600}
.body{margin-top:12px;display:grid;gap:7px;color:var(--ink2);font-size:14px;transition:opacity .2s}
.body.busy{opacity:.4;pointer-events:none}
.lead{font-size:16px;font-weight:750;color:var(--ink);line-height:1.4}
.muted{font-size:12.5px;color:var(--ink3)}
.warn{margin-top:6px;color:#c2410c}
.advice{padding:9px 12px;border-radius:14px;background:var(--soft);color:var(--deep);font-weight:650;font-size:13px}
.box{padding:9px 12px;border-radius:14px;border:1px solid var(--line)}
.ctl{display:flex;align-items:center;gap:8px;margin-top:14px}
.sel{display:flex;align-items:center;gap:6px;height:34px;padding:0 4px 0 10px;border-radius:999px;border:1px solid var(--line);color:var(--accent);min-width:0}
.sel select{color:var(--ink);font-weight:650;font-size:13px;outline:none;max-width:104px;background:transparent}
.sel option{color:#22170f;background:#fff}
.seg{display:flex;padding:3px;border-radius:999px;border:1px solid var(--line);flex:none}
.seg button{height:26px;padding:0 10px;border-radius:999px;font-size:12.5px;font-weight:700;color:var(--ink3);transition:all .2s}
.seg button.on{color:#fff;background:linear-gradient(135deg,#ff9a52,#d9480f);box-shadow:0 6px 14px -8px rgba(217,72,15,.9)}
.speak{margin-left:auto;width:34px;height:34px;border:1px solid var(--line);color:var(--accent)}
.speak.on{color:#fff;background:var(--accent);border-color:transparent;animation:pulse 1.4s ease-in-out infinite}
.srcs{list-style:none;display:grid;gap:6px}
.srcs a{display:grid;grid-template-columns:auto 1fr;gap:2px 8px;padding:9px 11px;border-radius:14px;border:1px solid var(--line);transition:border-color .15s,background .15s}
.srcs a:hover{border-color:color-mix(in srgb,var(--accent) 45%,transparent);background:var(--soft)}
.kind{grid-row:span 2;align-self:start;margin-top:2px;font-size:10px;font-weight:800;padding:2px 7px;border-radius:999px;background:var(--soft);color:var(--deep);white-space:nowrap}
.k-official{background:rgba(20,148,95,.13);color:#0f7a4e}
.k-news{background:rgba(70,90,200,.12);color:#4253b8}
@media (prefers-color-scheme:dark){.k-official{color:#5fd3a2}.k-news{color:#9aa8ff}}
.st{font-size:13px;font-weight:650;color:var(--ink);display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.dm{display:flex;align-items:center;gap:4px;font-size:11.5px;color:var(--ink3)}
.dm svg{width:11px;height:11px}
.notes{margin-top:10px;display:grid;gap:3px}
.notes p{font-size:12px;color:var(--ink3)}
.ft{display:flex;gap:8px;margin-top:14px}
.ft .btn{flex:1}
.err{display:grid;justify-items:center;gap:8px;text-align:center;padding:10px 4px 2px}
.eic{display:grid;place-items:center;width:46px;height:46px;border-radius:50%;background:var(--soft);color:var(--deep)}
.eic svg{width:22px;height:22px}
.err .muted{font-family:ui-monospace,Menlo,monospace;font-size:11px;word-break:break-all}

/* selection bubble */
.bubble{position:fixed;display:flex;align-items:center;gap:6px;height:34px;padding:0 13px 0 8px;border-radius:999px;font-weight:750;font-size:13px;color:var(--ink);opacity:0}
.bubble.in{animation:bubbleIn .28s cubic-bezier(.2,1.5,.4,1) forwards}
.bubble:hover{color:var(--deep)}

/* toast + area selection */
.toast,.hint{position:fixed;left:50%;top:18px;transform:translateX(-50%);display:flex;align-items:center;gap:10px;padding:6px 6px 6px 12px;border-radius:999px;font-weight:650;font-size:13.5px;white-space:nowrap;animation:drop .35s cubic-bezier(.22,1,.36,1)}
.toast .ghost,.hint .ghost{height:30px}
.tic{display:grid;place-items:center;width:26px;height:26px;border-radius:50%;color:#fff;background:linear-gradient(135deg,#ff9a52,#d9480f)}
.tic svg{width:14px;height:14px}
.ov{position:fixed;inset:0;cursor:crosshair;background:rgba(24,12,4,.38);animation:fade .2s ease;user-select:none;-webkit-user-select:none;touch-action:none}
.ov.has{background:transparent}
.crop{position:fixed;border-radius:6px;outline:2px solid #ff7a2e;outline-offset:0;box-shadow:0 0 0 200vmax rgba(24,12,4,.45);cursor:move;padding:0;border:0}
.ov.dragging .crop{cursor:crosshair}
.crop::before{content:"";position:absolute;inset:0;border-radius:6px;background-image:linear-gradient(90deg,#fff 50%,transparent 0),linear-gradient(90deg,#fff 50%,transparent 0),linear-gradient(0deg,#fff 50%,transparent 0),linear-gradient(0deg,#fff 50%,transparent 0);
  background-size:12px 1px,12px 1px,1px 12px,1px 12px;background-position:0 0,0 100%,0 0,100% 0;background-repeat:repeat-x,repeat-x,repeat-y,repeat-y;opacity:.7;animation:ants .8s linear infinite;pointer-events:none}
.h{position:absolute;width:12px;height:12px;border-radius:4px;background:#fff;border:2px solid #ff6b1a;box-shadow:0 2px 6px rgba(0,0,0,.25)}
.ov.dragging .h{opacity:0}
.h-nw{left:-7px;top:-7px;cursor:nwse-resize}.h-se{right:-7px;bottom:-7px;cursor:nwse-resize}
.h-ne{right:-7px;top:-7px;cursor:nesw-resize}.h-sw{left:-7px;bottom:-7px;cursor:nesw-resize}
.h-n{left:calc(50% - 6px);top:-7px;cursor:ns-resize}.h-s{left:calc(50% - 6px);bottom:-7px;cursor:ns-resize}
.h-e{right:-7px;top:calc(50% - 6px);cursor:ew-resize}.h-w{left:-7px;top:calc(50% - 6px);cursor:ew-resize}
.dims{position:absolute;left:0;top:-26px;font:700 11px ui-monospace,Menlo,monospace;color:#fff;background:#ff6b1a;padding:2px 7px;border-radius:6px;white-space:nowrap}
.bar{position:fixed;display:flex;gap:6px;padding:5px;border-radius:999px;cursor:default;animation:rise .25s cubic-bezier(.22,1,.36,1)}

/* circular progress */
.prog-view{display:grid;justify-items:center;padding:2px 0 2px}
.ringbox{position:relative;width:232px;height:232px;margin:4px 0 2px}
.rsvg{position:absolute;inset:0;width:100%;height:100%;transform:rotate(-90deg);overflow:visible}
.rtrack{fill:none;stroke:var(--line);stroke-width:.7;stroke-dasharray:.8 1.6}
.rprog{fill:none;stroke:url(#sc-rg2);stroke-width:1.5;stroke-linecap:round;stroke-dasharray:100;stroke-dashoffset:97;transition:stroke-dashoffset .9s cubic-bezier(.22,1,.36,1)}
.rcomet{position:absolute;inset:3.5%;border-radius:50%;background:conic-gradient(from 0deg,transparent 0deg,transparent 290deg,rgba(255,122,46,.7) 360deg);
  -webkit-mask:radial-gradient(farthest-side,transparent calc(100% - 3px),#000 calc(100% - 2px));mask:radial-gradient(farthest-side,transparent calc(100% - 3px),#000 calc(100% - 2px));animation:spin 1.6s linear infinite}
.rorb{position:absolute;inset:25%;display:grid;place-items:center;color:#fff;border-radius:50%;
  background:radial-gradient(circle at 32% 26%,#ffd6b3 0%,#ff7a2e 44%,#c43c08 100%);
  box-shadow:inset -8px -12px 22px rgba(110,25,0,.35),inset 6px 8px 16px rgba(255,255,255,.45),0 18px 40px -12px rgba(217,72,15,.75),0 0 0 0 rgba(255,107,26,.35);
  animation:blob 5s ease-in-out infinite,glow 2.2s ease-in-out infinite}
.rorb::after{content:"";position:absolute;left:18%;top:12%;width:34%;height:20%;border-radius:50%;background:rgba(255,255,255,.5);filter:blur(4px);transform:rotate(-24deg)}
.rico{position:relative;z-index:1;display:grid;place-items:center}
.rico svg{width:32px;height:32px;stroke-width:2.1}
.rico.swap{animation:ico .45s cubic-bezier(.2,1.5,.4,1)}
.node{position:absolute;width:34px;height:34px;margin:-17px 0 0 -17px;border-radius:50%;display:grid;place-items:center;background:var(--solid);border:1px solid var(--line);color:var(--ink3);
  transition:background .35s,color .35s,border-color .35s,transform .35s,box-shadow .35s;animation:pop .45s cubic-bezier(.2,1.5,.4,1) both}
.node svg{width:15px;height:15px}
.node.done{background:linear-gradient(135deg,#ff9a52,#d9480f);color:#fff;border-color:transparent;box-shadow:0 6px 14px -6px rgba(217,72,15,.8)}
.node.done svg{stroke-width:3}
.node.active{color:var(--accent);border-color:var(--accent);transform:scale(1.18);box-shadow:0 0 0 4px rgba(255,107,26,.16)}
.node.active::after{content:"";position:absolute;inset:-2px;border-radius:50%;border:2px solid var(--accent);animation:ping 1.3s cubic-bezier(0,0,.2,1) infinite}
.rlabel{margin-top:8px;text-align:center;font-size:17px;font-weight:800;letter-spacing:-.01em;color:var(--ink)}
.rlabel.swap{animation:rise .35s cubic-bezier(.22,1,.36,1)}
@keyframes blob{0%,100%{border-radius:50%;transform:rotate(0) scale(1)}33%{border-radius:56% 44% 52% 48%/48% 56% 44% 52%;transform:rotate(10deg) scale(1.04)}66%{border-radius:45% 55% 44% 56%/55% 45% 56% 44%;transform:rotate(-8deg) scale(.97)}}
@keyframes glow{50%{box-shadow:inset -8px -12px 22px rgba(110,25,0,.35),inset 6px 8px 16px rgba(255,255,255,.45),0 18px 40px -12px rgba(217,72,15,.75),0 0 0 14px rgba(255,107,26,0)}}
@keyframes ping{75%,100%{transform:scale(1.7);opacity:0}}

@keyframes spin{to{transform:rotate(360deg)}}
@keyframes breathe{0%,100%{transform:scale(1) rotate(0)}30%{transform:scale(1.07,.95) rotate(-4deg)}60%{transform:scale(.95,1.06) rotate(3deg)}}
@keyframes land{0%{transform:scale(.6)}100%{transform:scale(1)}}
@keyframes ico{from{opacity:0;transform:scale(.5) rotate(-20deg)}}
@keyframes pop{from{opacity:0;transform:scale(.3) translateY(20px)}}
@keyframes panelIn{from{opacity:0;transform:translateY(14px) scale(.94)}}
@keyframes panelOut{to{opacity:0;transform:translateY(10px) scale(.95)}}
@keyframes rise{from{opacity:0;transform:translateY(8px)}}
@keyframes pulse{50%{box-shadow:0 0 0 7px color-mix(in srgb,var(--accent) 8%,transparent)}}
@keyframes bubbleIn{from{opacity:0;transform:translateY(6px) scale(.8)}to{opacity:1;transform:none}}
@keyframes drop{from{opacity:0;transform:translate(-50%,-12px)}}
@keyframes fade{from{opacity:0}}
@keyframes ants{to{background-position:12px 0,-12px 100%,0 -12px,100% 12px}}
@media (prefers-reduced-motion:reduce){*{animation-duration:.01ms!important;animation-iteration-count:1!important}}
`;
})();
