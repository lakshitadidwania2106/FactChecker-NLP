"use client";

import { useEffect, useState } from "react";
import { motion } from "motion/react";
import { Check } from "lucide-react";
import { PIPELINES, STEPS } from "@/lib/verdicts";
import { useT } from "@/lib/i18n";
import { usePrefs } from "@/lib/prefs";
import Orb from "./Orb";

/** Circular progress: one node per step around the orb, lighting up as the engine reports each stage. */
export default function StepRing({ run }) {
  const t = useT();
  const { languages } = usePrefs();
  const order = PIPELINES[run.inputType] || PIPELINES.text;
  const n = order.length;
  const stateOf = (name) => (run.stages[name]?.status === "done" ? "done" : run.stages[name]?.status === "start" ? "active" : "idle");
  const doneCount = order.filter((s) => stateOf(s) === "done").length;
  const activeName = order.find((s) => stateOf(s) === "active") || order.find((s) => stateOf(s) === "idle") || order[n - 1];
  const progress = run.result ? 1 : doneCount / n;
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!run.running) return;
    const id = setInterval(() => setNow(Date.now()), 100);
    return () => clearInterval(id);
  }, [run.running]);
  const elapsed = ((now - run.startedAt) / 1000).toFixed(1);

  const R = 46; // % of the box
  const snippet = run.partial?.length ? run.partial.map((p) => p.text).join(" ") : run.ocr || run.translation;
  const snippetTitle = run.partial?.length ? "What we heard" : run.ocr ? "Text we read" : "In English";

  return (
    <div className="flex flex-col items-center">
      <div className="relative aspect-square w-[min(88vw,460px)]">
        {/* ring track + progress */}
        <svg viewBox="0 0 100 100" className="absolute inset-0 h-full w-full -rotate-90">
          <defs>
            <linearGradient id="ring-g" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0" stopColor="#ffb27a" />
              <stop offset="1" stopColor="#d9480f" />
            </linearGradient>
          </defs>
          <circle cx="50" cy="50" r={R} fill="none" stroke="var(--line)" strokeWidth="0.6" strokeDasharray="0.8 1.6" />
          <motion.circle
            cx="50"
            cy="50"
            r={R}
            fill="none"
            stroke="url(#ring-g)"
            strokeWidth="1.1"
            strokeLinecap="round"
            initial={{ pathLength: 0 }}
            animate={{ pathLength: progress }}
            transition={{ type: "spring", stiffness: 60, damping: 18 }}
          />
        </svg>
        {/* sweeping comet while working */}
        {run.running && !run.result && (
          <div
            className="absolute inset-[3%] rounded-full"
            style={{
              background: "conic-gradient(from 0deg, transparent 0deg, transparent 300deg, rgba(255,122,46,.0) 300deg, rgba(255,122,46,.55) 360deg)",
              WebkitMask: "radial-gradient(farthest-side, transparent calc(100% - 3px), #000 calc(100% - 2px))",
              mask: "radial-gradient(farthest-side, transparent calc(100% - 3px), #000 calc(100% - 2px))",
              animation: "sweep 1.6s linear infinite",
            }}
          />
        )}

        {/* the orb in the middle */}
        <Orb state={run.result ? "result" : "working"} color="#ff7a2e" className="absolute inset-[17%]" />

        {/* step nodes */}
        {order.map((name, i) => {
          const st = stateOf(name);
          const a = (-90 + (i * 360) / n) * (Math.PI / 180);
          const Icon = STEPS[name].icon;
          return (
            <motion.div
              key={name}
              initial={{ scale: 0, opacity: 0 }}
              animate={{ scale: st === "active" ? 1.12 : 1, opacity: 1 }}
              transition={{ delay: i * 0.05, type: "spring", stiffness: 300, damping: 18 }}
              className="absolute -translate-x-1/2 -translate-y-1/2"
              style={{ left: `${50 + R * Math.cos(a)}%`, top: `${50 + R * Math.sin(a)}%` }}
              title={t(STEPS[name].label)}
            >
              {st === "active" && <span className="absolute inset-0 animate-ping rounded-full bg-accent/40" />}
              <span
                className={`relative grid h-11 w-11 place-items-center rounded-full transition-colors duration-300 sm:h-12 sm:w-12 ${
                  st === "done" ? "btn-accent" : st === "active" ? "glass-strong text-accent ring-2 ring-accent" : "glass text-ink-3"
                }`}
              >
                {st === "done" ? <Check size={18} strokeWidth={3} /> : <Icon size={18} />}
              </span>
            </motion.div>
          );
        })}
      </div>

      {/* what it's doing right now */}
      <div className="mt-6 flex min-h-[4.5rem] flex-col items-center text-center" aria-live="polite">
        <motion.p
          key={run.result ? "done" : activeName}
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
          className="font-display text-2xl font-semibold text-ink sm:text-3xl"
        >
          {run.result ? t("Done. Here’s what we found") : t(STEPS[activeName].label)}
        </motion.p>
        <p className="mt-1 font-mono text-xs tabular-nums text-ink-3">
          {t("Step {a} of {b}", { a: Math.min(doneCount + 1, n), b: n })} · {elapsed}s
          {run.language ? ` · ${languages.find((l) => l.code === run.language.code)?.native || run.language.name}` : ""}
        </p>
      </div>

      {snippet && (
        <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="glass mt-4 w-full max-w-xl rounded-3xl px-5 py-3.5">
          <p className="mb-1 text-[0.68rem] font-semibold uppercase eyebrow text-ink-3">{t(snippetTitle)}</p>
          <p className="line-clamp-3 text-sm leading-relaxed text-ink-2" dir="auto">
            {snippet}
          </p>
        </motion.div>
      )}
    </div>
  );
}
