"""Check pipeline: detect -> translate -> dataset (two-way) -> web verification -> verdict -> answer."""
import time
import uuid

import numpy as np
from sentence_transformers import SentenceTransformer

from . import config, render, store, textops, verify
from .languages import BY_CODE, detect_language

_model: SentenceTransformer | None = None
RESULTS: dict[str, dict] = {}


def model() -> SentenceTransformer:
    global _model
    if _model is None:
        _model = SentenceTransformer(config.EMBED_MODEL)
        _model.encode(["warm up"], normalize_embeddings=True)
    return _model


def embed(texts: list[str]) -> np.ndarray:
    return model().encode(texts, normalize_embeddings=True, convert_to_numpy=True)


def _pct(x) -> int:
    return round(min(max(float(x), 0.0), 1.0) * 100)


def compose(rec: dict, lang: str, simple: bool) -> dict:
    """Public result for a stored check, rendered in the chosen language and reading level."""
    lang = lang if lang in BY_CODE else "en"
    t = time.perf_counter()
    display = render.render(rec, lang, simple)
    timings = dict(rec["timings_ms"])
    timings["render"] = round((time.perf_counter() - t) * 1000)
    v = rec["verdict"]
    return {
        "id": rec["id"],
        "status": "VERIFIED" if v != "UNVERIFIED" else "UNVERIFIED",
        "verdict": v,
        "confidence": rec["confidence"],
        "similarity_pct": _pct(rec["relevance"]),
        "input": rec["input"],
        "claim_en": rec["claim_en"],
        "sources": rec["sources"],
        "dataset_match": rec["dataset_match"],
        "two_way": rec["two_way"],
        "display": display,
        "render": {"lang": lang, "simple": simple, "dir": "ltr"},
        "notices": rec["notices"],
        "timings_ms": timings,
    }


def check_text(text: str, emit, lang: str = "en", simple: bool = False, input_meta: dict | None = None) -> dict:
    timings: dict = {}
    clock = [time.perf_counter()]

    def stage(name, status="done"):
        now = time.perf_counter()
        if status == "done":
            timings[name] = round((now - clock[0]) * 1000)
            emit("stage", {"name": name, "status": "done", "ms": timings[name]})
        else:
            emit("stage", {"name": name, "status": "start"})
        clock[0] = now

    text = " ".join(text.split())[:2000]
    notices = []

    # 1) language
    stage("detect", "start")
    src_lang = detect_language(text)
    stage("detect")

    # 2) translation to English (the translator also tells Hindi from Marathi, and reads romanised Hindi)
    stage("translate", "start")
    text_en = text
    try:
        text_en, detected = textops.translate_detect(text, "en")
        if src_lang == "en" and detected in BY_CODE and detected != "en":
            src_lang = detected
        elif src_lang == "hi" and detected == "mr":
            src_lang = "mr"
    except Exception:
        if src_lang != "en":
            notices.append("Translation to English failed, so the check used your original words.")
    text_en = verify.core_claim(text_en)  # "A viral post claims that X. People are sharing it." -> "X."
    stage("translate")
    emit("language", {"code": src_lang, "name": BY_CODE.get(src_lang, {}).get("name", src_lang)})
    if src_lang != "en":
        emit("translation", {"text": text_en})

    # 3) dataset, both ways: as written + in English
    stage("dataset", "start")
    e_native, e_en = embed([text_en if src_lang == "en" else text, text_en])
    hits = store.search(e_native, e_en, k=3)
    dataset_hit = None
    if hits:
        row, sn, se = hits[0]
        score = float(store.fuse(sn, se))
        if score >= config.THRESHOLD_POSSIBLE:
            dataset_hit = {"claim": row["claim"], "claim_en": row.get("claim_en"), "verdict": row["verdict"],
                           "verdict_raw": row.get("verdict_raw"), "source": row["sources"][0]["name"],
                           "score": score, "similarity_pct": _pct(score),
                           "native_pct": _pct(sn), "english_pct": _pct(se)}
    stage("dataset")

    # 4) web: trusted sources + sourced answer, verdict decided conservatively
    stage("web", "start")
    try:
        v = verify.verify(text_en, text, src_lang, e_native, e_en, embed, dataset_hit)
    except Exception:
        v = {"verdict": "UNVERIFIED", "confidence": None, "answer": "", "sources": [], "relevance": 0.0,
             "reason": "We couldn't reach the web right now. Please try again.", "how": "error"}
        notices.append("Web check failed.")
    stage("web")

    stage("verdict", "start")
    best = v["sources"][0] if v["sources"] else None
    two_way = {"source_lang": src_lang, "source_lang_name": BY_CODE.get(src_lang, {}).get("name", src_lang),
               "english_text": text_en if src_lang != "en" else None,
               "native_pct": best["native_pct"] if best else 0, "english_pct": best["english_pct"] if best else 0}
    stage("verdict")

    rec = {
        "id": "r_" + uuid.uuid4().hex[:10],
        "verdict": v["verdict"],
        "confidence": v.get("confidence"),
        "how": v.get("how"),
        "reason": v.get("reason"),
        "answer_en": v["answer"],
        "relevance": v["relevance"],
        "sources": v["sources"],
        "claim_en": text_en,
        "dataset_match": dataset_hit,
        "two_way": two_way,
        "input": {**(input_meta or {"type": "text"}), "detected_language": src_lang, "extracted_text": text[:1500],
                  "english_translation": text_en if src_lang != "en" else None},
        "notices": notices,
        "timings_ms": timings,
    }
    RESULTS[rec["id"]] = rec
    stage("render", "start")
    if lang == "auto":  # answer in the language the message was written in (browser extension)
        lang = src_lang
    result = compose(rec, lang if lang in BY_CODE else "en", simple)
    stage("render")
    result["timings_ms"] = {**timings, "total": sum(timings.values())}
    rec["timings_ms"] = result["timings_ms"]
    return result
