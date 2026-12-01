"use client";

import { useEffect, useRef, useState } from "react";
import { motion, AnimatePresence } from "motion/react";
import { Check, ChevronDown, Globe } from "lucide-react";
import { usePrefs } from "@/lib/prefs";

/** English, Hindi, Marathi, Tamil, Telugu, Kannada, each in its own script. */
export default function LanguagePicker({ value, onChange, title, align = "end" }) {
  const { languages } = usePrefs();
  const [open, setOpen] = useState(false);
  const ref = useRef(null);

  useEffect(() => {
    if (!open) return;
    const off = (e) => ref.current && !ref.current.contains(e.target) && setOpen(false);
    const esc = (e) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", off);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("mousedown", off);
      document.removeEventListener("keydown", esc);
    };
  }, [open]);

  const current = languages.find((l) => l.code === value);

  return (
    <div ref={ref} className="relative">
      <button
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={title}
        title={title}
        className="flex h-11 items-center gap-2 rounded-full border border-line bg-[var(--glass-strong)] px-3.5 text-sm font-semibold text-ink transition hover:border-accent/40"
      >
        <Globe size={16} className="text-accent" />
        <span>{current?.native || "English"}</span>
        <ChevronDown size={15} className={`text-ink-3 transition ${open ? "rotate-180" : ""}`} />
      </button>
      <AnimatePresence>
        {open && (
          <motion.ul
            role="listbox"
            initial={{ opacity: 0, y: -6, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -6, scale: 0.97 }}
            transition={{ duration: 0.16 }}
            className={`glass-strong absolute z-50 mt-2 w-56 overflow-hidden rounded-3xl p-1.5 ${align === "end" ? "end-0 origin-top-right" : "start-0 origin-top-left"}`}
          >
            {title && <li className="px-3 pb-1 pt-2 text-[0.68rem] font-semibold uppercase eyebrow text-ink-3">{title}</li>}
            {languages.map((l) => (
              <li key={l.code}>
                <button
                  role="option"
                  aria-selected={value === l.code}
                  onClick={() => {
                    onChange(l.code);
                    setOpen(false);
                  }}
                  className={`flex w-full items-center justify-between rounded-2xl px-3 py-2.5 text-start transition ${value === l.code ? "bg-accent-soft" : "hover:bg-[var(--glass)]"}`}
                >
                  <span>
                    <span className="block text-[0.98rem] font-semibold text-ink" lang={l.code}>
                      {l.native}
                    </span>
                    <span className="text-xs text-ink-3">{l.name}</span>
                  </span>
                  {value === l.code && <Check size={16} className="text-accent" />}
                </button>
              </li>
            ))}
          </motion.ul>
        )}
      </AnimatePresence>
    </div>
  );
}
