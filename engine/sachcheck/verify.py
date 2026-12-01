"""Checks a claim against trusted sources on the web (Tavily) and decides a verdict conservatively.

Signals:
  1. Tavily's sourced answer to "Is it true that <claim>?" (search restricted to trusted sources).
     Its verdict is READ with fixed rules (leading "No"/"Yes", hoax/false/misleading wording).
     Only if the wording is unclear, the local Ollama model classifies the answer text (never the claim).
  2. Headlines of fact-check articles among the sources (e.g. "No, the Rs 2000 note doesn't have a GPS chip").
  3. Optional: a strong match in the local Hindi/Tamil fact-check dataset.
A verdict is given only when the signals agree and the sources are actually about the claim.
Otherwise the answer is "could not confirm". Nothing is guessed.
"""
import re
from concurrent.futures import ThreadPoolExecutor

import httpx
import numpy as np

from . import config, search

FACTCHECK = ["boomlive.in", "altnews.in", "factly.in", "vishvasnews.com", "newschecker.in", "thequint.com",
             "indiatoday.in", "pib.gov.in", "factcheck.afp.com", "youturn.in", "newsmeter.in", "factcrescendo.com",
             "aajtak.in", "newsmobile.in", "digiteye.in", "thelogicalindian.com"]
NEWS = ["thehindu.com", "indianexpress.com", "ndtv.com", "hindustantimes.com", "livemint.com", "theprint.in",
        "scroll.in", "bbc.com", "reuters.com", "apnews.com", "timesofindia.indiatimes.com", "deccanherald.com",
        "economictimes.indiatimes.com", "business-standard.com", "news18.com", "lokmat.com", "dinamani.com",
        "eenadu.net", "prajavani.net", "loksatta.com"]
OFFICIAL = ["who.int", "mohfw.gov.in", "rbi.org.in", "isro.gov.in", "eci.gov.in", "icmr.gov.in", "india.gov.in",
            "nasa.gov", "cdc.gov", "un.org", "uidai.gov.in", "incometax.gov.in"]
TRUSTED = FACTCHECK + NEWS + OFFICIAL

REL_MIN = 0.42          # a source must be at least this close to the claim to count as evidence
_pool = ThreadPoolExecutor(max_workers=4)


def _kind(url: str) -> str:
    host = re.sub(r"^https?://(www\.)?", "", url).split("/")[0]
    if any(host.endswith(d) for d in FACTCHECK):
        return "fact-check"
    if any(host.endswith(d) for d in OFFICIAL):
        return "official"
    return "news"


def _host(url: str) -> str:
    return re.split(r"[/?#]", re.sub(r"^https?://(www\.)?", "", url))[0]


def _tavily(query: str, domains: list[str], answer: bool, max_results: int = 8) -> dict:
    body = {"query": query[:390], "search_depth": "advanced" if answer else "basic", "max_results": max_results,
            "include_domains": domains}
    if answer:
        body.update(include_answer="advanced", chunks_per_source=2)
    r = httpx.post("https://api.tavily.com/search", headers={"Authorization": f"Bearer {config.TAVILY_API_KEY}"},
                   json=body, timeout=25)
    r.raise_for_status()
    return r.json()


# ---------- reading a verdict from the sourced answer ----------
_NEG_START = re.compile(r"^\W*(no\b|false\b|not true\b|this (claim )?is (false|not true|a hoax|fake)|the claim is (false|not true|baseless|a hoax|fake))", re.I)
_POS_START = re.compile(r"^\W*(yes\b|true\b|correct\b|this is (true|correct)|the claim is (true|correct|accurate))", re.I)
_MISLEAD = re.compile(r"\b(misleading|partly (true|false)|partially (true|false|correct)|half[- ]true|out of context|exaggerat\w*|mixed)\b", re.I)
_FALSE = re.compile(r"\b(not supported|no (credible |scientific )?evidence|false|hoax|fake|debunk\w*|myth|baseless|"
                    r"not true|incorrect|unfounded|rumou?rs?|misinformation|no truth|dismissed)\b", re.I)
_UNSURE = re.compile(r"\b(could not (find|be verified|confirm)|no (reliable )?information|unclear|not enough|"
                     r"cannot be (verified|confirmed)|insufficient|no reports?)\b", re.I)


def _first_sentences(t: str, n: int = 2) -> str:
    return " ".join(re.split(r"(?<=[.!?])\s+", t.strip())[:n])


