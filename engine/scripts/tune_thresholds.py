"""Tune how the two match paths are combined, and the thresholds, on the Kazemi et al. claim-matching pairs
(real WhatsApp tipline messages, human-labelled similar / dissimilar).

Each pair gets two scores:
  native  = cosine of the two texts embedded as-is (original language)
  english = cosine after translating both texts to English
Strategies compared (all tuned on one half, reported on the held-out half):
  native only, English only, max(native, english), and weighted blends w*english + (1-w)*native.

Usage: .venv/bin/python scripts/tune_thresholds.py /path/to/datasets [--sample 500]
Writes data/thresholds.json and data/eval_report.json. Translations are cached in data/cache/.
"""
import argparse
import csv
import json
import random
import sys
import time
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from sachcheck import config, textops  # noqa: E402

POS = {"Very Similar", "Somewhat Similar"}
NEG = {"Very Dissimilar", "Somewhat Dissimilar"}
TS = np.arange(0.30, 0.995, 0.005)


def prf(s, y, t):
    p_ = s >= t
    tp = int((p_ & y).sum()); fp = int((p_ & ~y).sum()); fn = int((~p_ & y).sum())
    p = tp / (tp + fp) if tp + fp else 1.0
    r = tp / (tp + fn) if tp + fn else 0.0
    return p, r, (2 * p * r / (p + r) if p + r else 0.0)


def best_f1(s, y):
    return max(((float(t), *prf(s, y, t)) for t in TS), key=lambda x: x[3])


def precise_cut(s, y, min_p=0.90):
    for t in TS:
        p, r, _ = prf(s, y, t)
        if p >= min_p and r > 0.05:
            return float(t)
    return None


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("datasets")
    ap.add_argument("--sample", type=int, default=500, help="non-English pairs to translate")
    ap.add_argument("--fusion", default=None, help="force a strategy, e.g. blend_w0.8 (default: best tune F1)")
    a = ap.parse_args()

    rows = [r for r in csv.DictReader(open(Path(a.datasets) / "kazemi" / "claim_matching_dataset.csv", encoding="utf-8"))
            if r["majority_label"] in POS | NEG]
    rng = random.Random(7)
    rng.shuffle(rows)
    en_rows = [r for r in rows if r["language"] == "en"]
    xx_rows = [r for r in rows if r["language"] != "en"][: a.sample]
    pairs = en_rows + xx_rows
    rng.shuffle(pairs)
    print(f"Pairs: {len(pairs)} ({len(en_rows)} English, {len(xx_rows)} Indian-language)")

    cache_p = config.DATA_DIR / "cache" / "kazemi_en.json"
    cache_p.parent.mkdir(exist_ok=True)
    cache = json.loads(cache_p.read_text()) if cache_p.exists() else {}

    def en(t):
        key = t[:1500]
        if key not in cache:
            for attempt in range(3):
                try:
                    cache[key] = textops.translate(key, "en"); break
                except Exception:
                    time.sleep(2 * (attempt + 1))
            else:
                cache[key] = key
            time.sleep(0.1)
        return cache[key]

    # Translate all distinct non-English texts in parallel (cached on disk, resumable)
    from concurrent.futures import ThreadPoolExecutor
    texts = sorted({p[k][:1500] for p in pairs if p["language"] != "en" for k in ("text1", "text2")} - set(cache))
    print(f"Translating {len(texts)} texts ({len(cache)} cached)", flush=True)
    with ThreadPoolExecutor(max_workers=6) as ex:
        for i, _ in enumerate(ex.map(en, texts), 1):
            if i % 100 == 0:
                cache_p.write_text(json.dumps(cache, ensure_ascii=False)); print(f"  {i}/{len(texts)}", flush=True)
    t1_en = [p["text1"] if p["language"] == "en" else cache[p["text1"][:1500]] for p in pairs]
    t2_en = [p["text2"] if p["language"] == "en" else cache[p["text2"][:1500]] for p in pairs]
    cache_p.write_text(json.dumps(cache, ensure_ascii=False))

    from sentence_transformers import SentenceTransformer
    m = SentenceTransformer(config.EMBED_MODEL)
    enc = lambda xs: m.encode(xs, normalize_embeddings=True, batch_size=64)
    native = (enc([p["text1"] for p in pairs]) * enc([p["text2"] for p in pairs])).sum(1)
    english = (enc(t1_en) * enc(t2_en)).sum(1)
    y = np.array([p["majority_label"] in POS for p in pairs])
    half = len(pairs) // 2
    tr, te = slice(0, half), slice(half, None)

    strategies = {"native_only": native, "english_only": english, "max": np.maximum(native, english)}
    for w in np.arange(0.1, 1.0, 0.1):
        strategies[f"blend_w{w:.1f}"] = w * english + (1 - w) * native

    results = {}
    for name, s in strategies.items():
        t, p, r, f = best_f1(s[tr], y[tr])
        hp, hr, hf = prf(s[te], y[te], t)
        results[name] = {"threshold": round(t, 3), "tune_f1": round(f, 3),
                         "heldout_precision": round(hp, 3), "heldout_recall": round(hr, 3), "heldout_f1": round(hf, 3)}
        print(f"  {name:14s} t={t:.3f}  tune F1 {f:.3f}   HELD-OUT P {hp:.2f} R {hr:.2f} F1 {hf:.3f}")

    best = a.fusion or max(results, key=lambda k: results[k]["tune_f1"])
    s = strategies[best]
    possible = results[best]["threshold"]
    strong = precise_cut(s[tr], y[tr], 0.90) or possible + 0.05
    strong = max(strong, possible + 0.02)
    sp, sr, _ = prf(s[te], y[te], strong)
    fusion = ({"type": "native"} if best == "native_only" else {"type": "english"} if best == "english_only" else
              {"type": "max"} if best == "max" else {"type": "blend", "w_english": float(best.split("w")[1])})
    print(f"\nChosen: {best}  possible={possible:.3f}  strong={strong:.3f} (held-out precision {sp:.2f}, recall {sr:.2f})")

    report = {"model": config.EMBED_MODEL, "dataset": "Kazemi et al. 2021 claim matching (tipline pairs)",
              "pairs": len(pairs), "english_pairs": len(en_rows), "indian_language_pairs": len(xx_rows),
              "positives": int(y.sum()), "strategies": results, "chosen": best, "fusion": fusion,
              "possible": round(possible, 3), "strong": round(float(strong), 3),
              "strong_heldout_precision": round(sp, 3), "strong_heldout_recall": round(sr, 3)}
    (config.DATA_DIR / "thresholds.json").write_text(json.dumps(
        {"possible": report["possible"], "strong": report["strong"], "fusion": fusion}, indent=2))
    (config.DATA_DIR / "eval_report.json").write_text(json.dumps(report, indent=2))
    print("Saved data/thresholds.json and data/eval_report.json")


if __name__ == "__main__":
    main()
