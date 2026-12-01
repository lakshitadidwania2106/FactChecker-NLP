"""Precompute English versions of the Indian-language fact-check claims, so the English path compares
English with English. Resumable: already-translated ids are skipped.

Usage: .venv/bin/python scripts/precompute_claim_en.py [--langs hi,ta]
Writes data/claim_en.jsonl, then data/claim_en_emb.npy (aligned with factchecks.jsonl).
"""
import argparse
import json
import sys
import time
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from sachcheck import config, textops  # noqa: E402


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--langs", default="hi,mr,ta,te,kn")
    ap.add_argument("--embed-only", action="store_true", help="no translation calls, just rebuild vectors")
    a = ap.parse_args()
    langs = set(a.langs.split(","))
    rows = [json.loads(l) for l in open(config.DATA_DIR / "factchecks.jsonl", encoding="utf-8")]
    out_path = config.DATA_DIR / "claim_en.jsonl"
    done = {}
    if out_path.exists():
        for l in open(out_path, encoding="utf-8"):
            j = json.loads(l); done[j["id"]] = j["claim_en"]
    todo = [] if a.embed_only else [r for r in rows if r["claim_lang"] in langs and r["id"] not in done]
    print(f"{len(done)} already done, {len(todo)} to translate")
    import threading
    from concurrent.futures import ThreadPoolExecutor
    lock = threading.Lock()
    state = {"fails": 0, "n": 0}
    f = open(out_path, "a", encoding="utf-8")

    def work(r):
        for attempt in range(4):
            try:
                en = textops.translate(r["claim"][:1200], "en", source=r["claim_lang"])
                with lock:
                    f.write(json.dumps({"id": r["id"], "claim_en": en}, ensure_ascii=False) + "\n"); f.flush()
                    done[r["id"]] = en
                break
            except Exception:
                time.sleep(3 * (attempt + 1))
        else:
            with lock:
                state["fails"] += 1
        time.sleep(0.2)
        with lock:
            state["n"] += 1
            if state["n"] % 200 == 0:
                print(f"  {state['n']}/{len(todo)}  (failures {state['fails']})", flush=True)

    with ThreadPoolExecutor(max_workers=4) as ex:
        list(ex.map(work, todo))
    f.close()
    fails = state["fails"]

    from sentence_transformers import SentenceTransformer
    m = SentenceTransformer(config.EMBED_MODEL)
    native = np.load(config.DATA_DIR / "claim_emb.npy")
    en_emb = native.copy()
    idx = [i for i, r in enumerate(rows) if r["id"] in done]
    if idx:
        vecs = m.encode([done[rows[i]["id"]] for i in idx], batch_size=128, normalize_embeddings=True,
                        show_progress_bar=False).astype(np.float16)
        en_emb[idx] = vecs
    np.save(config.DATA_DIR / "claim_en_emb.npy", en_emb)
    print(f"Saved claim_en_emb.npy ({len(idx)} translated rows, rest use their original embedding). Failures: {fails}")


if __name__ == "__main__":
    main()
