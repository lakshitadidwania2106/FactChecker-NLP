import base64
import json
import logging
import queue
import threading
import time

import httpx
from fastapi import Body, FastAPI, File, Form, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import Response, StreamingResponse

from . import config, matcher, media, store
from .languages import BY_CODE, LANGUAGES

log = logging.getLogger("sachcheck")
app = FastAPI(title="SachCheck engine")
app.add_middleware(CORSMiddleware, allow_origins=["http://localhost:3000", "http://localhost:3001"],
                   allow_origin_regex=config.CORS_ORIGIN_REGEX, allow_methods=["*"], allow_headers=["*"])

STATE = {"ready": False}
_tts_cache: dict = {}


@app.on_event("startup")
def startup():
    store.load()
    matcher.model()
    matcher.embed(["warm up", "गर्म पानी"])
    STATE["ready"] = True
    threading.Thread(target=_warm_ollama, daemon=True).start()


def _warm_ollama():
    try:
        httpx.post(f"{config.OLLAMA_URL}/api/chat", json={"model": config.OLLAMA_MODEL, "stream": False,
                   "keep_alive": "30m", "messages": [{"role": "user", "content": "hi"}]}, timeout=60)
        STATE["ollama"] = True
    except Exception:
        STATE["ollama"] = False


@app.get("/v1/health")
def health():
    return {"ready": STATE["ready"], "index_size": store.size(), "tavily": bool(config.TAVILY_API_KEY),
            "sarvam": bool(config.SARVAM_API_KEY), "ollama": STATE.get("ollama")}


@app.get("/v1/languages")
def languages():
    return [{k: l[k] for k in ("code", "name", "native", "dir")} for l in LANGUAGES]


@app.get("/v1/samples")
def samples():
    return [
        {"lang": "en", "text": "Drinking hot water every 15 minutes kills the coronavirus"},
        {"lang": "hi", "text": "नए 2000 रुपये के नोट में GPS नैनो चिप लगी है जिससे काला धन पकड़ा जाएगा"},
        {"lang": "kn", "text": "ಚಂದ್ರಯಾನ-3 ಚಂದ್ರನ ದಕ್ಷಿಣ ಧ್ರುವದ ಬಳಿ ಇಳಿಯಿತು"},
    ]


@app.get("/v1/stats")
def stats():
    return store.stats()


@app.get("/v1/results/{rid}")
def result(rid: str, lang: str = "en", simple: bool = False):
    rec = matcher.RESULTS.get(rid)
    if not rec:
        raise HTTPException(404, "This result has expired. Please run the check again.")
    return matcher.compose(rec, lang if lang in BY_CODE else "en", simple)


@app.post("/v1/tts")
def tts(payload: dict = Body(...)):
    """Read aloud in any of the 6 languages (Sarvam Bulbul). Returns audio/wav."""
    text = (payload.get("text") or "").strip()[:1500]
    lang = payload.get("lang") or "en"
    if not text or lang not in BY_CODE:
        raise HTTPException(400, "Nothing to read.")
    if not config.SARVAM_API_KEY:
        raise HTTPException(503, "Read-aloud needs a Sarvam API key.")
    key = (text, lang)
    if key not in _tts_cache:
        r = httpx.post("https://api.sarvam.ai/text-to-speech", timeout=40,
                       headers={"api-subscription-key": config.SARVAM_API_KEY},
                       json={"text": text, "target_language_code": BY_CODE[lang]["tts"], "model": "bulbul:v3"})
        if r.status_code >= 400:
            raise HTTPException(502, "Read-aloud is unavailable right now.")
        audios = r.json().get("audios") or []
        if not audios:
            raise HTTPException(502, "Read-aloud is unavailable right now.")
        _tts_cache[key] = base64.b64decode(audios[0])
    return Response(_tts_cache[key], media_type="audio/wav")


