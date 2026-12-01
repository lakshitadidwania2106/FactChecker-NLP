"""Build web/src/lib/ui-strings.json: every UI string in the website, translated into hi, mr, ta, te, kn.

Collects t("..."), tr(x, "..."), and label/title/body: "..." strings from web/src, plus user-facing messages
from the engine (errors, notices). Resumable: existing translations are kept. Placeholders like {n} must
survive translation, otherwise English is kept for that string.

Usage: .venv/bin/python scripts/build_ui_strings.py
"""
import json
import re
import sys
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from sachcheck import textops  # noqa: E402

ROOT = Path(__file__).resolve().parents[2]
WEB = ROOT / "web" / "src"
OUT = WEB / "lib" / "ui-strings.json"
EXT = ROOT / "extension"
EXT_OUT = EXT / "strings.js"   # the browser extension gets the same table
LANGS = ["hi", "mr", "ta", "te", "kn"]

STR = r'"((?:[^"\\]|\\.)*)"'
PATTERNS = [
    re.compile(r"\bt\(\s*" + STR),
    re.compile(r"\btr\(\s*[\w.]+\s*,\s*" + STR),
    re.compile(r"\b(?:label|title|body):\s*" + STR),
]
EXT_PATTERNS = [
    re.compile(r"\bt\(\s*" + STR),
    re.compile(r"\b(?:message|error|label|ttsError|notice):\s*" + STR),
    re.compile(r'data-t="([^"]+)"'),
]
ENGINE_PATTERNS = [
    re.compile(r"MediaError\(\s*f?" + STR),
    re.compile(r"HTTPException\(\s*\d+\s*,\s*" + STR),
    re.compile(r"notices\.append\(\s*" + STR),
    re.compile(r'"reason":\s*' + STR),
    re.compile(r'reason\s*=\s*"UNVERIFIED",\s*' + STR),
    re.compile(r'"message":\s*' + STR),
]


# strings used through variables (not visible to the patterns above)
EXTRA = ["Paste the exact words from the forward", "Try the screenshot or voice note instead",
         "Check again later: it may not be reported yet", "What we heard", "Text we read", "In English",
         "Check", "How it works",
         # browser extension strings passed through variables
         "Something went wrong. Please try again.", "Ready", "Engine offline", "Detected", "Minimise",
         "The check couldn't start. Please try again.", "Couldn’t check this", "Open full result"]


# Hand-written fixes for short phrases machine translation gets wrong (headline, buttons)
OVERRIDES = {
    "hi": {"Our verdict": "हमारा निष्कर्ष", "Got a forward?": "कोई फॉरवर्ड आया है?", "Check if it’s": "जाँचें, क्या यह", "?": "है?",
           "Check it": "जाँचें", "Check": "जाँच", "How it works": "यह कैसे काम करता है", "Step {a} of {b}": "चरण {a} / {b}", "checking…": "जाँच रहे हैं…",
           "Select text": "टेक्स्ट चुनें", "Select area": "हिस्सा चुनें", "Check this area": "यह हिस्सा जाँचें", "Redraw": "फिर से बनाएँ",
           "Open full result": "पूरा नतीजा खोलें", "Same as the text": "जिस भाषा में टेक्स्ट है", "Minimise": "छोटा करें", "Detected": "पहचानी गई भाषा"},
    "mr": {"Our verdict": "आमचा निष्कर्ष", "Got a forward?": "फॉरवर्ड आला आहे?", "Check if it’s": "तपासा, हे", "?": "आहे का?",
           "Check it": "तपासा", "Check": "तपासणी", "How it works": "हे कसे काम करते", "checking…": "तपासत आहे…"},
    "ta": {"Our verdict": "எங்கள் முடிவு", "Got a forward?": "ஃபார்வர்டு வந்ததா?", "Check if it’s": "சரிபாருங்கள்: இது", "?": "தானா?",
           "Check it": "சரிபார்", "Check": "சரிபார்ப்பு", "How it works": "இது எப்படி வேலை செய்கிறது", "checking…": "சரிபார்க்கிறது…"},
    "te": {"Our verdict": "మా నిర్ణయం", "Got a forward?": "ఫార్వర్డ్ వచ్చిందా?", "Check if it’s": "తనిఖీ చేయండి: ఇది", "?": "?",
           "Check it": "తనిఖీ చేయండి", "Check": "తనిఖీ", "How it works": "ఇది ఎలా పనిచేస్తుంది", "checking…": "తనిఖీ చేస్తోంది…"},
    "kn": {"Our verdict": "ನಮ್ಮ ತೀರ್ಮಾನ", "Got a forward?": "ಫಾರ್ವರ್ಡ್ ಬಂದಿದೆಯೇ?", "Check if it’s": "ಪರಿಶೀಲಿಸಿ: ಇದು", "?": "?",
           "Check it": "ಪರಿಶೀಲಿಸಿ", "Check": "ಪರಿಶೀಲನೆ", "How it works": "ಇದು ಹೇಗೆ ಕೆಲಸ ಮಾಡುತ್ತದೆ", "checking…": "ಪರಿಶೀಲಿಸುತ್ತಿದೆ…",
           "Select text": "ಪಠ್ಯ ಆಯ್ಕೆಮಾಡಿ", "Select area": "ಭಾಗ ಆಯ್ಕೆಮಾಡಿ", "Check this area": "ಈ ಭಾಗ ಪರಿಶೀಲಿಸಿ", "Redraw": "ಮತ್ತೆ ಎಳೆಯಿರಿ",
           "Open full result": "ಪೂರ್ಣ ಫಲಿತಾಂಶ ತೆರೆಯಿರಿ", "Same as the text": "ಪಠ್ಯದ ಭಾಷೆಯಲ್ಲೇ", "Minimise": "ಚಿಕ್ಕದಾಗಿಸಿ", "Detected": "ಗುರುತಿಸಿದ ಭಾಷೆ"},
}


