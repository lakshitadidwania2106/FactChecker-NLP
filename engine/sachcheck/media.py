"""Images (OCR), audio (speech to text) and video (audio track + on-screen text)."""
import io
import os
import re
import wave
from concurrent.futures import ThreadPoolExecutor

import av
import httpx
import numpy as np
from PIL import Image, ImageOps

from . import config

os.environ.setdefault("TESSDATA_PREFIX", config.TESSDATA)
import pytesseract  # noqa: E402

SR = 16000
_whisper = None
_pool = ThreadPoolExecutor(max_workers=3)


class MediaError(Exception):
    """Message is shown to the user, so keep it friendly."""


# ---------- file type sniffing (magic bytes, not extensions) ----------
def sniff(data: bytes, content_type: str = "") -> str:
    head = data[:16]
    if head.startswith(b"\x89PNG") or head[:3] == b"\xff\xd8\xff" or head[:4] == b"GIF8" or \
            (head[:4] == b"RIFF" and data[8:12] == b"WEBP"):
        return "image"
    if head[:4] == b"RIFF" and data[8:12] == b"WAVE":
        return "audio"
    if head[:4] == b"OggS" or head[:3] == b"ID3" or head[:2] in (b"\xff\xfb", b"\xff\xf3", b"\xff\xf2") or \
            head[:4] == b"fLaC":
        return "audio"
    if data[4:8] == b"ftyp" or head[:4] == b"\x1aE\xdf\xa3":    # mp4/m4a/mov, webm/mkv
        # container: decide by streams
        try:
            with av.open(io.BytesIO(data)) as c:
                return "video" if any(s.type == "video" for s in c.streams) else "audio"
        except Exception:
            pass
        return "video" if content_type.startswith("video") else "audio"
    raise MediaError("That file type isn't supported. Try a PNG/JPG screenshot, an audio file (mp3, m4a, ogg, wav) or a video (mp4, webm).")


# ---------- OCR ----------
_SCRIPT_LANGS = {
    "Latin": "eng", "Devanagari": "hin+mar+eng", "Tamil": "tam+eng", "Telugu": "tel+eng", "Bengali": "ben+asm+eng",
    "Kannada": "kan+eng", "Malayalam": "mal+eng", "Gujarati": "guj+eng", "Gurmukhi": "pan+eng",
    "Oriya": "ori+eng", "Arabic": "urd+eng",
}
_UI_JUNK = re.compile(r"^\W{0,3}\w?\W{0,2}\s*(forwarded( many times)?|↪.*|\d{1,2}:\d{2}\s*(am|pm)?|✓+|read more|today|yesterday|"
                      r"\d+ (new )?messages?|type a message)$", re.IGNORECASE)


def _prep(img: Image.Image) -> Image.Image:
    img = ImageOps.exif_transpose(img).convert("L")
    w, h = img.size
    if max(w, h) > 2400:
        s = 2400 / max(w, h); img = img.resize((int(w * s), int(h * s)))
    elif w < 1000:
        img = img.resize((w * 2, h * 2))
    return img


def ocr_image(img: Image.Image) -> str:
    img = _prep(img)
    langs = "eng+hin"
    try:
        osd = pytesseract.image_to_osd(img, output_type=pytesseract.Output.DICT)
        langs = _SCRIPT_LANGS.get(osd.get("script"), langs)
    except Exception:
        pass
    text = pytesseract.image_to_string(img, lang=langs, config="--psm 6", timeout=25)
    lines = [l.strip() for l in text.splitlines()]
    lines = [l for l in lines if len(l) > 2 and not _UI_JUNK.match(l)]
    return "\n".join(lines).strip()


def ocr_bytes(data: bytes) -> str:
    try:
        img = Image.open(io.BytesIO(data))
        img.load()
    except Exception:
        raise MediaError("Couldn't open that image. Try a PNG or JPG screenshot.")
    return ocr_image(img)


# ---------- audio decode ----------
def decode_audio(data: bytes, max_seconds: float) -> np.ndarray:
    try:
        container = av.open(io.BytesIO(data))
    except Exception:
        raise MediaError("Couldn't read that audio/video file.")
    with container:
        if not container.streams.audio:
            raise MediaError("This file has no audio track.")
        res = av.AudioResampler(format="s16", layout="mono", rate=SR)
        chunks, total = [], 0
        for frame in container.decode(audio=0):
            for f in res.resample(frame):
                arr = f.to_ndarray().reshape(-1)
                chunks.append(arr); total += len(arr)
            if total > max_seconds * SR:
                raise MediaError(f"That clip is longer than {int(max_seconds // 60)} minutes. Please trim it.")
        for f in res.resample(None):
            chunks.append(f.to_ndarray().reshape(-1))
    if not chunks:
        raise MediaError("No audio found in this file.")
    return np.concatenate(chunks).astype(np.float32) / 32768.0


