"use client";

import { useEffect, useState } from "react";
import { motion, AnimatePresence, useReducedMotion } from "motion/react";
import { Sparkles } from "lucide-react";
import { useT } from "@/lib/i18n";

const WORDS = [
  { w: "sach", lang: "en" },
  { w: "सच", lang: "hi" },
  { w: "खरं", lang: "mr" },
  { w: "உண்மை", lang: "ta" },
  { w: "నిజం", lang: "te" },
  { w: "ಸತ್ಯ", lang: "kn" },
  { w: "true", lang: "en" },
];

/** A glossy pointer with a name tag, like a teammate's cursor in a shared doc. */
function Pointer({ label, tick }) {
  return (
    <motion.span
      className="pointer-events-none absolute -bottom-[0.95em] -end-[1.55em] flex items-start"
      animate={{ y: [0, -4, 0], x: [0, 2, 0] }}
      transition={{ duration: 3.2, repeat: Infinity, ease: "easeInOut" }}
      aria-hidden
    >
      <motion.svg
        key={tick}
        width="0.46em"
        height="0.46em"
        viewBox="0 0 32 32"
        initial={{ scale: 0.82, rotate: -6 }}
        animate={{ scale: 1, rotate: 0 }}
        transition={{ type: "spring", stiffness: 500, damping: 14 }}
        style={{ filter: "drop-shadow(0 6px 10px rgba(217,72,15,.45))" }}
      >
        <defs>
          <linearGradient id="ptr-g" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#ffb27a" />
            <stop offset=".55" stopColor="#ff6b1a" />
            <stop offset="1" stopColor="#d9480f" />
          </linearGradient>
        </defs>
        <path
          d="M5.2 3.6c-.9-.4-1.9.5-1.5 1.5l9.4 23.2c.4 1 1.8 1 2.2 0l3.1-8.3c.1-.4.5-.7.9-.9l8.3-3.1c1-.4 1-1.8 0-2.2L5.2 3.6Z"
          fill="url(#ptr-g)"
          stroke="#fff"
          strokeWidth="2.2"
          strokeLinejoin="round"
        />
      </motion.svg>
      <span
        className="ms-[-0.02em] mt-[0.36em] whitespace-nowrap rounded-full rounded-tl-[4px] px-2.5 py-1 font-sans text-[max(11px,0.14em)] font-semibold leading-none text-white"
        style={{ background: "linear-gradient(135deg,#ff8a3d,#e5530f)", boxShadow: "0 8px 18px -8px rgba(217,72,15,.7)" }}
      >
        {label}
      </span>
    </motion.span>
  );
}

export default function Hero({ indexSize }) {
  const t = useT();
  const [i, setI] = useState(0);
  const reduce = useReducedMotion();
  useEffect(() => {
    if (reduce) return;
    const id = setInterval(() => setI((x) => (x + 1) % WORDS.length), 2200);
    return () => clearInterval(id);
  }, [reduce]);
  const cur = WORDS[i];

  return (
    <div className="flex flex-col items-center text-center">
      <motion.span initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="glass mb-6 inline-flex items-center gap-2 rounded-full px-3.5 py-1.5 text-xs font-semibold text-ink-2">
        <Sparkles size={13} className="text-accent" />
        {t("Checked against trusted sources · 6 languages")}
      </motion.span>

      <h1 className="font-display text-[clamp(2.3rem,6.2vw,4.9rem)] font-semibold leading-[1.08] tracking-[-0.03em] text-ink">
        {t("Got a forward?")}
        <br />
        <span className="inline-flex flex-wrap items-baseline justify-center gap-x-[0.28em]">
          <span>{t("Check if it’s")}</span>
          <motion.span layout transition={{ type: "spring", stiffness: 260, damping: 28 }} className="relative inline-flex px-[0.18em]">
            <motion.span layout className="pointer-events-none absolute inset-x-0 -bottom-[0.06em] top-[0.08em] rounded-[3px] border-[1.5px] border-accent" style={{ background: "linear-gradient(180deg, transparent, var(--accent-soft))" }}>
              {["-start-[4px] -top-[4px]", "-end-[4px] -top-[4px]", "-start-[4px] -bottom-[4px]", "-end-[4px] -bottom-[4px]"].map((p) => (
                <span key={p} className={`absolute h-[7px] w-[7px] rounded-[2px] border border-accent bg-white ${p}`} />
              ))}
              <Pointer label={t("checking…")} tick={i} />
            </motion.span>
            <AnimatePresence mode="popLayout" initial={false}>
              <motion.span
                key={cur.w}
                initial={{ y: "0.5em", opacity: 0, filter: "blur(8px)" }}
                animate={{ y: 0, opacity: 1, filter: "blur(0px)" }}
                exit={{ y: "-0.5em", opacity: 0, filter: "blur(8px)" }}
                transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
                className="relative bg-gradient-to-b from-accent-2 to-accent-deep bg-clip-text pb-[0.06em] text-transparent"
                lang={cur.lang}
              >
                {cur.w}
              </motion.span>
            </AnimatePresence>
          </motion.span>
          <span>{t("?")}</span>
        </span>
      </h1>

      <p className="mt-8 max-w-xl text-[1.05rem] leading-relaxed text-ink-2">
        {t("Paste a message, drop a screenshot, a voice note or a video. We check it against trusted news, fact-check and government sources, and answer in your language.")}
      </p>
    </div>
  );
}
