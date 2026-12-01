import re
import json
import os
from pathlib import Path

from dotenv import load_dotenv

ROOT = Path(__file__).resolve().parents[2]
ENGINE = Path(__file__).resolve().parents[1]
load_dotenv(ROOT / ".env")

DATA_DIR = ENGINE / "data"
MODELS_DIR = ENGINE / "models"

TAVILY_API_KEY = os.getenv("TAVILY_API_KEY", "")
SARVAM_API_KEY = os.getenv("SARVAM_API_KEY", "")
EMBED_MODEL = os.getenv("EMBED_MODEL", "sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2")

# Thresholds: tuned on Kazemi pairs by scripts/tune_thresholds.py; env vars override.
_tuned = {}
if (DATA_DIR / "thresholds.json").exists():
    _tuned = json.loads((DATA_DIR / "thresholds.json").read_text())
THRESHOLD_POSSIBLE = float(os.getenv("THRESHOLD_POSSIBLE") or _tuned.get("possible", 0.60))
THRESHOLD_STRONG = float(os.getenv("THRESHOLD_STRONG") or _tuned.get("strong", 0.75))
FUSION = _tuned.get("fusion", {"type": "blend", "w_english": 0.7})
THRESHOLDS_SOURCE = "env" if os.getenv("THRESHOLD_POSSIBLE") else ("tuned on Kazemi pairs" if _tuned else "placeholder")

OLLAMA_URL = os.getenv("OLLAMA_URL", "http://localhost:11434")
OLLAMA_MODEL = os.getenv("OLLAMA_MODEL", "llama3.2:1b")

STT_PROVIDER = os.getenv("STT_PROVIDER", "auto")        # auto | sarvam | whisper
SARVAM_MODEL = os.getenv("SARVAM_MODEL", "saaras:v3")
WHISPER_MODEL = os.getenv("WHISPER_MODEL", "small")
WHISPER_COMPUTE = os.getenv("WHISPER_COMPUTE", "int8")
TESSDATA = os.getenv("TESSDATA_PREFIX", str(MODELS_DIR / "tessdata"))

MAX_IMAGE_MB = float(os.getenv("MAX_IMAGE_MB", 10))
MAX_AUDIO_MB = float(os.getenv("MAX_AUDIO_MB", 50))
MAX_VIDEO_MB = float(os.getenv("MAX_VIDEO_MB", 150))
MAX_AUDIO_SECONDS = float(os.getenv("MAX_AUDIO_SECONDS", 600))
MAX_VIDEO_SECONDS = float(os.getenv("MAX_VIDEO_SECONDS", 180))

# IFCN-signatory / established fact-check sites searched through Tavily
FACTCHECK_DOMAINS = [
    "boomlive.in", "altnews.in", "factly.in", "vishvasnews.com", "newschecker.in",
    "thequint.com", "indiatoday.in", "factcheck.afp.com", "newsmeter.in",
    "youturn.in", "factcrescendo.com", "digiteye.in", "newsmobile.in", "pib.gov.in", "aajtak.in",
]

# Who may call the engine from a browser: local site, the Chrome extension, Vercel/Netlify deployments,
# plus anything in ALLOWED_ORIGINS (comma-separated, e.g. a custom domain).
_extra = [o.strip() for o in os.getenv("ALLOWED_ORIGINS", "").split(",") if o.strip()]
CORS_ORIGIN_REGEX = r"chrome-extension://.*|https://[\w.-]+\.(?:vercel\.app|netlify\.app)" + "".join("|" + re.escape(o) for o in _extra)
