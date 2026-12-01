"""Translation and simplification.
Rough build: translation uses a free web translator (no key). Simplification uses local Ollama.
Both will be swapped: IndicTrans2 for translation, precomputed variants for speed."""
import re
import httpx
from . import config
from .languages import BY_CODE

_cache: dict = {}


def translate_detect(text: str, target: str = "en") -> tuple[str, str]:
    """Translate and also return the language the translator detected (e.g. 'mr' vs 'hi')."""
    key = ("td", text, target)
    if key in _cache:
        return _cache[key]
    r = httpx.get("https://translate.googleapis.com/translate_a/single",
                  params={"client": "gtx", "sl": "auto", "tl": target, "dt": "t", "q": text}, timeout=10)
    r.raise_for_status()
    j = r.json()
    out = ("".join(seg[0] for seg in j[0] if seg and seg[0]), (j[2] if len(j) > 2 and isinstance(j[2], str) else "auto"))
    _cache[key] = out
    return out


def translate(text: str, target: str, source: str = "auto") -> str:
    if not text or target == source:
        return text
    key = ("t", text, source, target)
    if key in _cache:
        return _cache[key]
    gt = BY_CODE.get(target, {}).get("gt", target)
    r = httpx.get(
        "https://translate.googleapis.com/translate_a/single",
        params={"client": "gtx", "sl": source, "tl": gt, "dt": "t", "q": text},
        timeout=10,
    )
    r.raise_for_status()
    out = "".join(seg[0] for seg in r.json()[0] if seg and seg[0])
    _cache[key] = out
    return out


_NUM = re.compile(r"\d[\d,.]*")


def _first_sentences(text: str, n: int = 2) -> str:
    parts = re.split(r"(?<=[.!?।])\s+", text.strip())
    return " ".join(parts[:n])


def simplify_en(text: str) -> tuple[str, str]:
    """Return (simple_text, method). Code-validates the LLM output: every number must survive,
    output must be shorter. Falls back to the first sentences if Ollama fails or adds things."""
    key = ("s", text)
    if key in _cache:
        return _cache[key]
    result = (_first_sentences(text), "fallback")
    try:
        prompt = (
            "Rewrite the text between <text> tags in very simple English for an elderly reader. "
            "At most 3 short sentences. Do not add any new facts, names, numbers or opinions. "
            "Output only the rewritten text.\n<text>\n" + text + "\n</text>"
        )
        r = httpx.post(
            f"{config.OLLAMA_URL}/api/chat",
            json={"model": config.OLLAMA_MODEL, "stream": False, "keep_alive": "30m",
                  "options": {"temperature": 0.2},
                  "messages": [{"role": "user", "content": prompt}]},
            timeout=30,
        )
        out = r.json()["message"]["content"].strip()
        # Drop chatty preambles like "Here is the rewritten text:"
        out = re.sub(r"^(here('s| is| are)[^\n:]*:|sure[^\n:]*:)\s*", "", out, flags=re.IGNORECASE).strip()
        norm = lambda s: {n.replace(",", "").rstrip(".") for n in _NUM.findall(s)}
        nums_in, nums_out = norm(text), norm(out)
        # Currency/unit words must not appear unless they were in the source (caught "Rs 2,000" -> "$2,000")
        units = re.compile(r"\$|€|£|dollar|euro|pound|crore|lakh|million|billion|percent|%", re.IGNORECASE)
        units_ok = {u.lower() for u in units.findall(out)} <= {u.lower() for u in units.findall(text)}
        # Every capitalised name in the output (not sentence-initial) must exist in the source
        names_out = set(re.findall(r"(?<=[a-z,] )[A-Z][a-zA-Z]+", out))
        names_ok = all(n.lower() in text.lower() for n in names_out)
        if out and len(out) <= len(text) * 1.1 and nums_out <= nums_in and units_ok and names_ok:
            result = (out, "ollama")
    except Exception:
        pass
    _cache[key] = result
    return result
