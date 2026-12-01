"use client";
import { useSyncExternalStore } from "react";
import { streamCheck } from "./sse";

/** The current check lives outside React so it keeps streaming while the app moves to the /check screen. */
let state = null;
let controller = null;
const subs = new Set();
const set = (fn) => {
  state = fn(state);
  subs.forEach((s) => s());
};
const subscribe = (cb) => {
  subs.add(cb);
  return () => subs.delete(cb);
};

export function useRun() {
  return useSyncExternalStore(subscribe, () => state, () => null);
}

export function startRun(input, { lang, simple }) {
  controller?.abort();
  controller = new AbortController();
  const fd = new FormData();
  if (input.type === "text") fd.append("text", input.text);
  else fd.append("file", input.file);
  fd.append("lang", lang);
  fd.append("simple", String(simple));
  state = { input: { type: input.type, text: input.text, name: input.file?.name, url: input.url }, inputType: input.type, stages: {}, partial: [], running: true, startedAt: Date.now() };
  subs.forEach((s) => s());
  streamCheck(
    fd,
    (ev, d) =>
      set((r) => {
        if (!r) return r;
        switch (ev) {
          case "job":
            return { ...r, inputType: d.input_type };
          case "stage":
            return { ...r, stages: { ...r.stages, [d.name]: { status: d.status, ms: d.ms } } };
          case "language":
            return { ...r, language: d };
          case "translation":
            return { ...r, translation: d.text };
          case "ocr":
            return { ...r, ocr: d.text };
          case "transcript.partial":
            return { ...r, partial: [...r.partial, d] };
          case "result":
            return { ...r, result: d };
          case "error":
            return { ...r, running: false, error: d.message };
          case "done":
            return { ...r, running: false };
          default:
            return r;
        }
      }),
    controller.signal
  ).catch((e) => {
    if (e.name !== "AbortError") set((r) => ({ ...(r || {}), running: false, error: e.message }));
  });
}

export function clearRun() {
  controller?.abort();
  state = null;
  subs.forEach((s) => s());
}
