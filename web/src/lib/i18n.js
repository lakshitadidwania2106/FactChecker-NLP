"use client";
import { useCallback } from "react";
import dict from "./ui-strings.json";
import { usePrefs } from "./prefs";

/** Page translation: English strings are the keys; ui-strings.json holds hi, mr, ta, te, kn.
 *  Regenerate with engine/scripts/build_ui_strings.py after adding t("...") strings. */
export function tr(lang, s, vars) {
  let out = (lang !== "en" && dict[lang]?.[s]) || s;
  if (vars) for (const k of Object.keys(vars)) out = out.replaceAll(`{${k}}`, vars[k]);
  return out;
}

export function useT() {
  const { uiLang } = usePrefs();
  return useCallback((s, vars) => tr(uiLang, s, vars), [uiLang]);
}
