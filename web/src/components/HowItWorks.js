"use client";

import { motion } from "motion/react";
import { Globe2, Languages, Lock, PenLine, Scale, ScanText, ShieldAlert, Waypoints } from "lucide-react";
import { useT } from "@/lib/i18n";

const STEPS_INFO = [
  { icon: ScanText, title: "Read & detect", body: "We read your text, the words in a screenshot, or the speech in a voice note or video, and detect the language." },
  { icon: Languages, title: "Translate to English", body: "The message is also translated to English, so it can be compared with sources in English as well as in your language." },
  { icon: Waypoints, title: "Compare both ways", body: "Your words as written and in English are both compared with what the sources say, so nothing is lost in translation." },
  { icon: Globe2, title: "Check trusted sources", body: "We search only trusted sources: Indian fact-checkers, major news organisations and official sites such as PIB, RBI, ISRO and WHO." },
  { icon: Scale, title: "Weigh the evidence", body: "A verdict is given only when the sources clearly agree and are actually about your claim. If they don’t, we say we couldn’t confirm it." },
  { icon: PenLine, title: "Answer in your language", body: "You get the verdict, the reason and the sources in English, Hindi, Marathi, Tamil, Telugu or Kannada, in Simple or Detailed form, and can have it read aloud." },
];

export default function HowItWorks() {
  const t = useT();
  return (
    <div className="mx-auto max-w-5xl px-4 pt-14">
      <motion.h1 initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="font-display text-[clamp(2.2rem,5vw,3.8rem)] font-semibold leading-[1.1] tracking-[-0.03em]">
        {t("We don’t guess.")}
        <br />
        <span className="text-accent">{t("We check what trusted sources say.")}</span>
      </motion.h1>
      <p className="mt-5 max-w-2xl text-lg leading-relaxed text-ink-2">
        {t("SachCheck looks up your forward in trusted news, fact-check and government sources, and only gives a verdict when they clearly agree.")}
      </p>

      <ol className="mt-12 grid gap-3 md:grid-cols-2">
        {STEPS_INFO.map((s, i) => {
          const Icon = s.icon;
          return (
            <motion.li key={s.title} initial={{ opacity: 0, y: 16 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true }} transition={{ delay: i * 0.05 }} className="glass flex gap-4 rounded-[26px] p-5">
              <span className="btn-accent grid h-11 w-11 shrink-0 place-items-center rounded-2xl">
                <Icon size={19} />
              </span>
              <div>
                <p className="font-mono text-xs text-ink-3">{t("Step {a} of {b}", { a: i + 1, b: STEPS_INFO.length })}</p>
                <h3 className="font-display text-lg font-semibold">{t(s.title)}</h3>
                <p className="mt-1 text-[0.95rem] leading-relaxed text-ink-2">{t(s.body)}</p>
              </div>
            </motion.li>
          );
        })}
      </ol>

      <section className="mt-12 grid gap-4 md:grid-cols-2">
        <div className="glass rounded-[26px] p-6">
          <h3 className="flex items-center gap-2 font-display text-lg font-semibold">
            <Lock size={17} className="text-accent" /> {t("Privacy")}
          </h3>
          <ul className="mt-3 space-y-2 text-[0.95rem] leading-relaxed text-ink-2">
            <li>{t("Uploads are processed in memory and discarded. We don’t keep your messages.")}</li>
            <li>{t("Your history lives only in your browser.")}</li>
            <li>{t("To check a message, its text is sent to a web search service and a translation service. Voice notes are transcribed by Sarvam.")}</li>
          </ul>
        </div>
        <div className="glass rounded-[26px] p-6">
          <h3 className="flex items-center gap-2 font-display text-lg font-semibold">
            <ShieldAlert size={17} className="text-accent" /> {t("Limits, honestly")}
          </h3>
          <ul className="mt-3 space-y-2 text-[0.95rem] leading-relaxed text-ink-2">
            <li>{t("“Not confirmed” never means true. It means trusted sources haven’t clearly covered it yet.")}</li>
            <li>{t("Very new claims may not be reported yet. Check again later.")}</li>
            <li>{t("Translations are machine-made. Always open the sources for important decisions.")}</li>
          </ul>
        </div>
      </section>
    </div>
  );
}
