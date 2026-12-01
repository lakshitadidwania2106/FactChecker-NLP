"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { motion } from "motion/react";
import { ArrowRight, Clapperboard, Globe2, ImageIcon, Languages, Mic, Type, Volume2, WifiOff } from "lucide-react";
import { usePrefs } from "@/lib/prefs";
import { engineBase, getJSON, setEngine } from "@/lib/sse";
import { startRun } from "@/lib/run";
import { useT } from "@/lib/i18n";
import Hero from "./Hero";
import Orb from "./Orb";
import Composer from "./Composer";

/** Shows `base` (a finished check) in the chosen answer language and reading level, fetching other
 *  versions from the engine without re-running the check. */
export function useResultView(base) {
  const { answerLang, simple, setSimple } = usePrefs();
  const [shown, setShown] = useState(null);
  const cache = useRef(new Map());
  const current = shown && base && shown.id === base.id ? shown : base;
  const loading = !!current && (answerLang !== current.render.lang || simple !== current.render.simple);

  const fetchView = useCallback(async (r, l, s) => {
    const key = `${r.id}|${l}|${s}`;
    if (cache.current.has(key)) return cache.current.get(key);
    const v = await getJSON(`/v1/results/${r.id}?lang=${l}&simple=${s}`);
    cache.current.set(key, v);
    return v;
  }, []);

  useEffect(() => {
    if (!loading) return;
    let live = true;
    fetchView(current, answerLang, simple)
      .then((v) => live && setShown(v))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [loading, current, answerLang, simple, fetchView]);

  // Prefetch the other reading level so the toggle is instant
  useEffect(() => {
    if (current) fetchView(current, current.render.lang, !current.render.simple).catch(() => {});
  }, [current, fetchView]);

  return { result: current, loading, onSimpleChange: setSimple };
}

export default function Checker() {
  const t = useT();
  const router = useRouter();
  const { answerLang, simple, health } = usePrefs();
  const [samples, setSamples] = useState([]);
  const [recording, setRecording] = useState(false);
  const levelRef = useRef(0);

  useEffect(() => {
    getJSON("/v1/samples").then(setSamples).catch(() => {});
  }, []);

  function submit(input) {
    startRun(input, { lang: answerLang, simple });
    router.push("/check");
  }

  return (
    <>
      <section className="relative mx-auto max-w-6xl px-4 pt-10 sm:pt-16">
        {health === false && <EngineOffline />}
        <Hero />
        <Orb state={recording ? "listening" : "idle"} color="#ff7a2e" level={levelRef} className="mx-auto -mb-12 -mt-6 h-[300px] w-[300px] sm:-mb-16 sm:h-[400px] sm:w-[400px]" />
        <div className="relative mx-auto max-w-3xl">
          <Composer busy={false} onSubmit={submit} onStop={() => {}} samples={samples} levelRef={levelRef} onRecording={setRecording} />
        </div>
      </section>
      <HowTeaser />
    </>
  );
}

function HowTeaser() {
  const t = useT();
  const cards = [
    { icon: [Type, ImageIcon, Mic, Clapperboard], title: "Reads anything", body: "Text, screenshots, voice notes and videos. We transcribe speech and read on-screen text." },
    { icon: [Globe2], title: "Checks trusted sources", body: "Your words as they are and in English are checked against trusted news, fact-check and government sources." },
    { icon: [Languages, Volume2], title: "Answers in your language", body: "English, Hindi, Marathi, Tamil, Telugu or Kannada. Switch to Simple for short, plain words, or have it read aloud." },
  ];
  return (
    <section className="mx-auto mt-24 max-w-6xl px-4">
      <div className="grid gap-4 md:grid-cols-3">
        {cards.map((c, i) => (
          <motion.div
            key={c.title}
            initial={{ opacity: 0, y: 20 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, margin: "-60px" }}
            transition={{ delay: i * 0.08, type: "spring", stiffness: 140, damping: 20 }}
            className="glass group rounded-[28px] p-6"
          >
            <div className="mb-8 flex gap-2">
              {c.icon.map((Icon, j) => (
                <span key={j} className="grid h-11 w-11 place-items-center rounded-2xl bg-accent-soft text-accent transition group-hover:-translate-y-1" style={{ transitionDelay: `${j * 40}ms` }}>
                  <Icon size={19} />
                </span>
              ))}
            </div>
            <p className="mb-1 font-mono text-xs text-ink-3">0{i + 1}</p>
            <h3 className="font-display text-xl font-semibold text-ink">{t(c.title)}</h3>
            <p className="mt-2 text-[0.95rem] leading-relaxed text-ink-2">{t(c.body)}</p>
          </motion.div>
        ))}
      </div>
      <Link href="/how-it-works" className="mx-auto mt-8 flex w-fit items-center gap-2 rounded-full px-4 py-2 text-sm font-semibold text-ink-2 hover:text-ink">
        {t("How checking works, and its limits")} <ArrowRight size={15} />
      </Link>
    </section>
  );
}

/** The engine can't be reached. Locally that means it isn't running; on a deployed site (Netlify, Vercel)
 *  it needs the engine's public address, e.g. an ngrok tunnel, which can be pasted here. */
function EngineOffline() {
  const t = useT();
  const [url, setUrl] = useState("");
  const local = typeof window !== "undefined" && /^(localhost|127\.0\.0\.1)$/.test(window.location.hostname);
  const current = typeof window !== "undefined" ? engineBase() : "";
  function connect(e) {
    e.preventDefault();
    if (!/^https?:\/\/\S+$/.test(url.trim())) return;
    setEngine(url);
    window.location.reload();
  }
  return (
    <div className="glass mx-auto mb-6 w-full max-w-xl rounded-3xl px-5 py-4 text-sm">
      <p className="flex items-center gap-2 font-semibold text-[var(--v-false)]">
        <WifiOff size={15} /> {local ? t("The checking engine isn’t running. Start it on port 8010.") : t("The checking engine isn’t reachable.")}
      </p>
      {!local && (
        <form onSubmit={connect} className="mt-3 flex flex-col gap-2 sm:flex-row">
          <input
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            type="url"
            required
            placeholder="https://your-engine.ngrok-free.app"
            aria-label={t("Engine address")}
            className="h-10 flex-1 rounded-full border border-line bg-[var(--glass-strong)] px-4 font-mono text-[0.8rem] text-ink outline-none focus:border-accent"
          />
          <button className="btn-accent h-10 rounded-full px-5 font-semibold">{t("Connect")}</button>
        </form>
      )}
      {!local && current.startsWith("http") && (
        <p className="mt-2 text-xs text-ink-3">
          {t("Trying")}: <span className="font-mono">{current}</span>
        </p>
      )}
    </div>
  );
}
