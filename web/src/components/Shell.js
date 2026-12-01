"use client";

import { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { History, ShieldCheck } from "lucide-react";
import { PrefsContext } from "@/lib/prefs";
import { setLocal, setThemeClass, useLocal, useTheme } from "@/lib/local";
import { getJSON } from "@/lib/sse";
import { tr } from "@/lib/i18n";
import Logo from "./Logo";
import ThemeToggle from "./ThemeToggle";
import LanguagePicker from "./LanguagePicker";
import HistoryDrawer from "./HistoryDrawer";

const FALLBACK_LANGS = [
  { code: "en", name: "English", native: "English" },
  { code: "hi", name: "Hindi", native: "हिन्दी" },
  { code: "mr", name: "Marathi", native: "मराठी" },
  { code: "ta", name: "Tamil", native: "தமிழ்" },
  { code: "te", name: "Telugu", native: "తెలుగు" },
  { code: "kn", name: "Kannada", native: "ಕನ್ನಡ" },
];
const VALID = new Set(FALLBACK_LANGS.map((l) => l.code));

export default function Shell({ children }) {
  const theme = useTheme();
  const rawUi = useLocal("sc_ui_lang", "en");
  const rawAnswer = useLocal("sc_answer_lang", "");
  const uiLang = VALID.has(rawUi) ? rawUi : "en";
  const answerLang = VALID.has(rawAnswer) ? rawAnswer : uiLang;
  const simple = useLocal("sc_simple", "0") === "1";
  const historyRaw = useLocal("sc_history", "[]");
  const history = useMemo(() => {
    try {
      return JSON.parse(historyRaw);
    } catch {
      return [];
    }
  }, [historyRaw]);
  const [languages, setLanguages] = useState(FALLBACK_LANGS);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [health, setHealth] = useState(null);

  useEffect(() => {
    getJSON("/v1/languages").then(setLanguages).catch(() => {});
    let stop = false;
    const poll = () =>
      getJSON("/v1/health")
        .then((h) => !stop && setHealth(h))
        .catch(() => !stop && setHealth(false))
        .finally(() => !stop && setTimeout(poll, 15000));
    poll();
    return () => {
      stop = true;
    };
  }, []);

  // keep <html lang> in sync so screen readers and fonts pick the right script
  useEffect(() => {
    document.documentElement.lang = uiLang;
  }, [uiLang]);

  const setTheme = useCallback((t) => setThemeClass(t), []);
  // Page language also becomes the answer language; the answer screen can still pick another one
  const setUiLang = useCallback((l) => {
    setLocal("sc_ui_lang", l);
    setLocal("sc_answer_lang", l);
  }, []);
  const setAnswerLang = useCallback((l) => setLocal("sc_answer_lang", l), []);
  const setSimple = useCallback((v) => setLocal("sc_simple", v ? "1" : "0"), []);
  const addHistory = useCallback((item) => {
    let list = [];
    try {
      list = JSON.parse(localStorage.getItem("sc_history") || "[]");
    } catch {}
    setLocal("sc_history", JSON.stringify([item, ...list.filter((x) => x.id !== item.id)].slice(0, 30)));
  }, []);
  const clearHistory = useCallback(() => setLocal("sc_history", "[]"), []);

  const value = useMemo(
    () => ({ theme, setTheme, uiLang, setUiLang, answerLang, setAnswerLang, simple, setSimple, languages, history, addHistory, clearHistory, health }),
    [theme, setTheme, uiLang, setUiLang, answerLang, setAnswerLang, simple, setSimple, languages, history, addHistory, clearHistory, health]
  );

  return (
    <PrefsContext.Provider value={value}>
      <div className="backdrop" aria-hidden>
        <div className="blob blob-a" />
        <div className="blob blob-b" />
        <div className="blob blob-c" />
        <div className="grain" />
      </div>
      <Nav onHistory={() => setHistoryOpen(true)} historyCount={history.length} uiLang={uiLang} setUiLang={setUiLang} />
      <main id="main">{children}</main>
      <Footer uiLang={uiLang} />
      <HistoryDrawer open={historyOpen} onClose={() => setHistoryOpen(false)} />
    </PrefsContext.Provider>
  );
}

function NavLinks({ uiLang }) {
  const path = usePathname();
  const link = (href, label) => (
    <Link
      href={href}
      className={`rounded-full px-3.5 py-2 text-sm font-medium transition-colors ${
        path === href ? "bg-[var(--glass-strong)] text-ink shadow-sm" : "text-ink-2 hover:text-ink"
      }`}
    >
      {tr(uiLang, label)}
    </Link>
  );
  return (
    <div className="hidden items-center gap-1 md:flex">
      {link("/", "Check")}
      {link("/how-it-works", "How it works")}
    </div>
  );
}

function Nav({ onHistory, historyCount, uiLang, setUiLang }) {
  return (
    <header className="sticky top-0 z-40 px-3 pt-3 sm:px-6 sm:pt-4">
      <nav className="glass mx-auto flex max-w-6xl items-center gap-2 rounded-full py-1.5 pe-1.5 ps-4">
        <Link href="/" className="me-auto flex items-center gap-2 rounded-full" aria-label="SachCheck home">
          <Logo />
        </Link>
        <Suspense fallback={null}>
          <NavLinks uiLang={uiLang} />
        </Suspense>
        <LanguagePicker value={uiLang} onChange={setUiLang} title={tr(uiLang, "Page language")} />
        <button
          onClick={onHistory}
          className="relative grid h-11 w-11 place-items-center rounded-full text-ink-2 transition hover:bg-[var(--glass-strong)] hover:text-ink"
          aria-label={tr(uiLang, "Recent checks")}
        >
          <History size={19} />
          {historyCount > 0 && <span className="absolute end-2 top-2 h-2 w-2 rounded-full bg-accent ring-2 ring-[var(--bg)]" />}
        </button>
        <ThemeToggle />
      </nav>
    </header>
  );
}

function Footer({ uiLang }) {
  return (
    <footer className="mx-auto mt-24 max-w-6xl px-6 pb-10 text-sm text-ink-3">
      <div className="flex flex-col items-start justify-between gap-4 border-t border-line pt-6 sm:flex-row sm:items-center">
        <p className="flex items-center gap-2">
          <ShieldCheck size={16} className="text-accent" />
          {tr(uiLang, "Your message is checked in memory and never stored.")}
        </p>
        <p>
          {tr(uiLang, "We check claims against trusted news, fact-check and government sources.")}{" "}
          <Link href="/how-it-works" className="underline decoration-line underline-offset-4 hover:text-ink">
            {tr(uiLang, "Learn how")}
          </Link>
        </p>
      </div>
    </footer>
  );
}
