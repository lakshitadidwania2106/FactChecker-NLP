"""Local fact-check store: 38k published fact-checks (X-Fact + LIAR) with precomputed embeddings.
Exact inner-product search over L2-normalised vectors (= cosine). At this size a single matrix
multiply takes a few milliseconds, so FAISS is not needed yet."""
import json

import numpy as np

from . import config

_rows: list[dict] = []
_emb: np.ndarray | None = None
_emb_en: np.ndarray | None = None
_claim_en: dict = {}
_meta: dict = {}


def load():
    global _rows, _emb, _meta, _emb_en, _claim_en
    meta_path = config.DATA_DIR / "index_meta.json"
    if not meta_path.exists():
        return
    meta = json.loads(meta_path.read_text())
    if meta["embed_model"] != config.EMBED_MODEL:
        raise RuntimeError(f"Index was built with {meta['embed_model']} but EMBED_MODEL is {config.EMBED_MODEL}. "
                           "Re-run scripts/ingest.py.")
    with open(config.DATA_DIR / "factchecks.jsonl", encoding="utf-8") as f:
        rows = [json.loads(l) for l in f if l.strip()]
    emb = np.load(config.DATA_DIR / "claim_emb.npy").astype(np.float32)
    if len(rows) != emb.shape[0]:
        raise RuntimeError("factchecks.jsonl and claim_emb.npy are out of sync. Re-run scripts/ingest.py.")
    _rows, _emb, _meta = rows, emb, meta
    en_path = config.DATA_DIR / "claim_en_emb.npy"
    _emb_en = np.load(en_path).astype(np.float32) if en_path.exists() else emb
    if _emb_en.shape != emb.shape:
        _emb_en = emb
    if (config.DATA_DIR / "claim_en.jsonl").exists():
        for l in open(config.DATA_DIR / "claim_en.jsonl", encoding="utf-8"):
            j = json.loads(l); _claim_en[j["id"]] = j["claim_en"]
    for r in _rows:
        if r["id"] in _claim_en:
            r["claim_en"] = _claim_en[r["id"]]


def size() -> int:
    return len(_rows)


def meta() -> dict:
    return _meta


def fuse(sn, se):
    f = config.FUSION
    if f["type"] == "english":
        return se
    if f["type"] == "native":
        return sn
    if f["type"] == "max":
        return np.maximum(sn, se)
    w = f.get("w_english", 0.7)
    return w * se + (1 - w) * sn


def search(e_native: np.ndarray, e_en: np.ndarray, k: int = 8) -> list[tuple[dict, float, float]]:
    """Two-way search. native: message-as-is vs claim-as-published. english: English message vs English claim.
    Returns [(row, native_score, english_score)] ranked by the fused score."""
    if _emb is None or not len(_rows):
        return []
    sn = _emb @ e_native
    se = _emb_en @ e_en
    fused = fuse(sn, se)
    idx = np.argpartition(-fused, min(k, len(fused) - 1))[:k]
    idx = idx[np.argsort(-fused[idx])]
    return [(_rows[i], float(sn[i]), float(se[i])) for i in idx]


def stats() -> dict:
    from collections import Counter
    langs = Counter(r["claim_lang"] for r in _rows)
    sites = Counter(r["sources"][0]["name"] for r in _rows)
    return {"count": len(_rows), "languages": langs.most_common(), "sites": sites.most_common(12),
            "datasets": Counter(r["dataset"] for r in _rows).most_common()}


def samples() -> list[dict]:
    """A few real claims from the data for the sample chips (first sentence, so it is not an exact copy)."""
    import re
    picks = []
    want = [("hi", "कोरोना"), ("ta", "கொரோனா"), ("en", "vaccine")]
    for lang, word in want:
        for r in _rows:
            if r["claim_lang"] == lang and word in r["claim"] and r["verdict"] == "FALSE" and 40 < len(r["claim"]) < 220:
                text = re.split(r"(?<=[.!?।])\s", r["claim"])[0]
                picks.append({"lang": lang, "text": text})
                break
    return picks
