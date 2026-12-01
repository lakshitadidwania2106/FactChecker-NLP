"use client";
import { useSyncExternalStore } from "react";

/** Tiny external store over localStorage (and the <html> theme class), so components read it without effects. */
const listeners = new Set();
function subscribe(cb) {
  listeners.add(cb);
  window.addEventListener("storage", cb);
  return () => {
    listeners.delete(cb);
    window.removeEventListener("storage", cb);
  };
}
const notify = () => listeners.forEach((l) => l());

export function setLocal(key, value) {
  localStorage.setItem(key, value);
  notify();
}

export function useLocal(key, fallback) {
  return useSyncExternalStore(
    subscribe,
    () => localStorage.getItem(key) ?? fallback,
    () => fallback
  );
}

export function setThemeClass(t) {
  document.documentElement.classList.toggle("dark", t === "dark");
  setLocal("sc_theme", t);
}

export function useTheme() {
  return useSyncExternalStore(
    subscribe,
    () => (document.documentElement.classList.contains("dark") ? "dark" : "light"),
    () => "light"
  );
}

let webgl = null;
export function useWebGL() {
  return useSyncExternalStore(
    () => () => {},
    () => {
      if (webgl === null) {
        try {
          const c = document.createElement("canvas");
          webgl = !!(c.getContext("webgl2") || c.getContext("webgl"));
        } catch {
          webgl = false;
        }
      }
      return webgl;
    },
    () => null
  );
}
