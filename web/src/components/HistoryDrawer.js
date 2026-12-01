"use client";

import Link from "next/link";
import { motion, AnimatePresence } from "motion/react";
import { Trash2, X, Clock3 } from "lucide-react";
import { usePrefs } from "@/lib/prefs";
import { verdictMeta } from "@/lib/verdicts";
import { useT } from "@/lib/i18n";

export default function HistoryDrawer({ open, onClose }) {
  const { history, clearHistory } = usePrefs();
  const t = useT();
  return (
    <AnimatePresence>
      {open && (
        <>
          <motion.div
            className="fixed inset-0 z-50 bg-black/20 backdrop-blur-[2px]"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
          />
          <motion.aside
            role="dialog"
            aria-label={t("Recent checks")}
            className="glass-strong fixed inset-y-3 end-3 z-50 flex w-[min(92vw,380px)] flex-col rounded-[28px] p-5"
            initial={{ x: 420 }}
            animate={{ x: 0 }}
            exit={{ x: 420 }}
            transition={{ type: "spring", stiffness: 320, damping: 34 }}
          >
            <div className="mb-1 flex items-center justify-between">
              <h2 className="font-display text-xl font-semibold">{t("Recent checks")}</h2>
              <button onClick={onClose} className="grid h-10 w-10 place-items-center rounded-full hover:bg-[var(--glass)]" aria-label={t("Close")}>
                <X size={18} />
              </button>
            </div>
            <p className="mb-4 text-xs text-ink-3">{t("Saved only in this browser.")}</p>
            <ul className="no-scrollbar -mx-1 flex-1 space-y-2 overflow-y-auto px-1">
              {history.length === 0 && (
                <li className="mt-10 flex flex-col items-center gap-2 text-center text-sm text-ink-3">
                  <Clock3 size={28} />
                  {t("Nothing yet. Your checks will show up here.")}
                </li>
              )}
              {history.map((h) => {
                const m = h.verdict ? verdictMeta(h.verdict) : null;
                const Icon = m?.icon;
                return (
                  <li key={h.id}>
                    <Link
                      href={`/r/${h.id}`}
                      onClick={onClose}
                      className="flex gap-3 rounded-2xl border border-line bg-[var(--glass)] p-3 transition hover:border-accent/40"
                    >
                      <span
                        className="mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-full text-white"
                        style={{ background: m ? m.color : "var(--ink-3)" }}
                      >
                        {Icon ? <Icon size={16} /> : "?"}
                      </span>
                      <span className="min-w-0">
                        <span className="line-clamp-2 text-sm font-medium text-ink" dir="auto">
                          {h.text}
                        </span>
                        <span className="text-xs text-ink-3">
                          {m ? `${t(m.label)} · ${h.similarity}%` : ""} · {new Date(h.at).toLocaleString()}
                        </span>
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
            {history.length > 0 && (
              <button
                onClick={clearHistory}
                className="mt-4 flex h-11 items-center justify-center gap-2 rounded-full border border-line text-sm font-semibold text-ink-2 hover:text-ink"
              >
                <Trash2 size={16} /> {t("Clear all")}
              </button>
            )}
          </motion.aside>
        </>
      )}
    </AnimatePresence>
  );
}