def _sse(event: str, data) -> bytes:
    return f"event: {event}\ndata: {json.dumps(data, ensure_ascii=False)}\n\n".encode()


@app.post("/v1/check")
async def check(text: str = Form(""), lang: str = Form("en"), simple: bool = Form(False),
                file: UploadFile | None = File(None)):
    data, ctype = None, ""
    if file is not None:
        data = await file.read()
        ctype = file.content_type or ""
        await file.close()
    if not data and not text.strip():
        raise HTTPException(400, "Paste a message or add a file to check.")
    if text and len(text) > 5000:
        raise HTTPException(400, "That message is too long (max 5,000 characters).")

    q: queue.Queue = queue.Queue()

    def emit(event, payload):
        q.put((event, payload))

    def worker():
        t0 = time.perf_counter()
        try:
            if data:
                _run_media(data, ctype, lang, simple, emit)
            else:
                emit("job", {"input_type": "text"})
                emit("result", matcher.check_text(text, emit, lang=lang, simple=simple))
            emit("done", {"total_ms": round((time.perf_counter() - t0) * 1000)})
        except media.MediaError as e:
            emit("error", {"code": "media", "message": str(e)})
        except Exception:
            log.exception("check failed")
            emit("error", {"code": "internal", "message": "Something went wrong while checking. Please try again."})
        finally:
            q.put(None)

    threading.Thread(target=worker, daemon=True).start()

    def stream():
        while True:
            item = q.get()
            if item is None:
                break
            yield _sse(*item)

    return StreamingResponse(stream(), media_type="text/event-stream",
                             headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"})


def _timed(emit, name, fn):
    t = time.perf_counter()
    emit("stage", {"name": name, "status": "start"})
    out = fn()
    emit("stage", {"name": name, "status": "done", "ms": round((time.perf_counter() - t) * 1000)})
    return out


def _run_media(data: bytes, ctype: str, lang: str, simple: bool, emit):
    kind = media.sniff(data, ctype)
    mb = len(data) / 1e6
    limit = {"image": config.MAX_IMAGE_MB, "audio": config.MAX_AUDIO_MB, "video": config.MAX_VIDEO_MB}[kind]
    if mb > limit:
        raise media.MediaError(f"That {kind} is {mb:.0f} MB. The limit is {limit:.0f} MB.")
    emit("job", {"input_type": kind})

    if kind == "image":
        txt = _timed(emit, "read", lambda: media.ocr_bytes(data))
        emit("ocr", {"text": txt})
        if len(txt.split()) < 3:
            raise media.MediaError("We couldn't read enough text in that image. Try a sharper, uncropped screenshot.")
        emit("result", matcher.check_text(txt, emit, lang=lang, simple=simple, input_meta={"type": "image"}))
        return

    max_s = config.MAX_VIDEO_SECONDS if kind == "video" else config.MAX_AUDIO_SECONDS
    ocr_future = media._pool.submit(media.video_keyframe_text, data) if kind == "video" else None
    pcm = _timed(emit, "read", lambda: media.decode_audio(data, max_s))

    def listen():
        segs = []
        for seg in media.transcribe(pcm):
            segs.append(seg)
            emit("transcript.partial", seg)
        return segs
    segments = _timed(emit, "listen", listen)

    ocr_text = ""
    if ocr_future:
        try:
            ocr_text = ocr_future.result(timeout=60)
            if ocr_text:
                emit("ocr", {"text": ocr_text})
        except Exception:
            pass
    transcript = " ".join(s["text"] for s in segments).strip()
    full = (transcript + "\n" + ocr_text).strip()
    if len(full.split()) < 3:
        raise media.MediaError("We couldn't hear any clear speech in this clip.")
    res = matcher.check_text(full, emit, lang=lang, simple=simple,
                             input_meta={"type": kind, "duration_s": round(len(pcm) / media.SR, 1),
                                         "transcript": transcript[:1500]})
    emit("result", res)