def collect() -> list[str]:
    found = set(EXTRA)
    for f in WEB.rglob("*.js"):
        s = f.read_text(encoding="utf-8")
        for p in PATTERNS:
            for m in p.finditer(s):
                found.add(m.group(1).encode().decode("unicode_escape").encode("latin1").decode("utf-8"))
    for f in [*EXT.glob("*.js"), *EXT.glob("*.html")]:
        if f.name == "strings.js":
            continue
        s = f.read_text(encoding="utf-8")
        for p in EXT_PATTERNS:
            for m in p.finditer(s):
                found.add(m.group(1))
    for f in (ROOT / "engine" / "sachcheck").glob("*.py"):
        s = f.read_text(encoding="utf-8")
        for p in ENGINE_PATTERNS:
            for m in p.finditer(s):
                if "{" not in m.group(1):
                    found.add(m.group(1))
    return sorted(x for x in found if re.search(r"[A-Za-z]{2}", x) and not x.startswith(("/", "http")))


def main():
    strings = collect()
    data = json.loads(OUT.read_text(encoding="utf-8")) if OUT.exists() and OUT.read_text().strip() not in ("", "{}") else {}
    for lang in LANGS:
        data.setdefault(lang, {})
    for lang in LANGS:  # brand name must stay as is
        for k in [k for k, v in data[lang].items() if "SachCheck" in k and "SachCheck" not in v]:
            del data[lang][k]
    jobs = [(lang, s) for lang in LANGS for s in strings if s not in data[lang]]
    print(f"{len(strings)} strings, {len(jobs)} translations to make")

    def work(job):
        lang, s = job
        for attempt in range(3):
            try:
                out = textops.translate(s.replace("SachCheck", "__SC__"), lang, "en").replace("__SC__", "SachCheck")
                ph = set(re.findall(r"\{\w+\}", s))
                if ph and set(re.findall(r"\{\w+\}", out)) != ph:
                    return lang, s, None          # placeholder lost: keep English for this one
                return lang, s, out
            except Exception:
                time.sleep(2 * (attempt + 1))
        return lang, s, None

    with ThreadPoolExecutor(max_workers=4) as ex:
        for i, (lang, s, out) in enumerate(ex.map(work, jobs), 1):
            if out:
                data[lang][s] = out
            if i % 50 == 0:
                print(f"  {i}/{len(jobs)}", flush=True)
    for lang, fixes in OVERRIDES.items():
        data[lang].update(fixes)
    OUT.write_text(json.dumps(data, ensure_ascii=False, indent=1), encoding="utf-8")
    EXT_OUT.write_text("// Generated by engine/scripts/build_ui_strings.py. Do not edit.\nglobalThis.SC_STRINGS = "
                       + json.dumps(data, ensure_ascii=False) + ";\n", encoding="utf-8")
    print("wrote", OUT, {l: len(v) for l, v in data.items()})


if __name__ == "__main__":
    main()
