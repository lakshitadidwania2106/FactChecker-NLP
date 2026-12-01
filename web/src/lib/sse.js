import { DEPLOY_ENGINE } from "./deploy-config";

const BUILT_IN = (process.env.NEXT_PUBLIC_ENGINE_URL || DEPLOY_ENGINE || "/engine").replace(/\/$/, "");

/** The engine's address: ?engine=… (remembered) > build setting > same-origin proxy. Resolved per call. */
export function engineBase() {
  if (typeof window === "undefined") return BUILT_IN;
  try {
    const q = new URLSearchParams(window.location.search).get("engine");
    if (q !== null) {
      if (q === "" || q === "reset") localStorage.removeItem("sc_engine");
      else if (/^https?:\/\//.test(q)) localStorage.setItem("sc_engine", q.replace(/\/$/, ""));
    }
    return localStorage.getItem("sc_engine") || BUILT_IN;
  } catch {
    return BUILT_IN;
  }
}

/** Remember an engine address typed on the site ("" forgets it). */
export function setEngine(url) {
  const u = (url || "").trim().replace(/\/$/, "");
  if (u) localStorage.setItem("sc_engine", u);
  else localStorage.removeItem("sc_engine");
}

/** fetch() to the engine. The extra header skips ngrok's browser warning page when the engine is tunnelled. */
export function engineFetch(path, init = {}) {
  const base = engineBase();
  const headers = new Headers(init.headers || {});
  if (/^https?:/.test(base)) headers.set("ngrok-skip-browser-warning", "1");
  return fetch(`${base}${path}`, { ...init, headers });
}

/** POST a check and read the Server-Sent Events stream (EventSource can't send a POST body). */
export async function streamCheck(formData, onEvent, signal) {
  let res;
  try {
    res = await engineFetch("/v1/check", { method: "POST", body: formData, signal });
  } catch (e) {
    if (e.name === "AbortError") throw e;
    throw new Error("The checking engine isn't reachable. Is it running?");
  }
  if (!res.ok) {
    let msg = "";
    try {
      msg = (await res.json()).detail;
    } catch {}
    throw new Error(msg || "The check couldn't start. Please try again.");
  }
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
      if (data) onEvent(ev, JSON.parse(data));
    }
  }
}

export async function getJSON(path) {
  const r = await engineFetch(path);
  const j = await r.json();
  if (!r.ok) throw new Error(j.detail || "Request failed");
  return j;
}