def _wav_bytes(pcm: np.ndarray) -> bytes:
    buf = io.BytesIO()
    with wave.open(buf, "wb") as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR)
        w.writeframes((np.clip(pcm, -1, 1) * 32767).astype(np.int16).tobytes())
    return buf.getvalue()


def waveform_peaks(pcm: np.ndarray, n: int = 600) -> list[float]:
    if not len(pcm):
        return []
    step = max(1, len(pcm) // n)
    trimmed = np.abs(pcm[: step * (len(pcm) // step)]).reshape(-1, step).max(1)
    m = trimmed.max() or 1
    return [round(float(x / m), 3) for x in trimmed[:n]]


# ---------- speech to text ----------
def _sarvam(pcm: np.ndarray) -> tuple[str, str | None]:
    r = httpx.post(
        "https://api.sarvam.ai/speech-to-text",
        headers={"api-subscription-key": config.SARVAM_API_KEY},
        files={"file": ("chunk.wav", _wav_bytes(pcm), "audio/wav")},
        data={"model": config.SARVAM_MODEL, "mode": "transcribe", "language_code": "unknown"},
        timeout=40,
    )
    if r.status_code >= 400:
        raise RuntimeError(f"sarvam {r.status_code}")
    j = r.json()
    return (j.get("transcript") or "").strip(), j.get("language_code")


def transcribe(pcm: np.ndarray):
    """Sarvam speech-to-text (Saaras v3) in 25 s chunks. Yields one segment per sentence."""
    if not config.SARVAM_API_KEY:
        raise MediaError("Voice checking needs a Sarvam API key in .env (SARVAM_API_KEY).")
    chunk = 25 * SR                           # Sarvam REST accepts up to 30 s per request
    for i in range(0, len(pcm), chunk):
        part = pcm[i:i + chunk]
        if len(part) < SR * 0.6:
            continue
        try:
            text, lang = _sarvam(part)
        except Exception:
            raise MediaError("Couldn't transcribe the audio right now. Please try again in a moment.")
        if text:
            start, span = i / SR, len(part) / SR
            sents = [x for x in re.split(r"(?<=[.!?।॥])\s+", text) if x.strip()]
            total = sum(len(x) for x in sents) or 1
            pos = 0
            for x in sents:
                a = start + span * pos / total
                pos += len(x)
                yield {"start_s": round(a, 2), "end_s": round(start + span * pos / total, 2), "text": x.strip(),
                       "lang": (lang or "")[:2] or None, "provider": "sarvam"}


# ---------- video ----------
def video_info(data: bytes) -> float:
    try:
        with av.open(io.BytesIO(data)) as c:
            return float(c.duration / 1_000_000) if c.duration else 0.0
    except Exception:
        raise MediaError("Couldn't read that video.")


def video_keyframe_text(data: bytes, every_s: float = 3.0, max_frames: int = 8) -> str:
    """OCR a few sparse frames (on-screen captions/headlines), skipping near-duplicates."""
    try:
        import imagehash
    except Exception:
        imagehash = None
    frames, hashes, next_t = [], [], 0.0
    with av.open(io.BytesIO(data)) as c:
        vs = c.streams.video[0]
        vs.thread_type = "AUTO"
        for frame in c.decode(video=0):
            t = float(frame.pts * vs.time_base) if frame.pts is not None else 0.0
            if t < next_t:
                continue
            next_t = t + every_s
            img = frame.to_image()
            if imagehash:
                h = imagehash.phash(img)
                if any(h - p < 8 for p in hashes):
                    continue
                hashes.append(h)
            frames.append(img)
            if len(frames) >= max_frames:
                break
    texts = list(_pool.map(lambda im: ocr_image(im), frames))
    seen, lines = set(), []
    for t in texts:
        for l in t.splitlines():
            k = re.sub(r"\W+", "", l.lower())
            if len(k) > 6 and k not in seen:
                seen.add(k); lines.append(l)
    return "\n".join(lines)
