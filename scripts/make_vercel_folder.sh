#!/usr/bin/env bash
# Build a clean copy of the website for Vercel Drop (https://vercel.com/drop): drag the folder it makes.
# Usage: scripts/make_vercel_folder.sh [ENGINE_URL]
#   ENGINE_URL = public address of the SachCheck engine, e.g. https://your-name.ngrok-free.app
#   (leave empty and set it later by opening the site once with ?engine=https://…)
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
OUT="$ROOT/deploy/sachcheck-website"
ENGINE="${1:-}"
rm -rf "$OUT" && mkdir -p "$OUT"
rsync -a --exclude node_modules --exclude .next --exclude '.env*' --exclude .DS_Store --exclude README.md "$ROOT/web/" "$OUT/"
cat > "$OUT/src/lib/deploy-config.js" <<JS
// Where the deployed website finds the SachCheck engine. Set by scripts/make_vercel_folder.sh.
// Can be changed at runtime by opening the site once with ?engine=https://… (saved in the browser).
export const DEPLOY_ENGINE = "${ENGINE}";
JS
cat > "$OUT/README.md" <<'MD'
# SachCheck website (deploy copy)

Drag this whole folder onto https://vercel.com/drop while signed in to Vercel. It detects Next.js and builds it.

The website needs the SachCheck engine to be reachable on the internet:
1. On the computer with the engine: `cd engine && .venv/bin/python -m uvicorn sachcheck.app:app --port 8010`
2. Expose it, e.g. `ngrok http 8010` (copy the https address it prints)
3. Open your Vercel site once as `https://<your-site>.vercel.app/?engine=https://<your-ngrok-address>`
   (the browser remembers it; `?engine=reset` forgets it). Or rebuild this folder with the address baked in:
   `scripts/make_vercel_folder.sh https://<your-ngrok-address>`.

The engine already accepts requests from any `*.vercel.app` site. For a custom domain, add it to
`ALLOWED_ORIGINS` in the engine's `.env`.
MD
echo "Ready: $OUT  (engine: ${ENGINE:-not set, use ?engine=…})"
du -sh "$OUT"
