"""Build the local fact-check store from the team datasets.

Usage:  .venv/bin/python scripts/ingest.py /path/to/FactChecker-NLP/datasets

Uses:   X-Fact, Indian languages only (Hindi from Aaj Tak, Tamil from YouTurn).
Skips:  all non-Indian languages, LIAR (US politics), FEVER (synthetic Wikipedia sentences).
        Kazemi is used by scripts/tune_thresholds.py, not stored here.
Writes: data/factchecks.jsonl, data/claim_emb.npy, data/index_meta.json
"""
import collections
import csv
import glob
import hashlib
import json
import re
import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from sachcheck import config  # noqa: E402

INDIAN = {"hi", "mr", "ta", "te", "kn"}
XFACT_MAP = {
    "false": "FALSE",
    "mostly false": "MISLEADING",
    "partly true/misleading": "MISLEADING",
    "true": "TRUE",
    "mostly true": "TRUE",
    "complicated/hard to categorise": "UNVERIFIED",
    "other": "UNVERIFIED",
}
LIAR_MAP = {
    "pants-fire": "FALSE",
    "false": "FALSE",
    "barely-true": "MISLEADING",
    "half-true": "PARTLY_TRUE",
    "mostly-true": "TRUE",
    "true": "TRUE",
}
SITE_NAMES = {
    "youturn.in": "YouTurn", "aajtak.in": "Aaj Tak Fact Check", "politifact.com": "PolitiFact",
}


def site_name(domain: str) -> str:
    return SITE_NAMES.get(domain, domain)


def clean(t: str) -> str:
    t = re.sub(r"\s+", " ", (t or "").replace("​", " ")).strip(" \"'“”")
    return t


def date_only(s: str):
    m = re.match(r"(\d{4})[-/](\d{2})[-/](\d{2})", s or "")
    return f"{m.group(1)}-{m.group(2)}-{m.group(3)}" if m else None


def load_xfact(root: Path):
    rows = []
    for f in sorted(glob.glob(str(root / "X-fact" / "*.csv"))):
        split = Path(f).stem.split("-")[0]
        with open(f, encoding="utf-8-sig") as fh:
            for i, r in enumerate(csv.DictReader(fh)):
                claim = clean(r["claim"])
                if r["language"] not in INDIAN or len(claim) < 15:
                    continue
                site = r["site"].strip().lower()
                same_site = [r[f"link_{k}"] for k in range(1, 6)
                             if r.get(f"link_{k}") and site in r[f"link_{k}"]]
                rows.append({
                    "id": f"xf-{split}-{i}",
                    "claim": claim,
                    "claim_lang": r["language"],
                    "verdict": XFACT_MAP.get(r["label"].strip().lower(), "UNVERIFIED"),
                    "verdict_raw": r["label"].strip(),
                    "site": site,
                    "sources": [{"name": site_name(site), "url": f"https://{site}", "kind": "site",
                                 "published_at": date_only(r.get("reviewDate")) or date_only(r.get("claimDate"))}],
                    # Links on the same site, found by the dataset's search step. NOT guaranteed to be
                    # this claim's article, so they are only hints for enrichment.
                    "link_hints": same_site[:3],
                    "claimant": clean(r.get("claimant", "")) if r.get("claimant", "").lower() not in ("", "none") else None,
                    "dataset": "X-Fact",
                })
    return rows


def load_liar(root: Path):
    rows = []
    for f in sorted(glob.glob(str(root / "liar" / "*.tsv"))):
        with open(f, encoding="utf-8") as fh:
            for parts in csv.reader(fh, delimiter="\t", quoting=csv.QUOTE_NONE):
                if len(parts) < 3:
                    continue
                label, claim = parts[1].strip(), clean(parts[2])
                if label not in LIAR_MAP or len(claim) < 15:
                    continue
                rows.append({
                    "id": "lr-" + parts[0].replace(".json", ""),
                    "claim": claim,
                    "claim_lang": "en",
                    "verdict": LIAR_MAP[label],
                    "verdict_raw": label.replace("-", " "),
                    "site": "politifact.com",
                    "sources": [{"name": "PolitiFact", "url": "https://www.politifact.com", "kind": "site",
                                 "published_at": None}],
                    "link_hints": [],
                    "claimant": parts[4].replace("-", " ").title() if len(parts) > 4 and parts[4] else None,
                    "dataset": "LIAR",
                })
    return rows


def main():
    root = Path(sys.argv[1])
    xf, lr = load_xfact(root), []
    print(f"X-Fact rows (Indian languages): {len(xf)}")

    # Dedupe on normalised claim text
    seen, rows = set(), []
    for r in xf + lr:
        key = re.sub(r"\W+", "", r["claim"].lower())
        if key in seen:
            continue
        seen.add(key)
        rows.append(r)
    print(f"After dedupe: {len(rows)}")

    print("\nVerdict mapping (raw label -> normalised, count):  PLEASE REVIEW")
    for (raw, norm), n in sorted(collections.Counter((r["verdict_raw"].lower(), r["verdict"]) for r in rows).items(),
                                 key=lambda x: -x[1]):
        print(f"  {raw:34s} -> {norm:12s} {n}")
    print("\nLanguages:", collections.Counter(r["claim_lang"] for r in rows).most_common())

    config.DATA_DIR.mkdir(parents=True, exist_ok=True)
    with open(config.DATA_DIR / "factchecks.jsonl", "w", encoding="utf-8") as f:
        for r in rows:
            f.write(json.dumps(r, ensure_ascii=False) + "\n")

    from sentence_transformers import SentenceTransformer
    model = SentenceTransformer(config.EMBED_MODEL)
    emb = model.encode([r["claim"] for r in rows], batch_size=128, normalize_embeddings=True,
                       show_progress_bar=True, convert_to_numpy=True).astype(np.float16)
    np.save(config.DATA_DIR / "claim_emb.npy", emb)
    data_hash = hashlib.sha1("\n".join(r["id"] for r in rows).encode()).hexdigest()[:12]
    meta = {"embed_model": config.EMBED_MODEL, "count": len(rows), "data_hash": data_hash, "dim": int(emb.shape[1])}
    (config.DATA_DIR / "index_meta.json").write_text(json.dumps(meta, indent=2))
    print("\nWrote", meta)


if __name__ == "__main__":
    main()