def read_answer(answer: str) -> tuple[str, str]:
    """Return (verdict, how) from the sourced answer text, using fixed rules first."""
    a = (answer or "").strip()
    if not a:
        return "UNVERIFIED", "no answer"
    head = _first_sentences(a, 2)
    if _UNSURE.search(head) and not _NEG_START.match(a) and not _POS_START.match(a):
        return "UNVERIFIED", "rule: sources inconclusive"
    if _NEG_START.match(a):
        return ("MISLEADING" if _MISLEAD.search(head) else "FALSE"), "rule: answer starts with No"
    if _POS_START.match(a):
        return ("MISLEADING" if _MISLEAD.search(head) else "TRUE"), "rule: answer starts with Yes"
    if _MISLEAD.search(head):
        return "MISLEADING", "rule: misleading wording"
    if _FALSE.search(head):
        return "FALSE", "rule: false/hoax wording"
    return _ollama_read(a), "local LLM read the answer"


def _ollama_read(answer: str) -> str:
    """Classify the sourced answer text only (not the user's message). Unclear -> UNVERIFIED."""
    try:
        prompt = ("Below is an answer written from news and fact-check sources about whether a claim is true.\n"
                  "Reply with exactly one word: TRUE (the answer says the claim is true), FALSE (says it is false), "
                  "MISLEADING (says it is partly true or misleading), or UNCLEAR.\n<answer>\n" + answer[:1200] + "\n</answer>")
        r = httpx.post(f"{config.OLLAMA_URL}/api/chat", timeout=20, json={
            "model": config.OLLAMA_MODEL, "stream": False, "keep_alive": "30m", "options": {"temperature": 0},
            "messages": [{"role": "user", "content": prompt}]})
        word = re.findall(r"[A-Z]+", r.json()["message"]["content"].upper())
        word = word[0] if word else ""
        return {"TRUE": "TRUE", "FALSE": "FALSE", "MISLEADING": "MISLEADING"}.get(word, "UNVERIFIED")
    except Exception:
        return "UNVERIFIED"


def clean_answer(answer: str) -> str:
    """Tidy the sourced answer for display: no markdown/citations, at most ~4 sentences."""
    a = re.sub(r"\[[^\]]*\]\([^)]*\)", "", answer or "")
    a = re.sub(r"[*_#`]+", "", a)
    a = re.sub(r"\s+", " ", a).strip()
    parts = re.split(r"(?<=[.!?])\s+", a)
    return " ".join(parts[:4])


def short_reason(answer: str, max_words: int = 30) -> str:
    """One short sentence for Simple mode: the first sentence after a leading Yes/No."""
    a = clean_answer(answer)
    a = re.sub(r"^\W*(yes|no)\W+\s*", "", a, flags=re.I)
    s = re.split(r"(?<=[.!?])\s+", a)[0] if a else ""
    words = s.split()
    s = " ".join(words[:max_words]) + ("…" if len(words) > max_words else "")
    return s[:1].upper() + s[1:]


# "A viral message claims that X. People are sharing it widely." -> "X."
# Text selected on news sites often wraps the claim in reporting words; the claim itself is what gets checked.
_FRAME = re.compile(
    r"^\s*(?:(?:a|an|the|this|one)\s+)?(?:[\w’'-]+\s+){0,6}?"
    r"(?:message|forward|post|video|clip|tweet|claim|rumou?r|picture|photo|image|text|audio)s?"
    r"(?:\s+(?:on|in|from)(?:\s+[\w’'-]+){1,3}?)?"
    r"(?:\s*:|\s+(?:claims?|claimed|says?|said|states?|stated|alleges?|alleged|suggests?|reads?|is claiming)\s*(?::|that\b|,)?)\s*",
    re.I)
_SPREAD = re.compile(r"\b(shar\w*|forward\w*|circulat\w*|viral|doing the rounds)\b", re.I)
_POINTER = re.compile(r"\b(it|this|these|that|the (?:message|post|video|claim|forward|news))\b", re.I)


def core_claim(text: str) -> str:
    t = " ".join(text.split())
    sents = [x for x in re.split(r"(?<=[.!?])\s+", t) if x]
    if len(sents) > 1:  # drop sentences that only talk about the message spreading
        keep = [x for x in sents if not (_SPREAD.search(x) and _POINTER.search(x) and not _FRAME.match(x) and len(x.split()) <= 18)]
        sents = keep or sents
    first = sents[0]
    m = _FRAME.match(first)
    if m and len(first[m.end():].split()) >= 3:
        rest = first[m.end():].strip(" \"“”'‘’")
        sents[0] = rest[:1].upper() + rest[1:]
    out = " ".join(sents).strip()
    return out if len(out.split()) >= 3 else t


