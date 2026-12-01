"""Supported languages: English + Hindi, Marathi, Tamil, Telugu, Kannada. Nothing else."""

LANGUAGES = [
    {"code": "en", "name": "English", "native": "English", "dir": "ltr", "gt": "en", "tts": "en-IN"},
    {"code": "hi", "name": "Hindi", "native": "हिन्दी", "dir": "ltr", "gt": "hi", "tts": "hi-IN"},
    {"code": "mr", "name": "Marathi", "native": "मराठी", "dir": "ltr", "gt": "mr", "tts": "mr-IN"},
    {"code": "ta", "name": "Tamil", "native": "தமிழ்", "dir": "ltr", "gt": "ta", "tts": "ta-IN"},
    {"code": "te", "name": "Telugu", "native": "తెలుగు", "dir": "ltr", "gt": "te", "tts": "te-IN"},
    {"code": "kn", "name": "Kannada", "native": "ಕನ್ನಡ", "dir": "ltr", "gt": "kn", "tts": "kn-IN"},
]
BY_CODE = {l["code"]: l for l in LANGUAGES}

_SCRIPTS = [
    (0x0900, 0x097F, "hi"),   # Devanagari: Hindi or Marathi (refined by the translator's detection)
    (0x0B80, 0x0BFF, "ta"), (0x0C00, 0x0C7F, "te"), (0x0C80, 0x0CFF, "kn"),
]


def detect_language(text: str) -> str:
    """Script-based guess. Devanagari defaults to Hindi; the translator later tells Hindi from Marathi."""
    counts = {}
    for ch in text:
        cp = ord(ch)
        for lo, hi, code in _SCRIPTS:
            if lo <= cp <= hi:
                counts[code] = counts.get(code, 0) + 1
                break
    if not counts:
        return "en"
    return max(counts, key=counts.get)
