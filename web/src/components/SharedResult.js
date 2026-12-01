"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Loader2 } from "lucide-react";
import { usePrefs } from "@/lib/prefs";
import { getJSON } from "@/lib/sse";
import { useT } from "@/lib/i18n";
import { useResultView } from "./Checker";
import ResultView from "./ResultView";

export default function SharedResult({ id }) {
  const t = useT();
  const { setAnswerLang, setSimple } = usePrefs();
  const [base, setBase] = useState(null);
  const [error, setError] = useState("");
  const { result, loading, onSimpleChange } = useResultView(base);

  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const l = q.get("lang");
    const s = q.get("simple");
    if (l) setAnswerLang(l);
    if (s !== null) setSimple(s === "true");
    getJSON(`/v1/results/${id}?lang=${l || "en"}&simple=${s === "true"}`)
      .then(setBase)
      .catch((e) => setError(e.message));
  }, [id, setAnswerLang, setSimple]);

  return (
    <div className="mx-auto max-w-6xl space-y-6 px-3 pt-10 sm:px-6">
      <Link href="/" className="flex w-fit items-center gap-2 rounded-full px-3 py-2 text-sm font-semibold text-ink-2 hover:text-ink">
        <ArrowLeft size={16} /> {t("Check something else")}
      </Link>
      {!result && !error && (
        <p className="flex items-center justify-center gap-2 py-20 text-ink-2">
          <Loader2 className="animate-spin text-accent" size={18} /> {t("Loading result…")}
        </p>
      )}
      {error && <p className="glass mx-auto max-w-xl rounded-3xl px-5 py-6 text-center text-ink">{t(error)}</p>}
      {result && <ResultView result={result} viewLoading={loading} onSimpleChange={onSimpleChange} />}
    </div>
  );
}
