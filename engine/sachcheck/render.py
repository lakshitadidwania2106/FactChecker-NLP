"""User-facing text in the chosen language and reading level. Every sentence is fixed wording or comes from
the sourced answer / the user's claim, translated. Nothing is invented here.

Detailed: our verdict, the sourced explanation, the claim we checked, source titles.
Simple:   one-line verdict, one short sentence of why, how many sources, what to do."""
from concurrent.futures import ThreadPoolExecutor

from . import textops, verify

_pool = ThreadPoolExecutor(max_workers=8)
_cache: dict = {}

VERDICT_LINE = {
    "FALSE": "This message is false.",
    "MISLEADING": "This message is misleading.",
    "TRUE": "This message is true.",
    "UNVERIFIED": "We could not confirm this message.",
}
ADVICE = {
    "FALSE": "Please don't forward it.",
    "MISLEADING": "Don't forward it without the full facts.",
    "TRUE": "It is okay to share.",
    "UNVERIFIED": "Don't forward it until it is confirmed.",
}
HEADLINE = {
    "FALSE": "Our verdict: this claim is false.",
    "MISLEADING": "Our verdict: this claim is misleading.",
    "TRUE": "Our verdict: this claim is true.",
    "UNVERIFIED": "Our verdict: we could not confirm this claim.",
}


def _tr_many(texts: list[str], lang: str) -> list[str]:
    if lang == "en":
        return texts
    futs = [_pool.submit(textops.translate, t, lang, "en") if t else None for t in texts]
    return [f.result() if f else "" for f in futs]


def render(rec: dict, lang: str, simple: bool) -> dict:
    key = (rec["id"], lang, simple)
    if key in _cache:
        return _cache[key]
    v = rec["verdict"]
    n = len(rec["sources"])
    answer = rec["answer_en"] or ""
    reason = rec.get("reason") or ""
    titles = [s["title"] for s in rec["sources"]]

    if simple:
        why = verify.short_reason(answer) if answer and v != "UNVERIFIED" else reason
        checked = (f"We checked {n} trusted source{'s' if n != 1 else ''}." if n
                   else "We searched trusted news and fact-check sites.")
        texts = [VERDICT_LINE[v], why, checked, ADVICE[v]]
    else:
        explain = answer if (answer and v != "UNVERIFIED") else (reason + (" " + answer if answer else "")).strip()
        texts = [HEADLINE[v], explain, rec["claim_en"]]
    notices = []
    try:
        t = _tr_many(texts + titles, lang)
    except Exception:
        t, notices = texts + titles, ["Translation unavailable right now, showing English."]
    body, ttl = t[: len(texts)], t[len(texts):]

    if simple:
        out = {"mode": "simple", "verdict_line": body[0], "points": [p for p in [body[1]] if p],
               "checked_by": body[2] or None, "advice": body[3]}
    else:
        out = {"mode": "detailed", "headline": body[0], "actual_info": body[1], "claim": body[2]}
    out["source_titles"] = ttl
    out["lang"] = lang
    out["notices"] = notices
    _cache[key] = out
    return out