def verify(claim_en: str, claim_native: str, src_lang: str, e_native, e_en, embed, dataset_hit: dict | None) -> dict:
    """Returns verdict, confidence, evidence sources and the sourced answer."""
    if not config.TAVILY_API_KEY:
        return {"verdict": "UNVERIFIED", "reason": "Web checking is off (no Tavily key).", "answer": "", "sources": [],
                "relevance": 0.0, "confidence": None, "how": "no key"}
    main = _pool.submit(_tavily, f"Is it true that {claim_en.rstrip('?.!')}?", TRUSTED, True)
    native = _pool.submit(_tavily, claim_native, FACTCHECK, False, 5) if src_lang != "en" else None
    res = main.result()
    results = list(res.get("results", []))
    if native:
        try:
            results += native.result().get("results", [])
        except Exception:
            pass
    answer = res.get("answer") or ""

    # dedupe + relevance (two-way: message as written and in English vs each source)
    seen, srcs = set(), []
    for r in results:
        if r["url"] in seen:
            continue
        seen.add(r["url"])
        srcs.append(r)
    sources = []
    if srcs:
        t = embed([(r.get("title") or "") + ". " + search.clean_snippet(r.get("content") or "")[:300] for r in srcs])
        sn, se = t @ e_native, t @ e_en
        fused = 0.8 * se + 0.2 * sn
        for r, a, b, f in zip(srcs, sn, se, fused):
            kind = _kind(r["url"])
            stance = None
            # a fact-check headline only votes when it is about this same claim, not a related one
            # (e.g. "Taj Mahal is not a Shiva temple" must not count against "Taj Mahal is in Agra")
            if kind == "fact-check" and f >= config.THRESHOLD_STRONG:
                v, _ = search.read_verdict({"claim": r.get("title", ""), "summary": ""})
                stance = v if v != "UNVERIFIED" else None
            sources.append({"url": r["url"], "title": (r.get("title") or "").strip(), "domain": _host(r["url"]),
                            "kind": kind, "stance": stance, "relevance": float(f),
                            "native_pct": round(max(float(a), 0) * 100), "english_pct": round(max(float(b), 0) * 100),
                            "published_at": r.get("published_date")})
        sources.sort(key=lambda s: -s["relevance"])
    relevant = [s for s in sources if s["relevance"] >= REL_MIN]
    top_rel = sources[0]["relevance"] if sources else 0.0

    verdict, how = read_answer(answer)
    votes = {"FALSE": 0, "MISLEADING": 0, "TRUE": 0}
    for s in relevant:
        if s["stance"] in votes:
            votes[s["stance"]] += 1
    if dataset_hit and dataset_hit["score"] >= config.THRESHOLD_STRONG and dataset_hit["verdict"] in votes:
        votes[dataset_hit["verdict"]] += 1
    against = votes["FALSE"] + votes["MISLEADING"]

    reason = None
    if not relevant:
        verdict, reason = "UNVERIFIED", "We couldn't find trusted sources that talk about this claim."
    elif verdict in ("FALSE", "MISLEADING") and votes["TRUE"] > against:
        verdict, reason = "UNVERIFIED", "Trusted sources disagree about this claim."
    elif verdict == "TRUE" and against > votes["TRUE"]:
        verdict, reason = "UNVERIFIED", "Trusted sources disagree about this claim."
    elif verdict == "UNVERIFIED" and against >= 2 and votes["TRUE"] == 0:
        verdict = "MISLEADING" if votes["MISLEADING"] > votes["FALSE"] else "FALSE"
        how = "fact-check headlines agree"
    elif verdict == "UNVERIFIED":
        reason = "The sources we found don't clearly confirm or deny this claim."

    agree = (verdict in ("FALSE", "MISLEADING") and against >= 1) or (verdict == "TRUE" and votes["TRUE"] >= 1)
    confidence = None if verdict == "UNVERIFIED" else ("high" if agree or len(relevant) >= 3 else "medium")
    return {"verdict": verdict, "confidence": confidence, "how": how, "reason": reason, "answer": clean_answer(answer),
            "sources": relevant[:6], "relevance": top_rel, "votes": votes,
            "relevant_count": len(relevant)}
