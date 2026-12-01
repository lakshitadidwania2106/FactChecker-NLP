"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { motion, AnimatePresence } from "motion/react";
import { ArrowLeft, RotateCcw } from "lucide-react";
import { useRun } from "@/lib/run";
import { usePrefs } from "@/lib/prefs";
import { useT } from "@/lib/i18n";
import { useResultView } from "./Checker";
import StepRing from "./StepRing";
import ResultView from "./ResultView";

/** The checking screen: circular step animation, then the fact-checked answer. */
export default function CheckScreen() {
  const t = useT();
  const run = useRun();
  const { addHistory } = usePrefs();
  const { result, loading, onSimpleChange } = useResultView(run?.result || null);
  const [reveal, setReveal] = useState(false);

  // When the answer arrives: let the ring finish, then reveal the answer
  useEffect(() => {
    if (!run?.result) return;
    addHistory({
      id: run.result.id,
      text: (run.result.input.extracted_text || "").slice(0, 140),
      verdict: run.result.verdict,
      similarity: run.result.similarity_pct,
      at: Date.now(),
    });
    const id = setTimeout(() => setReveal(true), 900);
    return () => clearTimeout(id);
  }, [run?.result, addHistory]);

  if (!run) {
    return (
      <div className="mx-auto flex max-w-xl flex-col items-center px-4 pt-24 text-center">
        <p className="font-display text-2xl font-semibold">{t("Nothing to check yet")}</p>
        <p className="mt-2 text-ink-2">{t("Paste a message, screenshot, voice note or video on the home page.")}</p>
        <Link href="/" className="btn-accent mt-6 flex h-12 items-center gap-2 rounded-full px-5 font-semibold">
          <ArrowLeft size={16} /> {t("Go to the checker")}
        </Link>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-6xl px-3 pt-8 sm:px-6">
      <div className="mb-4 flex items-center justify-between">
        <Link href="/" className="flex items-center gap-2 rounded-full px-3 py-2 text-sm font-semibold text-ink-2 hover:text-ink">
          <ArrowLeft size={16} /> {t("Check something else")}
        </Link>
      </div>

      <AnimatePresence mode="wait">
        {!reveal || !result ? (
          <motion.div key="ring" exit={{ opacity: 0, scale: 0.94, filter: "blur(6px)" }} transition={{ duration: 0.35 }} className="pt-2">
            <StepRing run={run} />
            {run.error && (
              <div className="glass mx-auto mt-6 max-w-xl rounded-3xl px-5 py-4 text-center" role="alert">
                <p className="font-medium text-ink">{t(run.error)}</p>
                <Link href="/" className="mt-3 inline-flex items-center gap-2 text-sm font-semibold text-accent">
                  <RotateCcw size={15} /> {t("Try again")}
                </Link>
              </div>
            )}
          </motion.div>
        ) : (
          <motion.div key="answer" initial={{ opacity: 0, y: 30 }} animate={{ opacity: 1, y: 0 }} transition={{ type: "spring", stiffness: 140, damping: 20 }}>
            <ResultView result={result} viewLoading={loading} onSimpleChange={onSimpleChange} />
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
