"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { motion, AnimatePresence, animate, useMotionValue, useTransform } from "motion/react";
import {
  ArrowUpRight, BookOpenText, Check, Download, Hand, Link2, Loader2, MessageCircle, RotateCcw, Sparkles,
  Square, Volume2, Waypoints, BadgeCheck, Newspaper, Landmark,
} from "lucide-react";
import { toPng } from "html-to-image";
import { verdictMeta } from "@/lib/verdicts";
import { usePrefs } from "@/lib/prefs";
import { useT } from "@/lib/i18n";
import { engineFetch } from "@/lib/sse";
import LanguagePicker from "./LanguagePicker";
import Logo from "./Logo";
import Orb from "./Orb";

export default function ResultView({ result, viewLoading, onSimpleChange }) {
  const t = useT();
  const { simple, answerLang, setAnswerLang } = usePrefs();
  const meta = verdictMeta(result.verdict);
  const lang = result.render?.lang || "en";
  const d = result.display;

  return (
    <section className="glass-strong relative mx-auto w-full max-w-5xl overflow-hidden rounded-[32px]" aria-live="polite">
      <div className="pointer-events-none absolute -top-40 start-[-10%] h-80 w-[60%] rounded-full opacity-25 blur-3xl" style={{ background: meta.color }} />

      <div className="relative grid lg:grid-cols-[330px_1fr]">
        {/* ---------- left rail ---------- */}
        <aside className="flex flex-col gap-6 border-line p-6 sm:p-7 lg:border-e">
          <div className="flex items-center gap-4">
            <Orb state="result" color={meta.orb} className="h-28 w-28 shrink-0" />
            <VerdictBadge meta={meta} confidence={result.confidence} t={t} />
          </div>
          {result.sources?.length > 0 && <Gauge value={result.similarity_pct} color={meta.color} t={t} />}
          {result.sources?.length > 0 && <TwoWay tw={result.two_way} t={t} />}
        </aside>

        {/* ---------- answer ---------- */}
        <div className="flex min-w-0 flex-col gap-5 p-6 sm:p-7">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <ModeSwitch simple={simple} onChange={onSimpleChange} t={t} />
            <div className="flex items-center gap-2">
              {viewLoading && <Loader2 size={16} className="animate-spin text-accent" aria-label={t("Updating")} />}
              <ReadAloud key={`${lang}-${d.mode}`} text={plainText(d)} lang={lang} t={t} />
              <LanguagePicker value={answerLang} onChange={setAnswerLang} title={t("Answer language")} />
            </div>
          </div>

          <AnimatePresence mode="wait">
            <motion.div
              key={`${lang}-${d.mode}`}
              initial={{ opacity: 0, y: 8, filter: "blur(6px)" }}
              animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
              exit={{ opacity: 0, y: -6, filter: "blur(6px)" }}
              transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
              lang={lang}
            >
              {d.mode === "simple" ? <SimpleView d={d} meta={meta} /> : <DetailedView d={d} t={t} />}
            </motion.div>
          </AnimatePresence>

          <Sources result={result} t={t} />
          <Actions result={result} meta={meta} t={t} />

          {result.notices?.length > 0 && (
            <ul className="space-y-1 text-xs text-ink-3">
              {result.notices.map((n) => (
                <li key={n}>• {t(n)}</li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </section>
  );
}

function plainText(d) {
  if (d.mode === "simple") return [d.verdict_line, ...(d.points || []), d.checked_by, d.advice].filter(Boolean).join(" ");
  return [d.headline, d.actual_info].filter(Boolean).join(" ");
}

/* ---------------- left rail ---------------- */

function VerdictBadge({ meta, confidence, t }) {
  const Icon = meta.icon;
  return (
    <div className="min-w-0">
      <p className="mb-2 text-[0.68rem] font-semibold uppercase eyebrow text-ink-3">{t("Our verdict")}</p>
      <motion.div
        initial={{ scale: 0.6, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        transition={{ type: "spring", stiffness: 260, damping: 16, delay: 0.1 }}
        className="flex items-center gap-2"
      >
        <Icon size={26} style={{ color: meta.color }} strokeWidth={2.4} />
        <span className="font-display text-[2rem] font-bold leading-none tracking-[-0.03em]" style={{ color: meta.color }}>
          {t(meta.label)}
        </span>
      </motion.div>
      {confidence && (
        <span className="mt-2 inline-block rounded-full bg-[var(--glass)] px-2.5 py-1 text-xs font-semibold text-ink-2 ring-1 ring-line">
          {confidence === "high" ? t("High confidence") : t("Medium confidence")}
        </span>
      )}
    </div>
  );
}

function Gauge({ value, color, t }) {
  const R = 62;
  const C = 2 * Math.PI * R;
  const ARC = 0.75;
  const mv = useMotionValue(0);
  const shown = useTransform(mv, (v) => Math.round(v));
  const dash = useTransform(mv, (v) => `${(C * ARC * v) / 100} ${C}`);
  useEffect(() => {
    const c = animate(mv, value, { duration: 1.2, ease: [0.22, 1, 0.36, 1] });
    return () => c.stop();
  }, [value, mv]);
  return (
    <div className="flex items-center gap-4">
      <div className="relative h-[128px] w-[128px] shrink-0">
        <svg viewBox="0 0 160 160" className="h-full w-full">
          <circle cx="80" cy="80" r={R} fill="none" stroke="var(--line)" strokeWidth="12" strokeLinecap="round" strokeDasharray={`${C * ARC} ${C}`} transform="rotate(135 80 80)" />
          <motion.circle cx="80" cy="80" r={R} fill="none" stroke={color} strokeWidth="12" strokeLinecap="round" style={{ strokeDasharray: dash }} transform="rotate(135 80 80)" />
        </svg>
        <div className="absolute inset-0 grid place-items-center text-center">
          <div className="font-display text-3xl font-bold tabular-nums tracking-tight text-ink">
            <motion.span>{shown}</motion.span>
            <span className="text-lg text-ink-3">%</span>
          </div>
        </div>
      </div>
      <div>
        <p className="text-sm font-semibold text-ink">{t("Similarity")}</p>
        <p className="mt-1 text-xs leading-relaxed text-ink-3">{t("How closely the sources talk about your exact claim. It is not a chance of being true.")}</p>
      </div>
    </div>
  );
}

function Bar({ label, value, win, delay }) {
  return (
    <div>
      <div className="mb-1 flex items-center justify-between text-xs">
        <span className={`flex items-center gap-1.5 ${win ? "font-semibold text-ink" : "text-ink-2"}`}>
          {label}
          {win && <Check size={12} className="text-accent" strokeWidth={3} />}
        </span>
        <span className="font-mono tabular-nums text-ink-2">{value}%</span>
      </div>
      <div className="h-2 overflow-hidden rounded-full bg-[var(--line)]">
        <motion.div
          className="h-full rounded-full"
          style={{ background: win ? "linear-gradient(90deg, var(--accent-2), var(--accent-deep))" : "var(--ink-3)" }}
          initial={{ width: 0 }}
          animate={{ width: `${value}%` }}
          transition={{ duration: 0.9, delay, ease: [0.22, 1, 0.36, 1] }}
        />
      </div>
    </div>
  );
}

function TwoWay({ tw, t }) {
  if (!tw.english_text) return null;
  const winEn = tw.english_pct >= tw.native_pct;
  return (
    <div className="rounded-3xl border border-line bg-[var(--glass)] p-4">
      <p className="mb-3 flex items-center gap-2 text-sm font-semibold text-ink">
        <Waypoints size={16} className="text-accent" /> {t("Two-way match")}
      </p>
      <div className="space-y-3">
        <Bar label={t("As written ({lang})", { lang: tw.source_lang_name })} value={tw.native_pct} win={!winEn} delay={0.2} />
        <Bar label={t("Translated to English")} value={tw.english_pct} win={winEn} delay={0.35} />
      </div>
    </div>
  );
}

/* ---------------- answer ---------------- */

function ModeSwitch({ simple, onChange, t }) {
  return (
    <div className="relative flex rounded-full border border-line bg-[var(--glass)] p-1" role="radiogroup" aria-label={t("Reading level")}>
      {[
        { v: true, label: "Simple", icon: Sparkles },
        { v: false, label: "Detailed", icon: BookOpenText },
      ].map((o) => {
        const active = simple === o.v;
        const Icon = o.icon;
        return (
          <button
            key={o.label}
            role="radio"
            aria-checked={active}
            onClick={() => onChange(o.v)}
            className={`relative flex h-10 items-center gap-1.5 rounded-full px-4 text-sm font-semibold transition-colors ${active ? "text-white" : "text-ink-2 hover:text-ink"}`}
          >
            {active && <motion.span layoutId="mode-pill" className="btn-accent absolute inset-0 rounded-full" transition={{ type: "spring", stiffness: 420, damping: 34 }} />}
            <Icon size={15} className="relative" />
            <span className="relative">{t(o.label)}</span>
          </button>
        );
      })}
    </div>
  );
}

function SimpleView({ d, meta }) {
  const Icon = meta.icon;
  return (
    <div className="rounded-[26px] p-5 sm:p-6" style={{ background: `color-mix(in srgb, ${meta.color} 9%, transparent)`, border: `1px solid color-mix(in srgb, ${meta.color} 22%, transparent)` }}>
      <div className="flex items-start gap-3">
        <Icon size={30} style={{ color: meta.color }} className="mt-1 shrink-0" />
        <p className="font-display text-[1.75rem] font-semibold leading-[1.25] tracking-[-0.01em] text-ink">{d.verdict_line}</p>
      </div>
      {d.points?.map((p) => (
        <p key={p} className="mt-4 text-[1.2rem] leading-[1.7] text-ink">
          {p}
        </p>
      ))}
      {d.checked_by && <p className="mt-3 text-base text-ink-2">{d.checked_by}</p>}
      <p className="mt-5 flex items-center gap-2.5 rounded-2xl bg-[var(--glass-strong)] px-4 py-3 text-[1.1rem] font-semibold text-ink">
        <Hand size={22} style={{ color: meta.color }} className="shrink-0" />
        {d.advice}
      </p>
    </div>
  );
}

function DetailedView({ d, t }) {
  return (
    <div className="space-y-4">
      <p className="font-display text-xl font-semibold leading-snug text-ink">{d.headline}</p>
      {d.actual_info && (
        <div>
          <p className="mb-1 text-[0.68rem] font-semibold uppercase eyebrow text-ink-3">{t("What the sources say")}</p>
          <p className="text-[1.03rem] leading-[1.8] text-ink">{d.actual_info}</p>
        </div>
      )}
      <figure className="rounded-2xl border-s-[3px] border-accent bg-[var(--glass)] px-4 py-3">
        <figcaption className="mb-1 text-[0.68rem] font-semibold uppercase eyebrow text-ink-3">{t("The claim we checked")}</figcaption>
        <blockquote className="text-[0.98rem] leading-relaxed text-ink">“{d.claim}”</blockquote>
      </figure>
    </div>
  );
}

const KIND = { "fact-check": { label: "Fact-check", icon: BadgeCheck }, news: { label: "News", icon: Newspaper }, official: { label: "Official", icon: Landmark } };

function Sources({ result, t }) {
  const titles = result.display.source_titles || [];
  if (!result.sources?.length) {
    return (
      <ul className="grid gap-2 text-sm text-ink-2 sm:grid-cols-3">
        {["Paste the exact words from the forward", "Try the screenshot or voice note instead", "Check again later: it may not be reported yet"].map((x) => (
          <li key={x} className="rounded-2xl border border-line bg-[var(--glass)] px-3.5 py-3">
            {t(x)}
          </li>
        ))}
      </ul>
    );
  }
  return (
    <div>
      <p className="mb-2 text-[0.68rem] font-semibold uppercase eyebrow text-ink-3">{t("Sources we checked")}</p>
      <ul className="grid gap-2 sm:grid-cols-2">
        {result.sources.map((s, i) => {
          const k = KIND[s.kind] || KIND.news;
          const KIcon = k.icon;
          return (
            <li key={s.url}>
              <a href={s.url} target="_blank" rel="noreferrer" className="group flex h-full gap-3 rounded-2xl border border-line bg-[var(--glass)] p-3 transition hover:-translate-y-0.5 hover:border-accent/40">
                <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-accent-soft text-accent-deep dark:text-accent-2">
                  <KIcon size={17} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="line-clamp-2 text-sm font-semibold leading-snug text-ink" lang={result.render.lang}>
                    {titles[i] || s.title}
                  </span>
                  <span className="mt-1 flex items-center gap-1.5 text-xs text-ink-3">
                    {s.domain} · {t(k.label)}
                  </span>
                </span>
                <ArrowUpRight size={16} className="shrink-0 text-ink-3 transition group-hover:text-accent" />
              </a>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/* ---------------- read aloud (Sarvam voices for all 6 languages) ---------------- */

function ReadAloud({ text, lang, t }) {
  const [state, setState] = useState("idle"); // idle | loading | playing | error
  const audioRef = useRef(null);
  useEffect(() => () => audioRef.current?.pause(), []);

  async function toggle() {
    if (state === "playing") {
      audioRef.current?.pause();
      setState("idle");
      return;
    }
    setState("loading");
    try {
      const r = await engineFetch("/v1/tts", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text, lang }) });
      if (!r.ok) throw new Error();
      const url = URL.createObjectURL(await r.blob());
      const a = new Audio(url);
      audioRef.current = a;
      a.onended = () => setState("idle");
      await a.play();
      setState("playing");
    } catch {
      setState("error");
    }
  }
  return (
    <button
      onClick={toggle}
      className={`flex h-11 items-center gap-2 rounded-full px-4 text-sm font-semibold transition ${state === "playing" ? "btn-accent" : "border border-line bg-[var(--glass)] text-ink hover:border-accent/40"}`}
      aria-pressed={state === "playing"}
      title={state === "error" ? t("Read-aloud is unavailable right now.") : t("Read aloud")}
    >
      {state === "loading" ? <Loader2 size={16} className="animate-spin" /> : state === "playing" ? <Square size={14} fill="currentColor" /> : <Volume2 size={16} />}
      <span className="hidden sm:inline">{state === "playing" ? t("Stop") : t("Read aloud")}</span>
    </button>
  );
}

/* ---------------- share ---------------- */

function Actions({ result, meta, t }) {
  const cardRef = useRef(null);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const d = result.display;
  const shareUrl = typeof window !== "undefined" ? `${window.location.origin}/r/${result.id}?lang=${result.render.lang}&simple=${result.render.simple}` : "";
  const top = result.sources?.[0];
  const msg = `${plainText(d)}\n${top ? top.url : ""}\n— SachCheck`;

  async function saveImage() {
    setBusy(true);
    try {
      const url = await toPng(cardRef.current, { pixelRatio: 2, cacheBust: true });
      const a = document.createElement("a");
      a.href = url;
      a.download = `sachcheck-${result.id}.png`;
      a.click();
    } finally {
      setBusy(false);
    }
  }
  const btn = "flex h-11 items-center gap-2 rounded-full border border-line bg-[var(--glass)] px-4 text-sm font-semibold text-ink transition hover:-translate-y-0.5 hover:border-accent/40";
  return (
    <div className="flex flex-wrap gap-2">
      <a href={`https://wa.me/?text=${encodeURIComponent(msg)}`} target="_blank" rel="noreferrer" className="btn-accent flex h-11 items-center gap-2 rounded-full px-4 text-sm font-semibold">
        <MessageCircle size={16} /> {t("Send on WhatsApp")}
      </a>
      <button onClick={saveImage} className={btn} disabled={busy}>
        {busy ? <Loader2 size={16} className="animate-spin" /> : <Download size={16} />} {t("Save as image")}
      </button>
      <button
        onClick={async () => {
          await navigator.clipboard.writeText(shareUrl);
          setCopied(true);
          setTimeout(() => setCopied(false), 1600);
        }}
        className={btn}
      >
        {copied ? <Check size={16} className="text-accent" /> : <Link2 size={16} />} {copied ? t("Copied") : t("Copy link")}
      </button>
      <Link href="/" className={btn}>
        <RotateCcw size={16} /> {t("Check another")}
      </Link>

      {/* off-screen card rendered to PNG in the browser (keeps Indian-script shaping correct) */}
      <div className="pointer-events-none fixed start-[-10000px] top-0" aria-hidden>
        <div ref={cardRef} lang={result.render.lang} style={{ width: 540, padding: 36, borderRadius: 32, background: "linear-gradient(160deg,#fff7f0,#ffe2cc)", color: "#2a1a10", fontFamily: "var(--sans)" }}>
          <Logo size={34} />
          <div style={{ marginTop: 28, display: "inline-flex", alignItems: "center", gap: 10, padding: "8px 16px", borderRadius: 999, background: meta.orb, color: "#fff", fontWeight: 800, fontSize: 22 }}>
            {t(meta.label)}
          </div>
          <p style={{ marginTop: 22, fontSize: 26, fontWeight: 700, lineHeight: 1.35 }}>{d.verdict_line || d.headline}</p>
          <p style={{ marginTop: 12, fontSize: 19, lineHeight: 1.6 }}>{d.points?.[0] || d.actual_info?.slice(0, 280)}</p>
          {top && <p style={{ marginTop: 18, fontSize: 15, color: "#6e5646" }}>{top.domain}</p>}
        </div>
      </div>
    </div>
  );
}
